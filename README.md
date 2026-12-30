# NotifyHub

> 基于 **Cloudflare Workers + D1 + SQLite Durable Objects** 的成熟轻量级通用通知网关，运行时零第三方依赖、全链路兼容 Cloudflare **Free Plan**，让多个外部项目 1 分钟零摩擦接入通知推送。

---

## 核心特性

- **零绑定直推**：管理台配好默认目标后，新项目无需提前注册 channel，带上 Key 和 `project` 即可直接推送；支持极简 JSON、`text/plain` 管道直推、消息模板与可选 URL 快捷推。
- **插件化多渠道（Provider）**：一期内置 **Telegram（含 Supergroup Forum Topic 话题支持）** 与 **通用 Webhook（SSRF 防护 + 可选 HMAC 签名）**，架构原生可扩展飞书 / 钉钉 / 企业微信 / Bark 等渠道。
- **智能路由与防打扰**：支持按项目（含前缀通配）、级别、标签路由与多目标扇出，支持夜间免打扰时段（Quiet Hours）及 `debug/info` 自动静音。
- **生产级可靠性**：
  - 修复 Telegram MarkdownV2 反斜杠转义与 4096 字符安全截断；
  - MarkdownV2 解析报错自动降级纯文本重发，不丢告警；
  - 基于 **SQLite Durable Objects** 实现跨节点精准限流、告警去重折叠汇总（Alarm）与失败异步重试（Alarm）。
- **内置零依赖 Web Console（`/admin`）**：一站式管理目标、一键测通、API Key 签发/吊销、路由规则、模板、D1 投递审计日志、7 日趋势图与交互式多语言代码生成器。
- **规范的版本号管理**：`package.json` 单一源同步 `wrangler.toml` / `src/version.ts` / `CHANGELOG.md`，所有响应自动携带 `X-NotifyHub-Version` 与 `X-API-Version`。
- **开箱即用多语言客户端**：仓库内置零依赖单文件客户端（Python / Node.js / Go / Shell / PowerShell）。

---

## 快速导航

- **外部项目接入开发手册**：[docs/INTEGRATION_GUIDE.md](./docs/INTEGRATION_GUIDE.md)
- **v1.0 系统架构与部署指南**：[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- **完整 API 接口参考**：[docs/API_REFERENCE.md](./docs/API_REFERENCE.md)
- **版本更新日志**：[CHANGELOG.md](./CHANGELOG.md)
- **多语言零依赖客户端**：
  - Python: [clients/python/notifyhub.py](./clients/python/notifyhub.py)
  - Node.js / TS: [clients/node/notifyhub.ts](./clients/node/notifyhub.ts)
  - Go: [clients/go/notifyhub.go](./clients/go/notifyhub.go)
  - Shell: [clients/shell/notify.sh](./clients/shell/notify.sh)
  - PowerShell: [clients/powershell/Notify-Hub.ps1](./clients/powershell/Notify-Hub.ps1)

---

## 本地快速启动

```bash
# 1. 安装开发依赖
npm install

# 2. 配置本地 Secrets（勿提交 .dev.vars）
cp .dev.vars.example .dev.vars

# 3. 初始化本地 D1 数据库迁移
npm run db:migrate:local

# 4. 启动本地服务（浏览器打开 http://127.0.0.1:8787/admin）
npm run dev
```

---

## 常用研发命令

```bash
npm run verify           # 一键执行：版本号一致性检查 + TypeScript 类型检查 + 全量 Vitest 测试
npm run typecheck        # TypeScript 严格类型检查
npm test                 # 运行单元测试与集成测试（Miniflare D1 + SQLite DO）
npm run version:check    # 检查 package.json / wrangler.toml / src/version.ts 版本一致性
npm run version:patch    # 升级修订号并同步 CHANGELOG.md（另有 version:minor / version:major）
```

---

## Cloudflare 自动部署（推荐）

本项目内置 **D1 运行时自动迁移引擎**（[src/schema.ts](./src/schema.ts)）：冷启动首次收到请求时自动检查并初始化表结构，后续请求零开销，**无需手动执行远端迁移命令**。

1. 在 Cloudflare 控制台创建 D1 数据库 `notify-hub-db`，并将 `database_id` 写入 `wrangler.toml`；
2. 在 Cloudflare Workers 的「设置 → 构建」中关联 GitHub 仓库（分支 `main`）：
   - **构建命令**：`npm run version:check && npm run typecheck`（可选，也可留空）
   - **部署命令**：`npx wrangler deploy`
3. 在 Workers「设置 → 变量和机密」中配置 `BOT_TOKEN`、`MASTER_SECRET`、`MASTER_TOKEN`；
4. 推送代码到 `main` 自动部署完成，直接访问 `https://<你的域名>/admin` 登录使用。

如需通过命令行手动部署：

```bash
npx wrangler login
npx wrangler d1 create notify-hub-db      # 将返回的 database_id 填入 wrangler.toml
npx wrangler secret put BOT_TOKEN
npx wrangler secret put MASTER_SECRET
npx wrangler secret put MASTER_TOKEN
npm run verify
npx wrangler deploy
```

部署完成后打开 `https://<your-worker>.workers.dev/admin`：首次访问时使用 `MASTER_TOKEN` 完成一次性安全校验并创建唯一的管理员账号与密码，之后日常仅需使用**账号 + 密码**登录（内置 HttpOnly 安全会话与 DO 防爆破保护）。

---

## 安全提醒

- 严禁在源码、测试或 Git 记录中写入真实 `BOT_TOKEN`、`MASTER_SECRET`、`MASTER_TOKEN` 或 Telegram `chat_id`。
- 审计表 `deliveries` 仅记录元数据（绝不落盘用户消息正文、Token 明文与签名）。
- 详细工程约束见 [AGENTS.md](./AGENTS.md)。
