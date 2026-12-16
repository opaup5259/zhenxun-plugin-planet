"""Planet-Plugin 适配层的基础配置。"""

from __future__ import annotations

import os
import re
import shutil
import sys
from pathlib import Path

PLUGIN_DIR = Path(__file__).resolve().parent
BRIDGE_SCRIPT = PLUGIN_DIR / "bridge_node.mjs"


def _find_node() -> str:
    """找 Node 可执行文件：环境变量 > PATH > 常见安装位置（Windows / Linux）。"""
    candidates = [
        os.environ.get("PLANET_BRIDGE_NODE") or os.environ.get("PLANET_NODE") or "",
        shutil.which("node") or "",
        r"C:\Program Files\nodejs\node.exe",
        r"C:\Program Files (x86)\nodejs\node.exe",
        "/usr/local/bin/node",
        "/usr/bin/node",
        "/opt/node/bin/node",
    ]
    for item in candidates:
        if item and Path(item).exists():
            return item
    # zhenxun 的 Playwright 自带一份 node（没有全局 Node 的机器可以直接用）
    try:
        for base in {sys.prefix, getattr(sys, "base_prefix", sys.prefix)}:
            for pattern in (
                "lib/python*/site-packages/playwright/driver/node",
                "Lib/site-packages/playwright/driver/node.exe",
                "playwright/driver/node",
                "playwright/driver/node.exe",
            ):
                for hit in sorted(Path(base).glob(pattern)):
                    if hit.is_file():
                        return str(hit)
    except Exception:
        pass
    # nvm / fnm 这类装在用户目录下的 node
    try:
        for pattern in (
            "~/.nvm/versions/node/*/bin/node",
            "~/.local/share/fnm/node-versions/*/installation/bin/node",
        ):
            for hit in sorted(Path(pattern).expanduser().glob("*"), reverse=True):
                hit_str = str(hit)
                if Path(hit_str).exists() and Path(hit_str).is_file():
                    return hit_str
    except Exception:
        pass
    return "node"


NODE = _find_node()
TIMEOUT = float(os.environ.get("PLANET_BRIDGE_TIMEOUT", "120"))
# 单次 match 预检超时：只做正则匹配，正常是毫秒级
MATCH_TIMEOUT = float(os.environ.get("PLANET_BRIDGE_MATCH_TIMEOUT", "10"))

# 原插件 lib/common.js 的 rulePrefix，先做一次便宜的本地快筛，
# 非 Planet 前缀的消息不会打扰 Node 桥接进程。
PLANET_PREFIX = re.compile(
    r"^(?:planet(?![A-Za-z])|Planet(?![A-Za-z])|PLANET(?![A-Za-z])"
    r"|p(?![A-Za-z])|P(?![A-Za-z])|#杏鲍菇|#星布谷地|#星布)"
)
