# Planet-Plugin

<p align="center">
  <a href="https://github.com/Petitopia/Planet-Plugin"><img src="./resources/common/images/slogan.png" width="320" alt="Planet-Plugin"></a>
</p>
<h1 align="center">Planet-Plugin</h1>
<h4 align="center">🌱 Yunzai 《星布谷地》Bot 插件 ｜ 交流群 1138042372 🌱</h4>

> [!tip]
> 说明
>
> 本插件基于 **TypeScript + SCSS** 与 **ZZZ-Plugin** 工程架构构建，仅供学习与玩家社群交流使用。
>
> 在使用或提交 PR 前请 **务必** 完整阅读 `README` 内容。

# 安装

进入 Yunzai 根目录，运行下述指令安装：

使用 GitHub

```bash
git clone --depth=1 https://github.com/Petitopia/Planet-Plugin.git ./plugins/Planet-Plugin
```

进入插件目录安装依赖（如自行从 `dev` 分支构建）：

```bash
cd ./plugins/Planet-Plugin
pnpm install
pnpm build
```

安装后重启 Yunzai 即可使用（如安装默认 `main` 发行分支则无需手动编译）。

# 功能
本插件与<a href="https://github.com/kissnavel/genshin">genshin</a>插件存在联动，优先使用该插件当前选中的已绑定的星布谷地UID、星空码、CK，自行选择是否安装该插件。

以下所有功能前缀支持：`p`、`pp`、`planet`、`#星布谷地`、`#星布`、`#杏鲍菇` 任选其一（大小写不敏感）。

| 分类 | 功能 | 示例指令 |
| --- | --- | --- |
| 基建 | 帮助总览 / 模块帮助 | `p帮助`、`p帮助 星谷图鉴` |
| 基建 | 账号绑定 / 切换 / 查询 / 解绑 | `p绑定 100000001 XBGD1234`、`p更新 100000001 ABCD1234`、`p切换 100000001`、`p我的`、`p解绑` |
| 基建 | 插件更新检查与更新 | `p检查更新`、`p更新` |
| 图鉴 | 物品 / 生物 / 花卉 / 菜谱 / 作物详情 | `p图鉴 草鱼`、`p物品 树胶`、`p生物 樱鳟`、`p服装 小雏菊` |
| 图鉴 | 各类图鉴整表（含花卉杂交全流程图） | `p海洋生物列表`、`p海岸生物列表`、`p陆地生物列表`、`p家具列表`、`p服饰列表`、`p花卉列表`、`p友邻列表`、`p菜谱列表` |
| 图鉴 | 菜谱详情与食材反查 | `p菜谱 清炖草鱼汤`、`p菜谱 竹笋` |
| 图鉴 | 花卉图鉴与杂交路线 | `p花卉 月相玫瑰` |
| 图鉴 | 友邻好感与赠礼偏好 | `p友邻 云果`、`p好感 缇卡` |
| 星屿 | 星屿图鉴与特产反查 | `p星屿列表`、`p星屿 竹屿`、`p星屿特产 龙血木` |
| 社区 | 今日菜价查询与发布 | `p菜价`、`p菜价 番茄`、`p菜价 发布 120 150 180` |
| 社区 | 联机组队查询 / 加入 / 发布 | `p组队`、`p组队 加入 1`、`p组队 发布 啊咪啦牌 开心局 4 12/05 20:00` |
| 社区 | 邀请码互助与分享 | `p邀请码`、`p邀请码 D96CUB8N` |
| 社区 | 寄售 / 求购市场 | `p寄售`、`p求购`、`p寄售 发布 竹笋 20 100` |
| 社区 | 巨物排行榜查询与提交 | `p排行`、`p排行 草鱼`、`p排行 提交 草鱼 72.0` |
| 社区 | 格连商店 / 特色花卉种子 | `p商店`（默认出图，渲染失败回退文字）、`p商店 <商品名>`、`p商店 <页码> [商品名]`、`p商店 发布 <商品名1> <商品名2> …`（需绑定）、`p花卉种子` |
| 社区 | 社区活动与谷地工坊 | `p社区活动`、`p社区活动 1`、`p谷地工坊` |
| 社区 | 米游社资讯与官方兑换码 | `p资讯`、`p公告`、`p热帖`、`p攻略帖`、`p资讯订阅`、`p兑换码`、`pcode` |
| 社区 | 智能问答助手 | `p智能问答 树胶能卖吗` |
| 米游社 | Cookie 绑定 / 资料 / 签到 | `p绑定ck <Cookie>`、`p解绑ck`、`p资料`、`p签到`、`p签到奖励` |
| 提醒 | 全局群提醒（活动 / 菜价 / 截止） | `p提醒`、`p提醒 开 菜价`、`p提醒 关 活动` |

