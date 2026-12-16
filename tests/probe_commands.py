"""逐条打印原插件在各指令下的回复（离线/在线混合探测）。"""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

PROJECT = Path(r"D:\_workspace\zhenxun-plugin-planet")
ZHENXUN_ROOT = Path(r"D:\_qq_bot\zhenxun_bot-2027")
for p in (str(ZHENXUN_ROOT), str(PROJECT)):
    if p not in sys.path:
        sys.path.insert(0, p)

import nonebot  # noqa: E402

nonebot.init(driver="~fastapi+~httpx+~websockets", superusers={"10001"}, command_start={""},
              self_nickname="小真寻", db_url="sqlite://:memory:", log_level="WARNING")
from nonebot.adapters.onebot.v11 import Adapter as OneBotV11Adapter  # noqa: E402

nonebot.get_driver().register_adapter(OneBotV11Adapter)

from zhenxun_plugin_planet import _to_bridge_event, planet_bridge  # noqa: E402
from tests.helpers import make_event  # noqa: E402


async def main():
    cmds = sys.argv[1:] or [
        "p海洋生物列表", "p家具列表", "p菜谱列表", "p花卉列表", "p星屿列表",
        "p友邻列表", "p社区活动", "p菜价", "p商店", "p排行", "p兑换码",
    ]
    for text in cmds:
        payload = _to_bridge_event(make_event(text))
        matched = await planet_bridge.match(payload)
        print(f"\n=== {text} matched={matched}")
        if not matched:
            continue
        try:
            out = await planet_bridge.dispatch(payload)
        except Exception as err:  # noqa: BLE001
            print("  ERROR:", type(err).__name__, err)
            continue
        if out.get("error"):
            print("  plugin error:", out["error"][:300])
        for i, r in enumerate(out.get("replies") or []):
            for seg in r.get("segments") or []:
                t = seg.get("type")
                if t == "text":
                    txt = seg["data"].get("text", "")
                    print(f"  reply[{i}] text ({len(txt)} chars): {txt[:260]!r}")
                else:
                    file = (seg.get("data") or {}).get("file", "")
                    if seg.get("type") == "image" and str(file).startswith("base64://"):
                        import base64
                        import os

                        raw = base64.b64decode(file[9:])
                        dest = os.environ.get("PROBE_SAVE")
                        if dest:
                            Path(dest).write_bytes(raw)
                        print(f"  reply[{i}] image: {len(raw)} bytes" + (f" -> {dest}" if dest else ""))
                    else:
                        print(f"  reply[{i}] {seg.get('type')}: {str(seg.get('data'))[:120]}")
    await planet_bridge.aclose()
    await asyncio.sleep(0.2)


asyncio.run(main())
