# Changelog

All notable changes to **NotifyHub** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.1.1] - 2026-12-30

### Changed
- 通知消息底部时间展示从 `UTC` 调整为 `UTC+8`（北京时间，`YYYY-MM-DD HH:mm:ss UTC+8`），覆盖 Telegram MarkdownV2 与纯文本降级格式。


## [1.1.0] - 2026-12-30

### Added
- **单管理员账号密码认证体系**：新增 D1 迁移 `migrations/0002_admin_auth.sql` 及运行时自动迁移 v2（`admin_users` 单管理员硬约束 + `admin_sessions` 服务端会话表），彻底告别前端直接输入 `MASTER_TOKEN` 登录。
- **首次安全初始化与密码找回**：首次访问 `/admin` 自动引导创建唯一管理员（需一次性验证 `MASTER_TOKEN` 防止陌生人抢注）；支持后台修改账号密码、查看并注销活跃设备会话，以及通过 `MASTER_TOKEN` 安全重设遗忘密码。
- **全新现代极简 Web Console UI**：重构 `/admin` 控制台视觉与交互，新增暗黑/明亮双主题切换、精细线性 SVG 图标、弹窗式新建与编辑（Targets / Keys / Rules / Templates）、模板实时渲染预览与账号安全中心。

### Security
- 采用 Web Crypto **PBKDF2-SHA256（100,000 次迭代 + 16 字节随机 Salt）** 慢哈希存储密码，并加入未知用户名恒定时间虚拟计算防枚举。
- 浏览器会话改用 **`HttpOnly; SameSite=Strict; Secure` Cookie**，写接口强制校验 `X-NotifyHub-CSRF: 1` 防 CSRF。
- 强化基于 SQLite Durable Object 的**双维防爆破**：单 IP 15 分钟内失败 5 次自动锁定，全网累计失败 15 次触发全局冷却，返回 `429` 与 `Retry-After` 倒计时，登录成功自动清零 IP 失败计数。


## [1.0.0] - 2026-12-30

### Added
- **D1 强一致主库与运行时自动迁移**：新增 `migrations/0001_init_v1.sql` 与 `src/schema.ts` 幂等自动迁移引擎（冷启动首次请求自动初始化表结构与默认设置），将 `targets`、`api_keys`、`routing_rules`、`templates`、`discovered_projects`、`settings`、`deliveries` 统一由 Cloudflare D1 管理。
- **SQLite Durable Object 实时状态引擎**（`NotifyStateDO`）：支持跨节点精准限流、管理员防爆破、告警去重折叠汇总（Alarm）、以及下游临时故障后台异步重试（Alarm）。
- **三层解耦与零绑定直推**：新增全局默认目标、自动项目发现、`POST /v1/notify` 极简字段默认值、`text/plain` 管道直推、以及 Key 级可选开关 `GET/POST /v1/send/:key` URL 快捷推。
- **智能路由、免打扰与消息模板**：支持按项目/通配前缀/级别/标签分流与多目标扇出、夜间免打扰时段（Quiet Hours）、安全 `{{var|default}}` 模板引擎。
- **插件化 Provider 架构**：内置 Telegram（新增 Supergroup Forum Topic `thread_id` 支持、MarkdownV2 400 自动纯文本降级、429 短重试）与通用 Webhook（SSRF 防护 + 可选 HMAC 出站签名）。
- **内置零依赖 Web Console（`GET /admin`）**：含 7 日 SVG 趋势图、引导向导、目标一键测通、API Key 全生命周期管理、路由/模板/设置管理、投递日志查询与多语言代码生成器。
- **SemVer 版本号管理机制**：新增 `scripts/version.mjs` 与 `src/version.ts`，自动同步与校验 `package.json` / `wrangler.toml` / `src/version.ts` / `CHANGELOG.md`，并在所有响应头附带 `X-NotifyHub-Version` 与 `X-API-Version`。
- **零依赖多语言客户端与接入开发文档**：新增 `clients/`（Python / Node.js / Go / Shell / PowerShell）及 `docs/INTEGRATION_GUIDE.md`、`docs/ARCHITECTURE.md`。

### Security
- 移除 `verifyAdminRequest` 中回退使用 `MASTER_SECRET` 的权限混淆漏洞，强制要求独立 `MASTER_TOKEN`。
- 加固 `X-Timestamp` 严格纯数字校验、流式 10KB Body 上限读取、等长常量时间比对以及管理端防爆破限流。
- 修复 `escapeMarkdownV2` 漏转义反斜杠 `\` 与超 4096 字符截断问题。
- 为 `/admin` 响应添加严格 CSP、`X-Frame-Options: DENY` 与 `Referrer-Policy: no-referrer`。

### Changed
- API 升级至版本化路径 `/v1/notify` 与 `/v1/admin/*`，同时保留 `/notify` 与 `/channels` 向下兼容。
- 通知级别扩展为 6 级：`debug` / `info` / `success` / `warning` / `error` / `critical`。

## [0.1.0] - 2026-05-06

### Added
- 初始版本：基于 Cloudflare Workers + KV 的单向 Telegram 通知网关，支持 Bearer Token / HMAC-SHA256 鉴权、`GET /health`、`POST /notify` 与 `POST /channels`。