本地绑定和更新的格式为 `p绑定 [游戏名] <UID> <星空码>`、`p更新 [游戏名] <UID> <星空码>`。游戏名选填，仍可使用 `p绑定 云果 100000001 XBGD1234`。省略时保留该 UID 已有的游戏名，未填写时账号卡片显示 UID。社区发布不读取 genshin 昵称，依次使用同一 UID 的本地游戏名、该角色绑定时保存的昵称、当前群名片、QQ 昵称，最后才用 UID。所选名称会作为发布者名称发送到星光小站。

查询本人战绩、签到和兑换时，若云崽 `genshin` 已选中星布谷地角色，Planet 只使用该 UID；找不到拥有该角色的 Cookie 时会提示补绑，不会改用其他角色。未选中共享角色时才使用 Planet 本地绑定或从可用 Cookie 发现星布角色。旧版 genshin 不支持仅有星布角色的账号时，请私聊使用 `p绑定ck <Cookie>`；验证失败不会覆盖原绑定。允许查询他人时（`query.others`），`p资料 @某人` 会按被查询者的绑定和 Cookie 查询星布战绩；也可直接用 `p资料 <米游社UID或昵称>` 查询公开资料。社区操作也优先使用云崽当前角色：加入组队不需要星空码；发布或提交时优先使用该角色在 genshin 中绑定的星空码，未绑定时才使用同一 UID 的 Planet 本地星空码。同时有 genshin 星布角色且该版本支持星空码管理时，请用 `，绑定星空码 <UID> <星空码>` 绑定或更新、用 `，删除星空码 <UID>` 删除手动绑定的星空码；`p更新` 只提示 genshin 指令，不改本地数据。旧版不支持星空码管理或尚无共享角色时，仍可用 `p更新 [游戏名] <UID> <星空码>` 更新本地绑定。已有 genshin 星布角色时，绑定用 `，绑定uid <UID>`，切换和删除先用 `，uid` 查看列表，再用 `，uid1` 或 `，删除uid1`（将 `1` 换成对应序号；通过 CK 绑定的 UID 不能单独删除）。没有 genshin 星布角色时，仍可用 `p绑定`、`p切换`、`p解绑` 管理 Planet 本地账号。

# 多数据源架构与优先级（0–100）

所有查询与写入均由 `DataSourceManager` 统一调度，可在 `config/sources.yaml` 或锅巴面板中为每个源单独配置 **0–100 优先级（数值越大越优先）** 与启停状态：

- `xbgd`（星光小站 `https://xbgd.sanha2333.cn/api`，默认 `85`）：P0/P1 主动态社区数据源，内置响应缓存与断网降级
- `bugubook`（杏鲍菇手册，默认 `80`）：菜谱主数据源适配槽位
- `local`（本地静态库与 UGC 兜底，默认 `70`）：随插件分发的 `resources/data/*.json` 与本地 `data/Planet-Plugin/ugc/` 持久层
- `buyan`（Buyan Cookbook，默认 `60`）：菜谱英文对照与补集数据源
- `miyoushe`（米游社 Planet 预留适配器，默认 `50`）：**当前米游社官方暂未开放接口**，已预留标准 `IMiyousheClient` 适配器与礼貌限频退避，默认返回显式标记 `Mock` 的示例数据；后续官方接口上线后仅需注入真实 Client 实现即可
- `mock`（本地 Mock 模拟源，默认 `20`）：外部站点不可达或尚无社区上报时的兜底模拟数据源

