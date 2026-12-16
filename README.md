# 星布谷地 Planet-Plugin → zhenxun_bot 外层适配

> **Fork 自 [Petitopia/Planet-Plugin](https://github.com/Petitopia/Planet-Plugin)**。本项目是给 zhenxun_bot（NoneBot2 / OneBot v11）做的外层适配，不是原插件的官方分支；原插件的 `dist/` 与 `resources/` 保持原样，版权归原作者所有。（适配时基于上游 `main` 的 `8f14792`，2026-12-13）

> **维护说明：不保证持续维护。** 本项目按现状提供，不承诺跟进上游更新、修复所有问题或兼容未来的 zhenxun_bot / Planet-Plugin 版本；issue 和 PR 不保证及时处理。

**版本 0.3.0** · 在 zhenxun_bot 外面套一层 Python 插件 + Node 常驻桥接进程，原插件的 `dist/` 与 `resources/` 一行不改。已在 Windows 本地自测，也在 Linux 的 zhenxun_bot（OneBot v11）上部署验证过；不同环境仍可能出问题，见文末「验证与已知薄弱点」。

---

## 1. 原理（怎么做「外层适配」）

```
QQ / OneBot v11
      │
      ▼
zhenxun_bot (NoneBot2)
      │  on_message(rule=_is_planet_command, priority=5, block=True)
      ▼
zhenxun_plugin_planet/__init__.py       ← Python 适配层（本目录）
      │  逐行 JSON（stdin/stdout），一把锁串行
      ▼
bridge_node.mjs（常驻 Node 子进程）      ← Yunzai 全局垫片 + 调度
      │  补齐 plugin / logger / segment / Bot / e.runtime.render
      ▼
vendor/yunzai/plugins/Planet-Plugin/    ← 原插件原样拷贝（dist / resources / defSet）
      │  按原 Yunzai loader 的优先级、event、正则规则分派
      ├─ replies → MessageSegment（图片 base64:// / 文本）→ bot.send
      └─ this.task（node-schedule）→ Bot.pickGroup().sendMsg() → push 事件 → Python → OneBot 群/私聊
```

要点：

- **只命中才拦截**：先由本地正则快筛，再让 Node 走一遍原插件所有 rule。命中才 `block`，`p` 开头的普通聊天或无关指令会继续落到 zhenxun 的 AI（`advanced_ai` priority 999）等后续 matcher，不会吞消息。
- **调度规则与 Yunzai 对齐**：按 `priority` 升序、`event` 过滤、`new RegExp(reg).test(e.msg)`、处理函数返回 `false` 继续下一个规则/插件。
- **渲染也接上了**：`e.runtime.render` 用 `art-template` 渲染原插件模板，再用系统 Edge/Chrome（headless）截图 `#container`，默认输出 JPEG（`base64://`）。没有浏览器时自动退回文本（部分列表页会只剩「共 N 项」这类兜底）。
- **p帮助 是文字版**：`bridge_node.mjs` 在调度前拦截帮助指令，`help_node.mjs` 读取上游 `helpRegistry`，按 账号 / 米游社 / 图鉴 / 社区 / 推送 分类并分页排版成纯文本（不再截图，手机端也能直接复制指令）。
- **定时任务也接上了**：Node 侧用和 Yunzai 相同的 `node-schedule` 跑原插件 `this.task` 里的 cron；任务调用 `Bot.pickGroup(gid).sendMsg(...)` 时，桥接层以 stdout push 事件回传，Python 再通过 OneBot v11 的 `send_group_msg` / `send_private_msg` 发出去。zhenxun 启动时会预拉起 Node 进程，不用等第一条消息；`PLANET_BRIDGE_TASKS=0` 可关闭定时任务。
- **原插件升级**：替换 `vendor/yunzai/plugins/Planet-Plugin` 目录即可，适配层不用跟着动（除非原插件新增了运行时全局/依赖）。

---

## 2. 目录结构

```
zhenxun_plugin_planet/               ← 整个目录拷进 zhenxun 的 plugins 目录
├── __init__.py                      NoneBot 插件入口（matcher / metadata / handler）
├── config.py                        Node 路径、超时、前缀快筛
├── bridge.py                        Python 侧 Node 子进程客户端
├── bridge_node.mjs                  Node 侧 Yunzai 垫片 + 调度主循环
├── help_node.mjs                    p帮助 文字版（分类/分页/排版）
├── render_node.mjs                  art-template + puppeteer-core 截图渲染
├── package.json / package-lock.json
├── node_modules/                    依赖目录（源码仓库不提交；用 `npm ci` 生成）
└── vendor/yunzai/
    ├── plugins/Planet-Plugin/       原插件 main 分支原样（dist、resources、defSet…）
    └── data/Planet-Plugin/          运行期数据（账号绑定等，首次运行自动建）
```

---

## 3. 服务器要求（Linux）

| 项 | 说明 |
|---|---|
| Python | 直接使用 zhenxun 自己的 venv / 进程，无需额外 Python 包 |
| Node.js | **≥ 18**（推荐 20/22 LTS）。`node -v` 可查；`PLANET_BRIDGE_NODE` 可指定绝对路径。服务器没有全局 Node 时，会自动找 zhenxun venv 里 Playwright 自带的 `playwright/driver/node`（实测 v24.11.1 可用） |
| 浏览器 | 渲染图鉴/列表图片用，推荐 Chromium/Chrome ≥ 112；**可选**，没有时退回文本 |
| 字体 | 建议装中文字体（`fonts-noto-cjk`），否则渲染图里的中文可能变方块 |
| 目录权限 | 运行 zhenxun 的用户要对 `zhenxun_plugin_planet/` 有写权限（原插件要写 `config/`、`vendor/yunzai/data/`、`.render-profile/`、`.render-tmp/`） |
| 时区 | 定时任务沿用原插件 cron 的「服务器本地时间」，请确保进程时区是 `Asia/Shanghai`（或启动前 `export TZ=Asia/Shanghai`）；否则 11/19 点菜价提醒等会按服务器时区跑 |

Debian / Ubuntu 安装示例：

```bash
# 已经装好 Node 18+ 的跳过
node -v

# Chromium + 中文字体（包名随发行版略有差异；chromium 有的系统叫 chromium-browser）
sudo apt-get update
sudo apt-get install -y chromium fonts-noto-cjk

# 验证路径能找到（找不到就 export PLANET_CHROME=/实际路径）
which chromium chromium-browser google-chrome 2>/dev/null
```

说明：

- 如果机器上没有全局 `node`，但有 Playwright，适配层会自动使用 `venv/bin/python` 对应 site-packages 里的 `playwright/driver/node`；仍找不到时在启动环境里 `export PLANET_BRIDGE_NODE=/实际/路径/node`。
- 如果机器上已经有 **Playwright** 的浏览器（`~/.cache/ms-playwright/`、`/root/.cache/ms-playwright/`、`$PLAYWRIGHT_BROWSERS_PATH`），适配层会自动扫描复用，不必重装。
- GitHub 源码仓库不带 `node_modules`；首次从源码部署时先在 `zhenxun_plugin_planet` 目录里执行 `npm ci --omit=dev`（依赖均为纯 JS，无原生 `.node` 模块）。
- 无头浏览器以 `--no-sandbox` 启动（容器/root 用户友好）。

---

## 4. 部署步骤

1. 在服务器上拉源码并安装 Node 依赖（需要 Node 18+）：

   ```bash
   git clone https://github.com/opaup5259/zhenxun-plugin-planet.git
   cd zhenxun-plugin-planet/zhenxun_plugin_planet
   npm ci --omit=dev
   ```

2. 把 `zhenxun_plugin_planet/` 整个目录放到 zhenxun 的 plugins 目录。本仓库的布局是 `zhenxun/plugins/`；如果你的 zhenxun 版本用根目录 `plugins/`，放那里即可。

   ```bash
   cp -a zhenxun_plugin_planet /path/to/zhenxun_bot/zhenxun/plugins/
   ```

3. 确认 Node 与浏览器可用：

   ```bash
   node -v
   which chromium || which chromium-browser || which google-chrome
   ```

   如果 `node` 不在 zhenxun 进程的 PATH 里，在启动环境里 `export PLANET_BRIDGE_NODE=/usr/bin/node`。
   浏览器找不到时 `export PLANET_CHROME=/usr/bin/chromium`。

4. **重启 zhenxun_bot**（插件是启动时扫描加载的；不重启不会生效）。

5. 在 QQ 里发：

   ```
   p帮助
   p帮助 账号
   p帮助 图鉴 2
   p图鉴 草鱼
   p海洋生物列表
   ```

   能收到图（或文本）就通了。首次渲染会启动无头浏览器，第一张图会慢几秒；`p帮助` 已是纯文字，不会启动浏览器。

6. 如果没反应，看 zhenxun 日志里 `planet_plugin` 相关行；Node 桥接的 stderr 会以 debug 级别进 zhenxun 日志（默认 `logger.debug("[planet-bridge] ...")`）。临时把 `PLANET_BRIDGE_RENDER=0` 可排除浏览器问题。

---

## 5. 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `PLANET_BRIDGE_NODE` / `PLANET_NODE` | 自动找 | Node 可执行文件路径 |
| `PLANET_BRIDGE_TIMEOUT` | `120` | dispatch（执行一条指令）超时秒数 |
| `PLANET_BRIDGE_MATCH_TIMEOUT` | `10` | match（规则预检）超时秒数 |
| `PLANET_BRIDGE_RENDER` | 开 | 设 `0` 关闭截图渲染，走文本兜底 |
| `PLANET_BRIDGE_RENDER_FORMAT` | `jpeg` | 设 `png` 用 PNG（更大更清晰） |
| `PLANET_BRIDGE_RENDER_QUALITY` | `90` | JPEG 质量 |
| `PLANET_BRIDGE_TASKS` | 开 | 设 `0` 关闭原插件定时任务（恢复「到点不推」的行为） |
| `PLANET_BRIDGE_DEBUG` | 关 | 设 `1` 输出渲染步骤 / 调度器调试日志（stderr） |
| `PLANET_BRIDGE_PROTOCOL_TIMEOUT` | `45000` | Puppeteer 单次 CDP 命令超时毫秒数；页面卡死时到点回退文字 |
| `PLANET_CHROME` / `PLANET_BROWSER` / `CHROME_PATH` / `PUPPETEER_EXECUTABLE_PATH` | 自动找 | 浏览器路径 |

zhenxun 自己的 HTML 渲染配置 `HTMLRENDER_BROWSER_EXECUTABLE_PATH` 也会被拿来作为浏览器候选；如果该值是旧机器的 Windows 路径，会跳过并继续找系统 Chromium / Playwright 缓存。

---

## 6. 支持的指令前缀

实际生效的是原插件 `rulePrefix`：

```
p / P / planet / Planet / PLANET / #星布谷地 / #星布 / #杏鲍菇
```

注意原插件帮助里写的 `pp` 在 `rulePrefix` 里其实匹配不到（上游文案与正则不一致），本适配**沿用原样**，没有额外加 `pp`。`p帮助` 现在是纯文字版，支持 `p帮助 <分类> [页码]`（如 `p帮助 账号`、`p帮助 图鉴 2`）。

---

## 7. 已知限制 / 与原 Yunzai 环境的差异

- **定时任务已接上，但有边界**：原插件当前共 4 个 `this.task`：菜价刷新提醒（每天 11:00 / 19:00）、活动与截止提醒（每 10 分钟检查一次）、米游社资讯检查（每 30 分钟）、自动检测更新（每 10 分钟，`config.yaml` 的 `update.autoCheck` 默认为 `true`）。前三个会真正发 QQ 消息（菜价到点即发；活动临近时间才发；资讯需先用 `p资讯订阅` 开启），更新检查只打日志（仓库副本没有 `.git`，`git fetch` 失败后静默跳过）。
- **主动推送的群来源**：原插件用 `Bot.gl` 枚举群，再按 `subscribe.yaml` 里的 `*OnGroups` 过滤；本适配的 `Bot.gl` 由 `subscribe.yaml` 中出现的群号数组拼出来（当前就是 `newsGroups` / `activityOnGroups` / `vegOnGroups` / `deadlineOnGroups` 等）。当前 4 个任务都能正常工作；以后上游如果新增「向 Bot 所在的全部群广播、但不看配置」的任务，需要再给适配层补真实群列表。推送时若没有在线的 OneBot v11 Bot，会记 warning 并跳过，不排队重试。
- **`p提醒` 与 `p资讯订阅` 可以正常用**：开关写入原插件的 `config/subscribe.yaml`，定时任务下一轮即按新配置推送。提醒开关首次开启后，对应群在 `Bot.gl` 里出现。活动详情原来是 `makeForwardMsg` 合并转发，这里会摊平成普通图文消息（多个段落/图片依次发），不是 QQ 合并转发卡片。
- **`e.group` / `e.friend` 没有**：需要合并转发（`makeForwardMsg`）的指令回图（`plugin.js` / `island.js` 的 `replyGroupedPages`、`listRegions` 如此），原插件本身有兜底会改为逐条发图，所以多页列表会连发多张图，而不是一条合并转发。
- **不要多 worker 启动 zhenxun**：调度器在 Node 子进程里，每个 zhenxun 进程都会起一个桥接，多 worker 会导致同一个定时任务重复推送、重复回复。
- **按钮**：OneBot v11 没有 QQ 机器人按钮，`e.bot.adapter.id` 固定为 `OneBotv11`，按钮路径关闭；需要按钮的交互只剩文字/图片。
- **米游社相关**：`sharedRole.js` 引用的 `genshin/model/mys/NoteUser.js` 不存在（已 try/catch 退化成本地绑定）；没有 Genshin 的米游社角色数据。
- **Redis 未接**：`globalThis.redis` 留空，原插件里 `r?.get` 等缓存逻辑自动跳过，不影响功能正确性，只是不缓存。
- **外链图片/接口**：原插件会访问 `xbgd.sanha2333.cn`、`bugubook`、`gameta.gg` 等外部数据/图片源。大陆服务器上若 `gameta.gg` 等外链不通，渲染图里对应图片会缺（每张图最多等 4 秒，不会卡死）；依赖 API 的指令在该网络不通时仍会失败并回退提示。
- **无头浏览器资源占用**：浏览器进程常驻，约占 100–300MB 内存；图鉴/列表渲染单张耗时数秒。服务器内存紧张可设 `PLANET_BRIDGE_RENDER=0` 关闭渲染（功能降级为文字）。
- **账号/配置数据位置**：绑定信息等写在 `vendor/yunzai/data/Planet-Plugin/`，配置文件在 `vendor/yunzai/plugins/Planet-Plugin/config/`。迁移/备份时请带上这两个目录。

---

## 8. 自测（开发机）

`tests/verify_plugin.py` 不启动 zhenxun 服务，只做：

- `nonebot.load_plugin("zhenxun_plugin_planet")` 真实加载并检查 `PluginMetadata`；
- `_to_bridge_event` 事件形状（群聊/私聊/@bot/主人识别）；
- `_is_planet_command` 命中与放行（`p帮助`、`p 你好`、`p不存在的指令`、`#星布谷地帮助`、@bot、私聊）；
- Node `match` / `dispatch`：`p帮助`、`p帮助 账号`、`p帮助 图鉴 2` 走文字分类/分页；`p图鉴 草鱼`、`p海洋生物列表` 仍产出图片，`p` 与 `p 你好` 不误拦；
- `p帮助` 文字版断言：五个分类、详情分隔线/标题/反引号指令/描述、图鉴与社区分页、推送条目、未知分类与页码越界；
- 渲染产物是 `base64://` 且 `p图鉴 草鱼` 单图约 29 万字符 base64（JPEG 默认）；
- `_handle_planet` 调 `bot.send`：`p图鉴 草鱼` 群聊发图片，`p帮助` 私聊发文字帮助；
- 定时任务清单：Node 返回 4 个原插件任务，`scheduled: true`（`PLANET_BRIDGE_TASKS=0` 时不要求）；
- 主动推送：临时给测试配置加入 `vegOnGroups: ["12345"]`，`runTask("Planet-Plugin菜价刷新提醒")` 触发 `Bot.gl` → `Bot.pickGroup(12345).sendMsg()` → stdout push → Python `_on_planet_push` → 假 OneBot Bot 的 `send_group_msg`，断言群号与文案；测试前后还原 `subscribe.yaml`。

Linux / macOS：

```bash
cd /path/to/zhenxun_bot
PYTHONIOENCODING=utf-8 PYTHONUTF8=1 .venv/bin/python /path/to/zhenxun-plugin-planet/tests/verify_plugin.py
```

Windows：

```powershell
cd C:\path\to\zhenxun_bot
$env:PYTHONIOENCODING='utf-8'; $env:PYTHONUTF8='1'
.\.venv\Scripts\python.exe C:\path\to\zhenxun-plugin-planet\tests\verify_plugin.py
```

反向验证：加 `$env:PLANET_BRIDGE_RENDER='0'` 再跑，图片断言应失败（说明检查真的依赖渲染），去掉后恢复通过。

另外 `tests/probe_commands.py <指令...>` 可逐条探测原插件回复（`PROBE_SAVE` 保存图片）。

---

## 9. 验证与已知薄弱点（照实说）

- 本地 Windows 实测通过：真实 `nonebot.load_plugin`、事件转换、规则放行/命中、桥接调度、JPEG 渲染、`_handle_planet` 发送路径。
- 定时任务实测：`verify_plugin.py` 里 `tasks` 返回 4 个任务且全部已排程，手动执行菜价提醒任务能经协议推送到假 Bot；另外把更新任务 cron 临时改成每秒一次，确认 `node-schedule` 到点真的触发了任务（日志有「定时任务开始/完成」），测试完已还原配置。
- 反向验证做过：`PLANET_BRIDGE_RENDER=0` 时图片断言变红，恢复后变绿。
- Linux 实机验证（0.2.1）：在 zhenxun_bot / OpenCloudOS 9 / OneBot v11 环境完成部署，插件加载、Node 桥接启动、4 个定时任务注册和 `p图鉴 草鱼` 渲染出图均通过（Node 24 + Playwright Chromium 1200）。其他发行版 / Node 版本没有逐一覆盖；渲染失败先看 `PLANET_CHROME` 与日志，定时任务注意进程时区。
- 0.2.2 修复：`render_node.mjs` 在把资源磁盘路径换成 `file://` URL 时，会识别 `getImg()` 已经带 `file://` 的图片地址，不再拼出 `file://file://...` 的坏地址；`p花卉列表` 在 Windows 本地和 Linux 实机都验证 120 张图片全部加载成功（Node 24 + Edge/Chromium）。
- 0.3.0 变更：`p帮助` 从图片改为纯文字版；`help_node.mjs` 按 账号 / 米游社 / 图鉴 / 社区 / 推送 分级，详情按 5 条/页分页（`p帮助 <分类> [页码]`），每条为「分割线 + 标题 + 反引号指令 + 描述 + 分割线」；指令清单实时读取上游 `helpRegistry`。
- **没有直接目视渲染图**（受限的验证环境里看不了图）：用 PNG/JPEG 头、尺寸和像素颜色分布核对了「不是白图、CSS 背景生效」；图里文字/图片是否正确请以实际发到 QQ 的效果为准。
- **没有在真实 QQ / NapCat 里发送过消息**：验证到 `bot.send(Message)` 和 OneBot v11 连接/出图。大图通过 OneBot 传输的实际表现（尤其 100+ 项的列表图，JPEG 后约 1MB 内）未实测；如遇发送失败，可调低质量或改用 PNG 观察。
- **原插件部分数据路径**：`p菜谱 清炖草鱼汤` 在开发机上返回「未找到」（原插件 data-full 里没有该名称，可能是上游数据版本差异），与本适配无关。
- 测试文件在仓库根目录的 `tests/`，**不在** zhenxun 要加载的 `zhenxun_plugin_planet/` 里；部署时只拷 `zhenxun_plugin_planet/` 即可。

---

## 10. 更新原插件

> 升级（包括旧版 → 0.2.1 / 0.2.2 / 0.3.0）前先备份 `zhenxun_plugin_planet/vendor/yunzai/plugins/Planet-Plugin/config/` 和 `zhenxun_plugin_planet/vendor/yunzai/data/Planet-Plugin/`。新包不带 `config/`（首次启动会从 `defSet/` 生成默认值），覆盖后把旧 `config/` 放回去，否则 `p提醒` / `p资讯订阅` 的群开关会重置；`data/` 里是账号绑定和资讯推送进度。

```bash
# 以服务器实际 zhenxun 路径为准
cd /path/to/zhenxun/plugins/zhenxun_plugin_planet/vendor/yunzai/plugins
mv Planet-Plugin Planet-Plugin.bak
git clone --depth 1 https://github.com/Petitopia/Planet-Plugin Planet-Plugin
rm -rf Planet-Plugin/.git
```

（如果目标机器无法直接连 GitHub，在能访问的机器上拉好后打包上传，保留 `dist/`、`resources/`、`defSet/`、`index.js`、`package.json` 结构即可。）

---

## License

原插件 [Petitopia/Planet-Plugin](https://github.com/Petitopia/Planet-Plugin) 使用 **AGPL-3.0** 许可证。本仓库是它的 Fork / 衍生适配，同样以 **AGPL-3.0** 发布，完整条款见仓库根目录的 [LICENSE](LICENSE)；原插件的版权归原作者所有。
