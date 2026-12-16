# AGENTS.md

本仓库（**Planet-Plugin**，Yunzai 云崽「星布谷地」Bot 插件）参考 **ZZZ-Plugin** 的工程架构与开发规范进行搭建。

---

## 1. ZZZ-Plugin 架构提炼与总结

### 1.1 分支与发布模型（TS 源码与 JS 产物分离）
- **`dev` 分支**：存放 TypeScript 源码（`src/`）、SCSS 样式源码（`resources/**/*.scss`）、默认配置（`defSet/`）与工程配置文件。禁止直接提交编译后的 `dist/` 或生成的 `.css` 文件。
- **`main` 分支**：存放可直接被 Yunzai 运行的编译产物（`dist/`、编译后的 `.css` 等），不包含 `src/` 源码目录。
- **自动化同步（GitHub Actions）**：
  - `build-and-sync.yml`：每次推送到 `dev` 分支时，自动执行 `pnpm install` → `pnpm run build:src` → `pnpm run build:css`，随后通过 `git worktree` 将产物（排除 `.git`、`node_modules`、`src`）同步并提交推送到 `main` 分支。
  - `pr-check.yml`：拦截直接向 `main` 分支发起的 PR；对向 `dev` 分支的 PR，检查禁止包含生成的 `.css` 文件，并强制通过 `pnpm check`（`tsc --noEmit`）与 `pnpm lint`（ESLint）。

### 1.2 目录结构与职责划分
```text
Plugin-Root/
├── index.js                 # 插件入口：初始化目录、动态扫描并导出 dist/apps/*.js
├── build.js                 # 构建脚本：调用 tsc 编译并整理 dist/ 目录结构
├── package.json             # 依赖声明、ESM ("type": "module") 与 #interface 别名映射
├── tsconfig.json            # 本地开发配置（rootDir: "../../"，配合 Yunzai 根目录增量编译）
├── tsconfig.src.json        # CI / 单仓编译配置（rootDir: "./src"，关闭 incremental）
├── eslint.config.mjs        # ESLint Flat Config（覆盖 JS 与 TS 规则及 Yunzai 全局变量）
├── defSet/                  # 默认 YAML 配置模板（首次启动自动复制到 config/）
├── config/                  # 用户运行时配置（.gitignore 忽略，由 defSet/ 生成并热监听）
├── resources/               # HTML 模板（art-template）、SCSS 样式与静态资源
├── dist/                    # 编译输出目录（.gitignore 忽略，由 build.js 生成，main 分支包含）
└── src/                     # TypeScript 源码目录（仅 dev 分支维护）
    ├── @types/              # 类型定义：yunzai/ 全局类型声明与 interface.d.ts（#interface）
    ├── apps/                # 指令处理器（继承插件基类，定义 reg 正则与处理方法）
    ├── lib/                 # 核心基础设施（路径、配置管理、插件基类、通用工具、API 封装）
    ├── model/               # 业务领域模型与数据计算逻辑
    └── utils/               # 通用纯工具函数（请求封装、格式化等）
```

### 1.3 核心运行机制
1. **入口加载（`index.js`）**：
   - 引入 `source-map-support/register.js` 以便报错定位到 TS 源码行号。
   - 确保 `configPath` 与 `dataPath` 存在，随后扫描 `dist/apps/*.js`，通过 `Promise.allSettled(import(...))` 动态加载各指令模块并统一导出 `{ apps }`。
2. **基类抽象（`src/lib/plugin.ts`）**：
   - 继承 Yunzai 全局 `plugin` 类，统一封装指令前缀解析（`parseMsgPrefix`）、用户账号/UID 获取、API 实例化、以及 `render()`（封装 `e.runtime.render` 注入缩放比例 `scale`、资源路径 `_res_path`、公共布局 `defaultLayout` 等）。
3. **配置管理（`src/lib/settings.ts`）**：
   - 启动时遍历 `defSet/*.yaml`，若 `config/` 下缺失对应文件则自动复制一份作为用户配置；使用 `chokidar` 监听 `config/` 变更实现热重载，支持锅巴（Guoba）面板的 `merge()` / `setConfig()` 读写。
4. **路径管理（`src/lib/path.ts`）**：
   - 基于 `import.meta.url` 统一导出 `pluginPath`、`yunzaiPath`、`srcPath`、`distPath`、`appPath`、`configPath`、`defPath`、`dataPath`（默认指向 Yunzai 根目录 `data/{pluginName}`），避免硬编码相对路径。
5. **构建机制（`build.js`）**：
   - 本地开发执行 `pnpm build`（使用 `tsconfig.json`，`rootDir: "../../"` 以兼容跨插件类型引用），将 `dist/plugins/{pluginName}/src/*` 归位到 `dist/{apps,lib,model,utils}` 并清理多余目录。
   - CI 环境执行 `pnpm run build:src`（使用 `tsconfig.src.json`，`rootDir: "./src"`），直接输出到 `dist/`。

---

## 2. Planet-Plugin 当前状态与开发约定

### 2.1 当前进度
- 已完成基于 ZZZ-Plugin 架构的基础工程搭建（TypeScript + ESLint + `build.js` + GitHub Actions 自动构建同步）。
- 已实现一个**测试用帮助指令**（`src/apps/help.ts`），支持 `p帮助` / `phelp` / `#星布谷地help` 触发（具体功能模块待后续开发）。

### 2.2 开发命令
- `pnpm check`：TypeScript 类型检查（`tsc --noEmit`）
- `pnpm lint` / `pnpm lint:fix`：ESLint 代码规范检查与修复
- `pnpm build`：本地完整构建到 `dist/`
- `pnpm build:src`：单仓模式构建（CI 使用）
- `pnpm watch`：监听 `src/` 自动增量构建

### 2.3 开发注意事项
- 所有新代码均在 `dev` 分支的 `src/` 目录下使用 TypeScript 编写，ESM 导入路径需保留 `.js` 后缀（配合 `NodeNext` 模块解析）。
- 不要手动修改或向 `dev` 分支提交 `dist/` 与 `.css` 文件；样式请编写 `.scss` 并交由 `sass` 编译。
- 在提交代码或发起 PR 前，务必确保 `pnpm check` 和 `pnpm lint` 通过。
