"""Node 桥接进程的 Python 侧客户端。

一个常驻子进程，stdin/stdout 走逐行 JSON，stderr 当日志。
所有请求用一把锁串行化：原插件内部有共享状态（settings、缓存、账号存储），
一次只让一条消息进入，和 Yunzai 的单线程事件循环行为对齐。

定时任务在 Node 子进程里按原插件的 this.task / cron 运行；任务产生的主动推送
（Bot.pickGroup(gid).sendMsg(...)）会以 stdout 的 push 事件回来，由 push_handler
转给 zhenxun 的 OneBot v11 Bot 发送。
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import Awaitable, Callable
from typing import Any

from zhenxun.services.log import logger

from . import config


class BridgeError(RuntimeError):
    """桥接层不可用 / 协议错误。"""


PushHandler = Callable[[dict[str, Any]], Awaitable[None]]


class PlanetBridge:
    def __init__(
        self,
        node: str = config.NODE,
        script: str | None = None,
        timeout: float = config.TIMEOUT,
    ) -> None:
        self.node = node
        self.script = script or str(config.BRIDGE_SCRIPT)
        self.timeout = timeout
        self._proc: asyncio.subprocess.Process | None = None
        self._lock = asyncio.Lock()
        self._reader_task: asyncio.Task | None = None
        self._stderr_task: asyncio.Task | None = None
        self._pending: dict[int, asyncio.Future] = {}
        self._push_tasks: set[asyncio.Task] = set()
        self._seq = 0
        self.push_handler: PushHandler | None = None

    def set_push_handler(self, handler: PushHandler | None) -> None:
        self.push_handler = handler

    # ------------------------------------------------------------------ 进程
    async def start(self) -> None:
        """提前拉起桥接进程，让 Node 侧定时任务从 zhenxun 启动时就开始计时。"""
        async with self._lock:
            await self._ensure_started()

    async def _ensure_started(self) -> None:
        proc = self._proc
        if (
            proc is not None
            and proc.returncode is None
            and self._reader_task is not None
            and not self._reader_task.done()
        ):
            return
        if proc is not None:
            await self._reset()
        logger.info(
            f"[planet] 启动 Node 桥接：{self.node} {self.script}", "planet_plugin"
        )
        proc = await asyncio.create_subprocess_exec(
            self.node,
            self.script,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=str(config.PLUGIN_DIR),
            limit=32 * 1024 * 1024,
        )
        self._proc = proc
        self._stderr_task = asyncio.create_task(self._drain_stderr(proc))
        self._reader_task = asyncio.create_task(self._read_stdout(proc))

    async def _drain_stderr(self, proc: asyncio.subprocess.Process) -> None:
        try:
            while True:
                line = await proc.stderr.readline()
                if not line:
                    break
                text = line.decode("utf-8", "replace").rstrip()
                if text:
                    logger.debug(f"[planet-bridge] {text}", "planet_plugin")
        except asyncio.CancelledError:
            raise
        except Exception as error:  # pragma: no cover - 只可能是进程被收掉
            logger.debug(f"[planet-bridge] stderr 读取结束：{error}", "planet_plugin")

    async def _read_stdout(self, proc: asyncio.subprocess.Process) -> None:
        """持续读取 stdout：响应按 id 交给请求等待者，push 事件交给 push_handler。"""
        try:
            while True:
                raw = await proc.stdout.readline()
                if not raw:
                    break
                text = raw.decode("utf-8", "replace").strip()
                if not text:
                    continue
                try:
                    message = json.loads(text)
                except json.JSONDecodeError:
                    logger.warning(
                        f"[planet] 桥接输出不是 JSON：{text[:200]!r}", "planet_plugin"
                    )
                    continue
                if message.get("event") == "push":
                    self._spawn_push(message)
                    continue
                rid = message.get("id")
                future = self._pending.pop(rid, None)
                if future is None:
                    logger.debug(
                        f"[planet] 收到没有等待者的桥接消息：{str(message)[:200]}",
                        "planet_plugin",
                    )
                elif not future.done():
                    future.set_result(message)
        except asyncio.CancelledError:
            raise
        except Exception as error:
            logger.warning(f"[planet] 读取桥接 stdout 失败：{error}", "planet_plugin")
        finally:
            if self._proc is proc:
                self._proc = None
            if self._reader_task is asyncio.current_task():
                self._reader_task = None
            if self._pending:
                error = BridgeError("桥接进程已退出")
                for future in list(self._pending.values()):
                    if not future.done():
                        future.set_exception(error)
                self._pending.clear()

    def _spawn_push(self, message: dict[str, Any]) -> None:
        task = asyncio.create_task(self._deliver_push(message))
        self._push_tasks.add(task)
        task.add_done_callback(self._push_tasks.discard)

    async def _deliver_push(self, message: dict[str, Any]) -> None:
        handler = self.push_handler
        if handler is None:
            logger.warning("[planet] 收到主动推送但未注册处理器，已丢弃", "planet_plugin")
            return
        try:
            await handler(message)
        except asyncio.CancelledError:
            raise
        except Exception as error:  # pragma: no cover - 由 handler 记录更细的日志
            logger.error(f"[planet] 处理主动推送失败：{error}", "planet_plugin")

    async def _reset(self) -> None:
        proc = self._proc
        self._proc = None
        current = asyncio.current_task()
        tasks: list[asyncio.Task] = []
        for attr in ("_reader_task", "_stderr_task"):
            task = getattr(self, attr)
            setattr(self, attr, None)
            if task and task is not current and not task.done():
                task.cancel()
                tasks.append(task)
        if self._pending:
            error = BridgeError("桥接进程已重置")
            for future in list(self._pending.values()):
                if not future.done():
                    future.set_exception(error)
            self._pending.clear()
        # 等旧 reader 彻底退出再返回，避免它的 finally 把新进程的等待者当成旧请求处理
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        if proc is None:
            return
        try:
            if proc.returncode is None:
                if proc.stdin:
                    try:
                        proc.stdin.close()
                    except Exception:
                        pass
                try:
                    await asyncio.wait_for(proc.wait(), timeout=2)
                except asyncio.TimeoutError:
                    proc.kill()
                    await proc.wait()
        except Exception:
            pass

    # ------------------------------------------------------------------ 请求
    async def _request(self, op: str, event: dict[str, Any], timeout: float) -> dict[str, Any]:
        async with self._lock:
            await self._ensure_started()
            proc = self._proc
            assert proc is not None and proc.stdin and proc.stdout
            self._seq += 1
            rid = self._seq
            payload = {"id": rid, "op": op, "event": event}
            line = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
            future: asyncio.Future = asyncio.get_running_loop().create_future()
            self._pending[rid] = future
            try:
                proc.stdin.write((line + "\n").encode("utf-8"))
                await proc.stdin.drain()
            except Exception as error:
                self._pending.pop(rid, None)
                await self._reset()
                raise BridgeError(f"写入桥接进程失败：{error}") from error

            try:
                response = await asyncio.wait_for(future, timeout=timeout)
            except asyncio.TimeoutError as error:
                self._pending.pop(rid, None)
                await self._reset()
                raise BridgeError(f"桥接进程 {timeout:.0f}s 未响应（{op}）") from error
            except asyncio.CancelledError:
                self._pending.pop(rid, None)
                raise
            if response.get("id") != rid:
                raise BridgeError(f"桥接响应 id 不对：{response.get('id')} != {rid}")
            if not response.get("ok"):
                raise BridgeError(str(response.get("error") or "桥接返回失败"))
            return response

    async def match(self, event: dict[str, Any]) -> bool:
        """这条消息是否会被原插件的任意一条 rule 命中。"""
        response = await self._request("match", event, config.MATCH_TIMEOUT)
        return bool(response.get("matched"))

    async def dispatch(self, event: dict[str, Any]) -> dict[str, Any]:
        """按 Yunzai 的规则调度并执行，返回 replies / matched / handled / error。"""
        return await self._request("dispatch", event, self.timeout)

    async def tasks(self) -> list[dict[str, Any]]:
        """原插件声明的定时任务（name / cron / id / 是否已排程）。"""
        response = await self._request("tasks", {}, config.MATCH_TIMEOUT)
        return list(response.get("tasks") or [])

    async def run_task(self, name: str) -> dict[str, Any]:
        """立即执行一个定时任务（不等待 cron），供自检/调试使用。"""
        return await self._request("runTask", {"name": name}, self.timeout)

    async def aclose(self) -> None:
        await self._reset()
        for task in list(self._push_tasks):
            task.cancel()
        self._push_tasks.clear()


bridge = PlanetBridge()
