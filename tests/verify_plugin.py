"""离线自证：不启动 zhenxun / 不改运行中的进程，只把插件入口和桥接协议核一遍。

跑法（用 zhenxun 的 venv）：
    cd /d D:\\_qq_bot\\zhenxun_bot-2027
    .\\.venv\\Scripts\\python.exe D:\\_workspace\\zhenxun-plugin-planet\\tests\\verify_plugin.py
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
import traceback
from pathlib import Path

PROJECT = Path(r"D:\_workspace\zhenxun-plugin-planet")
ZHENXUN_ROOT = Path(r"D:\_qq_bot\zhenxun_bot-2027")
for p in (str(ZHENXUN_ROOT), str(PROJECT)):
    if p not in sys.path:
        sys.path.insert(0, p)

from tests.helpers import make_event  # noqa: E402

OKS: list[str] = []
FAILS: list[str] = []


def check(name, fn):
    try:
        detail = fn()
        OKS.append(f"{name} -> {detail}" if detail else name)
    except Exception as exc:  # noqa: BLE001
        FAILS.append(f"{name} -> {type(exc).__name__}: {exc}")
        traceback.print_exc()


import nonebot  # noqa: E402

nonebot.init(
    driver="~fastapi+~httpx+~websockets",
    superusers={"10001"},
    command_start={""},
    nickname={"真寻"},
    self_nickname="小真寻",
    db_url="sqlite://:memory:",
    log_level="WARNING",
)
try:
    from nonebot.adapters.onebot.v11 import Adapter as OneBotV11Adapter

    nonebot.get_driver().register_adapter(OneBotV11Adapter)
except Exception:
    traceback.print_exc()


# ---------------------------------------------------------------- import
try:
    loaded = nonebot.load_plugin("zhenxun_plugin_planet")
    import zhenxun_plugin_planet as P  # noqa: E402

    assert loaded is not None, "nonebot.load_plugin 没有返回已加载的插件"
    assert P.__plugin_meta__.name == "星布谷地 Planet"
    OKS.append(f"load_plugin -> {P.__plugin_meta__.name} / {P.__plugin_meta__.extra}")
except Exception as exc:  # noqa: BLE001
    FAILS.append(f"import plugin -> {type(exc).__name__}: {exc}")
    traceback.print_exc()
    print("\n".join(FAILS))
    raise SystemExit(1)


# ---------------------------------------------------------------- 事件形状
def _shape():
    payload = P._to_bridge_event(make_event("p帮助"))
    assert payload["message"][0] == {"type": "text", "text": "p帮助"}, payload
    assert payload["is_group"] is True
    assert payload["sender"]["role"] == "member"
    assert payload["member"]["is_admin"] is False
    assert payload["self_id"] == 99999
    return json.dumps(payload, ensure_ascii=False)[:120]


def _master():
    payload = P._to_bridge_event(make_event("p帮助", user_id=10001))
    assert payload["is_master"] is True
    return "superuser 识别 ok"


check("事件形状", _shape)
check("主人识别", _master)


# ---------------------------------------------------------------- 桥接
async def main():
    from nonebot.adapters.onebot.v11 import Message, MessageSegment

    # 定时任务测试要在一个已订阅的群里发一条提醒；改配置前后要还原。
    import yaml

    planet_root = P.config.PLUGIN_DIR / "vendor" / "yunzai" / "plugins" / "Planet-Plugin"
    cfg_path = planet_root / "config" / "subscribe.yaml"
    def_path = planet_root / "defSet" / "subscribe.yaml"
    cfg_backup = cfg_path.read_bytes() if cfg_path.exists() else None
    cfg_data = yaml.safe_load(
        (cfg_backup.decode("utf-8") if cfg_backup is not None else def_path.read_text("utf-8"))
    ) or {}
    cfg_data["vegOnGroups"] = ["12345"]
    cfg_path.parent.mkdir(parents=True, exist_ok=True)
    cfg_path.write_text(yaml.safe_dump(cfg_data, allow_unicode=True), encoding="utf-8")

    try:
        await _main_bridge(Message, MessageSegment)
    finally:
        if cfg_backup is None:
            cfg_path.unlink(missing_ok=True)
        else:
            cfg_path.write_bytes(cfg_backup)


async def _main_bridge(Message, MessageSegment):
    # Rule: 真命中才阻塞；非指令 / 带前缀但无关的聊天放行
    assert await P._is_planet_command(make_event("p帮助")) is True
    assert await P._is_planet_command(make_event("你吃饭了吗")) is False
    assert await P._is_planet_command(make_event("p 你好")) is False
    assert await P._is_planet_command(make_event("p不存在的指令")) is False
    # @bot p帮助 / 私聊 / # 前缀也走通
    at_ev = make_event(
        "",
        message=Message([MessageSegment.at(99999), MessageSegment.text(" p图鉴 草鱼")]),
    )
    assert await P._is_planet_command(at_ev) is True
    assert await P._is_planet_command(make_event("p帮助", private=True)) is True
    assert await P._is_planet_command(make_event("#星布谷地帮助")) is True
    at_payload = P._to_bridge_event(at_ev)
    assert at_payload["message"][0] == {"type": "at", "qq": "99999"}
    OKS.append("NoneBot Rule -> 命中/放行、@bot、私聊、# 前缀 ok")

    results = {}
    for text in (
        "p帮助", "p帮助 账号", "p帮助 图鉴", "p帮助 图鉴 2",
        "p帮助 社区 4", "p帮助 推送", "p帮助 不存在", "p帮助 账号 2",
        "p图鉴 草鱼", "p海洋生物列表", "p", "p 你好",
    ):
        ev = make_event(text)
        payload = P._to_bridge_event(ev)
        matched = await P.planet_bridge.match(payload)
        out = await P.planet_bridge.dispatch(payload) if matched else None
        results[text] = (matched, out)
        print(f"--- {text!r} matched={matched}")
        if out:
            for r in out.get("replies", []):
                msg = P._build_message(r.get("segments") or [])
                print("   reply:", repr(msg)[:200] if msg else None)
    assert results["p帮助"][0] and results["p帮助"][1]["handled"], results["p帮助"]
    assert results["p图鉴 草鱼"][1]["replies"], "p图鉴 草鱼 没有回复"
    assert results["p"][0] is False, "p 不应命中"
    assert results["p 你好"][0] is False, "p 你好 不应命中"

    def _text_reply(text):
        out = results[text][1]
        kinds = []
        texts = []
        for r in out.get("replies", []):
            for s in r.get("segments") or []:
                kinds.append(s.get("type"))
                if s.get("type") == "text":
                    texts.append(str((s.get("data") or {}).get("text") or ""))
        return kinds, "\n".join(texts)

    help_kinds, help_text = _text_reply("p帮助")
    assert help_kinds == ["text"], help_kinds
    assert "星布谷地 · 指令帮助" in help_text, help_text[:120]
    for category in ("账号", "米游社", "图鉴", "社区", "推送"):
        assert f"`p帮助 {category}`" in help_text, category
    assert "`p帮助 [分类] [页码]`" in help_text
    assert help_text.count("━━━━━━━━━━━━━━") >= 7

    account_kinds, account_text = _text_reply("p帮助 账号")
    assert account_kinds == ["text"], account_kinds
    for expected in (
        "✦ 绑定游戏信息",
        "`p绑定 [游戏名] <UID> <星空码>`",
        "游戏名选填；同一 QQ 可绑定多个账号",
        "第 1/1 页 · 共 5 条",
    ):
        assert expected in account_text, expected

    codex_kinds, codex_text = _text_reply("p帮助 图鉴")
    assert codex_kinds == ["text"], codex_kinds
    assert "共 9 条 · 第 1/2 页" in codex_text, codex_text[:120]
    assert "下一页 `p帮助 图鉴 2`" in codex_text
    cod_kinds, cod_text = _text_reply("p帮助 图鉴 2")
    assert cod_kinds == ["text"], cod_kinds
    assert "共 9 条 · 第 2/2 页" in cod_text
    assert "菜谱图鉴" in cod_text
    assert "上一页 `p帮助 图鉴 1`" in cod_text

    community_kinds, community_text = _text_reply("p帮助 社区 4")
    assert community_kinds == ["text"], community_kinds
    assert "共 17 条 · 第 4/4 页" in community_text
    assert "今日菜价" in community_text
    assert "上一页 `p帮助 社区 3`" in community_text

    push_kinds, push_text = _text_reply("p帮助 推送")
    assert push_kinds == ["text"], push_kinds
    for expected in ("提醒设置", "活动提醒", "菜价刷新提醒", "活动截止提醒", "资讯订阅"):
        assert expected in push_text, expected
    assert "`p提醒 开 活动`" in push_text
    assert "`p资讯订阅`" in push_text

    unknown_kinds, unknown_text = _text_reply("p帮助 不存在")
    assert unknown_kinds == ["text"], unknown_kinds
    assert "未找到分类「不存在」" in unknown_text
    assert "可用分类：账号 / 米游社 / 图鉴 / 社区 / 推送" in unknown_text
    page_kinds, page_text = _text_reply("p帮助 账号 2")
    assert page_kinds == ["text"], page_kinds
    assert "没有第 2 页" in page_text
    OKS.append("p帮助 -> 文字版分类/详情/分页/未知分类/页码越界 ok")

    def _seg_types(text):
        out = results[text][1]
        kinds = []
        for r in out.get("replies", []):
            for s in r.get("segments") or []:
                kinds.append(s.get("type"))
        msg = P._build_message(out["replies"][0]["segments"])
        return kinds, msg

    kinds, msg = _seg_types("p图鉴 草鱼")
    assert "image" in kinds, kinds
    assert msg is not None and str(msg).startswith("[CQ:image"), str(msg)[:80]
    base64_len = len(msg[0].data["file"])
    assert msg[0].data["file"].startswith("base64://") and base64_len > 5000, base64_len
    list_kinds, list_msg = _seg_types("p海洋生物列表")
    assert "image" in list_kinds and str(list_msg).startswith("[CQ:image"), (list_kinds, str(list_msg)[:60])
    OKS.append(
        f"桥接 match/dispatch + 渲染 -> 单图鉴 {base64_len} 字符 base64，列表图为图片，p 与 p 你好 不误拦"
    )

    # handler 端到端：回复消息经 MessageSegment.image 交给 bot.send
    sent = []

    class FakeBot:
        async def send(self, event, message):
            sent.append((event.message_type, message))
            return len(sent)

    await P._handle_planet(FakeBot(), make_event("p图鉴 草鱼"))
    assert sent and sent[0][0] == "group", sent
    first_msg = sent[0][1]
    assert len(first_msg) == 1 and first_msg[0].type == "image", repr(first_msg)[:120]
    await P._handle_planet(FakeBot(), make_event("p帮助", private=True))
    assert sent[-1][0] == "private" and sent[-1][1][0].type == "text", repr(sent[-1][1])[:120]
    assert "星布谷地 · 指令帮助" in str(sent[-1][1][0])
    OKS.append("handler -> p图鉴 草鱼 群聊发图、p帮助 私聊发文字帮助 ok")

    # 定时任务：清单来自原插件 this.task；runTask 与主动推送走 Node -> Python 事件
    task_list = await P.planet_bridge.tasks()
    task_names = {t["name"] for t in task_list}
    expected_tasks = {
        "Planet-Plugin菜价刷新提醒",
        "Planet-Plugin活动与截止提醒",
        "Planet-Plugin米游社资讯检查",
        "Planet-Plugin自动检测更新",
    }
    assert expected_tasks <= task_names, task_names
    assert all("cron" in t and "id" in t for t in task_list), task_list
    if os.environ.get("PLANET_BRIDGE_TASKS") != "0":
        assert all(t.get("scheduled") for t in task_list), task_list
    else:
        assert all(not t.get("scheduled") for t in task_list), task_list
    OKS.append(f"定时任务清单 -> {len(task_list)} 个：{sorted(task_names)}")

    pushed = []

    class PushBot:
        async def send_group_msg(self, group_id, message, **kwargs):
            pushed.append(("group", int(group_id), str(message)))
            return {"message_id": 1}

        async def send_private_msg(self, user_id, message, **kwargs):
            pushed.append(("private", int(user_id), str(message)))
            return {"message_id": 1}

    P._iter_onebot_bots = lambda: [PushBot()]
    P.planet_bridge.set_push_handler(P._on_planet_push)
    run_result = await P.planet_bridge.run_task("Planet-Plugin菜价刷新提醒")
    assert run_result.get("ok") is True, run_result
    for _ in range(60):
        if pushed:
            break
        await asyncio.sleep(0.05)
    assert pushed, "菜价提醒任务没有产生主动推送"
    assert pushed[0][0] == "group" and pushed[0][1] == 12345, pushed
    assert "菜价即将刷新" in pushed[0][2], pushed[0][2][:200]
    OKS.append(f"定时任务主动推送 -> {pushed[0][0]} {pushed[0][1]}：{pushed[0][2][:60]!r}")

    # 非前缀消息在 Python 侧就直接被挡掉（不会打 Node）
    from zhenxun_plugin_planet import config as C

    assert C.PLANET_PREFIX.match("p帮助")
    assert C.PLANET_PREFIX.match("Planet帮助")
    assert C.PLANET_PREFIX.match("#星布谷地p帮助")
    assert not C.PLANET_PREFIX.match("你吃饭了吗")
    OKS.append("前缀快筛 ok")

    await P.planet_bridge.aclose()
    await asyncio.sleep(0.2)


try:
    asyncio.run(main())
except Exception as exc:  # noqa: BLE001
    FAILS.append(f"桥接自证 -> {type(exc).__name__}: {exc}")
    traceback.print_exc()

print("\n=== OK ===")
print("\n".join(OKS))
if FAILS:
    print("\n=== FAIL ===")
    print("\n".join(FAILS))
    raise SystemExit(1)
