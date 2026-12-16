"""星布谷地 Planet-Plugin 的 zhenxun_bot 外层适配。

原插件（Yunzai 云崽，TypeScript → dist）一行不改地放在
``vendor/yunzai/plugins/Planet-Plugin`` 下；本目录只做两件事：

1. ``bridge_node.mjs``：在 Node 里补齐 Yunzai 的全局（plugin / logger / segment /
   事件形状），按 Yunzai 的优先级 + 正则规则调度 ``dist/apps/*.js``，把回复收上来。
2. 本文件：把 zhenxun 的 OneBot v11 消息转成桥接层要的事件，再把回复发回去；
   原插件 this.task 的定时任务由 Node 侧 node-schedule 跑，主动推送走 OneBot v11 发出。

这样原插件升级时只需要替换 vendor 里的那份，适配层不用跟着改。
"""

from __future__ import annotations

from typing import Any

import nonebot
from nonebot import on_message
from nonebot.adapters.onebot.v11 import (
    Bot,
    Message,
    MessageEvent,
    MessageSegment,
)
from nonebot.plugin import PluginMetadata
from nonebot.rule import Rule
from zhenxun.configs.utils import Command, PluginExtraData
from zhenxun.services.log import logger

from . import config
from .bridge import BridgeError, bridge as planet_bridge

__plugin_meta__ = PluginMetadata(
    name="星布谷地 Planet",
    description="云崽 Planet-Plugin 的 zhenxun_bot 外层适配（原插件 dist 零改动，Node 桥接）",
    usage=(
        "沿用原插件指令：前缀 p / P / planet / Planet / PLANET / #星布谷地 / #星布 / #杏鲍菇，"
        "例如 p帮助、p帮助 账号、p图鉴 草鱼、p海洋生物列表、p绑定 <UID> <星空码>"
    ),
    extra=PluginExtraData(
        author="Petitopia（Planet-Plugin）/ zhenxun 外层适配",
        version="0.3.0",
        commands=[
            Command(command="p帮助", description="查看星布谷地指令帮助（文字版，p帮助 <分类> [页码]）"),
            Command(command="p图鉴 <名称>", description="查询物品 / 生物 / 花卉 / 菜谱 / 作物"),
            Command(command="p绑定 <UID> <星空码>", description="绑定星布谷地账号"),
        ],    ).to_dict(),
)


# ---------------------------------------------------------------- 事件转换
def _segment_payload(segment: Any) -> dict[str, Any]:
    """OneBot v11 MessageSegment -> 桥接层的扁平段（模仿 icqq 的字段）。"""
    data = dict(getattr(segment, "data", {}) or {})
    kind = getattr(segment, "type", "")
    if kind == "text":
        return {"type": "text", "text": data.get("text", "")}
    if kind == "image":
        file = data.get("file")
        url = data.get("url") or file
        return {"type": "image", "url": url, "file": file}
    if kind == "at":
        return {"type": "at", "qq": data.get("qq")}
    return {"type": kind, **data}


def _is_master(event: MessageEvent) -> bool:
    uid = str(event.get_user_id())
    owners: set[str] = set()
    try:
        driver = nonebot.get_driver()
        owners |= {str(x) for x in (getattr(driver.config, "superusers", None) or set())}
    except Exception:
        pass
    try:
        from zhenxun.configs.config import BotConfig

        owners |= {str(x) for x in (BotConfig.get_superuser("qq") or [])}
    except Exception:
        pass
    return uid in owners


def _to_bridge_event(event: MessageEvent) -> dict[str, Any]:
    is_group = getattr(event, "message_type", "") == "group"
    sender = getattr(event, "sender", None)
    role = str(getattr(sender, "role", "") or "member")
    payload: dict[str, Any] = {
        "self_id": int(event.self_id),
        "user_id": int(event.user_id),
        "group_id": int(getattr(event, "group_id", 0) or 0) if is_group else None,
        "message_id": int(getattr(event, "message_id", 0) or 0),
        "is_group": is_group,
        "is_master": _is_master(event),
        "message": [_segment_payload(seg) for seg in event.message],
        "sender": {
            "user_id": int(event.user_id),
            "nickname": str(getattr(sender, "nickname", "") or ""),
            "card": str(getattr(sender, "card", "") or ""),
            "role": role,
        },
    }
    if is_group:
        payload["member"] = {
            "role": role,
            "is_admin": role in ("admin", "owner"),
            "is_owner": role == "owner",
            "_info": True,
        }
    return payload


# ---------------------------------------------------------------- 回复转换
def _build_message(segments: list[dict[str, Any]]) -> Message | None:
    parts: list[MessageSegment] = []
    for seg in segments or []:
        kind = seg.get("type")
        data = seg.get("data") or {}
        if kind == "text":
            text = data.get("text")
            if text:
                parts.append(MessageSegment.text(str(text)))
        elif kind == "image":
            file = data.get("file")
            if file:
                parts.append(MessageSegment.image(str(file)))
        elif kind == "at":
            qq = data.get("qq")
            if qq is not None:
                parts.append(MessageSegment.at(str(qq)))
    if not parts:
        return None
    return Message(parts)


