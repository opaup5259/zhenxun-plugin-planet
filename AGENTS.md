# zhenxun-plugin-planet

- **项目**：星布谷地 Planet-Plugin → zhenxun_bot 外层适配；Fork 自 [Petitopia/Planet-Plugin](https://github.com/Petitopia/Planet-Plugin)，原插件 `dist/`、`resources/` 保持原样；**不保证持续维护**。
- **先读**：`README.md`（原理、部署、环境变量、已知限制）；本地验证在 `tests/`。
- **线上**：`150.158.32.155` 的 `/opt/zhenxun_bot-2027/zhenxun/plugins/zhenxun_plugin_planet/`，systemd 服务 `zhenxun`（OneBot v11），当前版本 0.2.2；服务器没有全局 Node，会复用 zhenxun venv 里 Playwright 自带的 Node。
- **仓库**：`origin` = `https://github.com/opaup5259/zhenxun-plugin-planet`（分支 `main`）。
- **更新线上**：先备份 `vendor/yunzai/plugins/Planet-Plugin/config/` 和 `vendor/yunzai/data/Planet-Plugin/`，同步文件后 `systemctl restart zhenxun`。
- **排查**：`PLANET_BRIDGE_DEBUG=1` 可看渲染步骤和「图片 N 张，未加载 M 张」；2026-12-17 修复过 `file://file://...` 本地图标 URL 重复前缀问题（0.2.2）。