## 攻略、图鉴协作

若宿主已安装通用图鉴插件，可配合以下社区项目互补使用：

- [Atlas](https://github.com/Nwflower/Atlas)
- [Mora-Plugin](https://gitee.com/Rrrrrrray/mora-plugin)

## QQBot 快捷按钮与回退策略

在支持 `segment.button` 的 TRSS-Yunzai + QQBot-Plugin 环境中，组队发布、邀请码上架与寄售/求购等交互会自动附加回调按钮；在频道、私信或不支持按钮的适配器（OneBot / icqq / Satori 等）下会自动回退为图片或纯文本回复。可通过锅巴面板或 `config/config.yaml` 中 `buttons.enable` 开关控制。

## 资源管理

插件默认随包分发经无水印核验的《星布谷地》官方公开背景与角色徽章资源（`resources/common/images/`）。

# 贡献

请先 `fork` 或切换至本仓库 **`dev` 分支**，修改 **`dev` 分支** 并测试完成后提交 PR。

**请注意：**

> [!important]
> 请勿直接修改 **`main`** 分支的 `dist/` 等编译产物；请基于 `dev` 分支修改并提交 PR，CI 会自动编译 TS 并同步到 `main`。
>
> 请勿直接修改 **`resources`** 下的 `.css` 编译产物；请基于 `dev` 分支对应的 `.scss` 文件修改并提交，CI 会自动编译 SCSS 并同步到 `main`。

## 开发规范

* 提交前请确保本地已运行 `pnpm check`，能够成功通过且无报错
* 回归测试：`pnpm test`，使用模拟消息与本地数据，不依赖外部线上状态
* 代码风格请参考 [eslint.config.mjs](./eslint.config.mjs)
  * 代码自检：`pnpm lint`
  * 自动修复：`pnpm lint:fix`

## TS 环境、编译

* 在宿主环境下（如将插件安装于 TRSS-Yunzai / Miao-Yunzai 中进行开发），使用 [tsconfig.json](./tsconfig.json)：
  * 全部编译：`pnpm build`
  * 监听编译：`pnpm watch`
* 在脱离宿主环境下（如独立开发或在 GitHub Actions 中编译），使用 [tsconfig.src.json](./tsconfig.src.json)：
  * 全部编译：`pnpm build:src`
  * 监听编译：`pnpm watch:src`

## SCSS 编译

* 本项目所有模板样式均使用 SCSS 编写（位于 [resources](./resources/) 各子目录），开发时请修改 `.scss`，切勿提交生成的 `.css` 文件：
  * 全部编译：`pnpm build:css`
  * 监听编译：`pnpm watch:css`

# 鸣谢

- 架构与工程规范参考 [ZZZure/ZZZ-Plugin](https://github.com/ZZZure/ZZZ-Plugin)
- 社区生态与公开数据参考：
  - [星光小站](https://xbgd.sanha2333.cn)
  - [杏鲍菇手册](https://bugubook.cn)
  - [Petit Planet Cookbook](https://blog.buyan.me)
  - [谷地工坊](https://petitmaker.com.cn)
  - 布谷工具箱

## 仓库贡献者

<a href="https://github.com/Petitopia/Planet-Plugin/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=Petitopia/Planet-Plugin" />
</a>

## Repobeats

![Repobeats analytics](https://repobeats.com/Petitopia/Planet-Plugin?theme=light&size=medium&period=30)

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=Petitopia/Planet-Plugin&type=Date)](https://star-history.com/#Petitopia/Planet-Plugin&Date)

# 其他

- 本项目仅供学习使用，请勿用于商业用途
- [AGPL-3.0 License](./LICENSE)