# ---------------------------------------------------------------- NoneBot 接线
async def _is_planet_command(event: MessageEvent) -> bool:
    if not isinstance(event, MessageEvent):
        return False
    text = (event.get_plaintext() or "").lstrip()
    if not config.PLANET_PREFIX.match(text):
        return False
    try:
        return await planet_bridge.match(_to_bridge_event(event))
    except BridgeError as error:
        logger.error(f"[planet] 预检失败：{error}", "planet_plugin")
        return False
    except Exception as error:  # pragma: no cover
        logger.error(f"[planet] 预检异常：{error}", "planet_plugin", e=error)
        return False


# 5：高于官方 ai 插件，低于常见功能插件；命中才 block，
# 没命中的 p 开头聊天会照常落到高级 AI（priority 999）那里。
_planet_matcher = on_message(rule=Rule(_is_planet_command), priority=5, block=True)


@_planet_matcher.handle()
async def _handle_planet(bot: Bot, event: MessageEvent) -> None:
    payload = _to_bridge_event(event)
    try:
        result = await planet_bridge.dispatch(payload)
    except BridgeError as error:
        logger.error(f"[planet] 桥接失败：{error}", "planet_plugin")
        await bot.send(event, "星布谷地插件这边暂时没接上，过一会儿再试。")
        return
    except Exception as error:  # pragma: no cover
        logger.error(f"[planet] 调度异常：{error}", "planet_plugin", e=error)
        await bot.send(event, "星布谷地插件处理出错了，过一会儿再试。")
        return

    if result.get("error"):
        logger.warning(f"[planet] 原插件执行报错：{result['error']}", "planet_plugin")

    for reply in result.get("replies") or []:
        message = _build_message(reply.get("segments") or [])
        if message is None:
            continue
        try:
            await bot.send(event, message)
        except Exception as error:
            logger.error(f"[planet] 发送回复失败：{error}", "planet_plugin", e=error)


# ---------------------------------------------------------------- 定时任务主动推送
def _iter_onebot_bots() -> list[Bot]:
    try:
        return [bot for bot in nonebot.get_bots().values() if isinstance(bot, Bot)]
    except Exception:
        return []


async def _on_planet_push(payload: dict[str, Any]) -> None:
    """Node 侧定时任务调用 Bot.pickGroup(gid).sendMsg() 产生的推送。"""
    target = payload.get("target") or {}
    target_type = str(target.get("type") or "")
    target_id = str(target.get("id") or "")
    message = _build_message(payload.get("segments") or [])
    if message is None or not target_id:
        logger.warning("[planet] 主动推送内容为空，忽略", "planet_plugin")
        return
    try:
        numeric_id = int(target_id)
    except ValueError:
        logger.warning(f"[planet] 主动推送目标不是数字：{target_type} {target_id}", "planet_plugin")
        return
    if target_type not in ("group", "private", "friend"):
        logger.warning(f"[planet] 未知主动推送类型：{target_type}", "planet_plugin")
        return

    bots = _iter_onebot_bots()
    if not bots:
        logger.warning("[planet] 没有在线的 OneBot v11 Bot，主动推送已跳过", "planet_plugin")
        return
    last_error: Exception | None = None
    for bot in bots:
        try:
            if target_type == "group":
                await bot.send_group_msg(group_id=numeric_id, message=message)
            else:
                await bot.send_private_msg(user_id=numeric_id, message=message)
            logger.info(
                f"[planet] 主动推送已发送：{target_type} {target_id}",
                "planet_plugin",
            )
            return
        except Exception as error:
            last_error = error
            logger.debug(
                f"[planet] 主动推送尝试失败（bot={getattr(bot, 'self_id', '?')}）：{error}",
                "planet_plugin",
            )
    logger.warning(
        f"[planet] 主动推送发送失败：{target_type} {target_id}：{last_error}",
        "planet_plugin",
    )


planet_bridge.set_push_handler(_on_planet_push)


async def _start_bridge_on_boot() -> None:
    """zhenxun 启动时就把 Node 桥接拉起来，定时任务才能不等消息先跑。"""
    try:
        await planet_bridge.start()
    except Exception as error:
        logger.warning(f"[planet] 预启动 Node 桥接失败：{error}", "planet_plugin")


try:
    _driver = nonebot.get_driver()
    _driver.on_startup(_start_bridge_on_boot)
    _driver.on_shutdown(planet_bridge.aclose)
except Exception:  # pragma: no cover - 通常只在单测直接 import 的极端情况
    pass
