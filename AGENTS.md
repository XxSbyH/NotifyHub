# AGENTS.md

> 本文件是针对 AI Coding Agent 的工程规范与操作指导。Agent 在对本项目进行任何读写操作前，**必须完整阅读本文件**。

---

## 项目概述

本项目是一个部署于 **Cloudflare Workers** 的成熟轻量级通用通知网关（v1.0）。核心职责：接收外部项目（Python、Go、Node.js、Shell、PowerShell、CI/CD）的事件通知，经安全验证、模板渲染、智能路由与防抖去重后，通过插件化 Provider（Telegram / 通用 Webhook 等）下发消息，并记录审计元数据。

**技术栈**：Cloudflare Workers · TypeScript (`strict: true`) · Cloudflare D1 · SQLite-backed Durable Objects · Web Platform API

**权威架构文档**：参见 `docs/ARCHITECTURE.md`（外部接入指南参见 `docs/INTEGRATION_GUIDE.md`，API 契约参见 `docs/API_REFERENCE.md`，历史 v0.1 规范 `TECHNICAL_SPEC.md` 保持只读归档）

---

## 目录结构约定

```text
NotifyHub/
├── migrations/
│   └── 0001_init_v1.sql        # D1 数据库迁移脚本（按序号递增）
├── scripts/
│   └── version.mjs             # SemVer 版本同步与一致性检查脚本
├── src/
│   ├── index.ts                # Worker 入口、路由分发、版本/安全响应头、全局兜底
│   ├── version.ts              # 编译期版本常量（由 scripts/version.mjs 同步）
│   ├── auth.ts                 # 鉴权（Bearer Key / HMAC / 可选 URL Key / Admin 防爆破）、流式体长校验
│   ├── store.ts                # D1 强一致持久化层（Targets / Keys / Rules / Templates / Settings / Deliveries）
│   ├── schema.ts               # D1 运行时幂等自动迁移引擎（冷启动首次请求自动初始化/升级）
│   ├── state-do.ts             # SQLite Durable Object（精准限流 / 告警去重折叠 / 失败异步重试）
│   ├── routing.ts              # 智能路由、多目标扇出、免打扰时段计算
│   ├── templates.ts            # 安全纯正则 {{var|default}} 模板渲染
│   ├── formatter.ts            # Telegram MarkdownV2 转义、4096 截断、纯文本降级格式化
│   ├── validator.ts            # 全接口请求体与查询参数校验
│   ├── admin-ui.ts             # 内置零依赖单页 Web Console (GET /admin)
│   ├── providers/
│   │   ├── types.ts            # NotificationProvider 插件接口定义
│   │   ├── telegram.ts         # Telegram Provider（含 Topic / 429 重试 / 400 纯文本降级）
│   │   ├── webhook.ts          # 通用 Webhook Provider（SSRF 防护 + 可选 HMAC 出站签名）
│   │   └── registry.ts         # Provider 注册表
│   ├── types.ts                # 纯 TypeScript 类型定义
│   └── worker-configuration.d.ts
├── clients/                    # 零依赖多语言客户端（Python / Node / Go / Shell / PowerShell）
├── docs/                       # 正式入库的接入文档、API 契约与架构文档
├── test/                       # Vitest 单元测试与 Miniflare 集成测试
├── CHANGELOG.md
├── wrangler.toml
└── AGENTS.md
```

---

## 关键约束（Hard Rules）

以下规则 Agent **不得违反**：

### 安全相关

1. **严禁硬编码任何密钥或 Chat ID**。`BOT_TOKEN`、`MASTER_SECRET`、`MASTER_TOKEN` 只能通过 CF Workers Secrets 或本地 `.dev.vars` 注入；目标 `chat_id` 与 Webhook Secret 只能存于 D1，绝不出现在源码、测试或日志中。
2. **签名与密钥比较必须使用常量时间算法**（`crypto.subtle.timingSafeEqual()`），禁止使用 `===` / `==` 直接比较。
3. **时间戳重放防护不可删除**。HMAC 模式下 `X-Timestamp` 的纯数字格式与 ±5 分钟窗口校验必须保留。
4. **管理员鉴权严格隔离**。`verifyAdminRequest` 只允许校验 `MASTER_TOKEN`，严禁回退使用 `MASTER_SECRET`，并保留防爆破限流。
5. **请求体大小限制不可移除**。默认上限 `10KB`（流式检查），可按需调整但不得移除。
6. **URL 快捷推送默认关闭**。`/v1/send/:key` 仅允许显式启用 `allow_url_push` 的 Key 使用。
7. **Webhook SSRF 防护不可移除**。出站 Webhook 必须阻断回环地址与内网/元数据 IP。

### 架构与隐私相关

8. **保持单向推送模型**。不接收 Telegram incoming update（不设 webhook 接收端，不常驻 polling）。
9. **运行期零外部 npm 依赖**。Worker 仅使用 Web Platform API 与 Cloudflare 原生绑定（D1 / SQLite DO），保持包体远小于 1MB；`devDependencies` 不受此限。
10. **审计日志与控制台日志绝不落盘消息正文与敏感凭据**。控制台日志与 D1 `deliveries` 表严禁记录 `message` 正文、Token 明文、签名与 `chat_id`。（DO 异步重试队列仅在短暂重试窗口内暂存待发内容，成功或耗尽后必须立即删除。）
11. **历史规范只读**。不得修改 `TECHNICAL_SPEC.md`（保留作为 v0.1 历史文档）；v1.0 规范统一维护在 `docs/ARCHITECTURE.md` 与 `docs/INTEGRATION_GUIDE.md`。

---

## 模块职责边界

| 模块 | 职责 | 禁止放入的内容 |
|---|---|---|
| `index.ts` | 路由分发、响应头组装、错误兜底、调度 `ctx.waitUntil` | 复杂路由匹配算法、Provider 协议细节 |
| `auth.ts` | Bearer / HMAC / URL Key / Admin 鉴权、流式体长校验 | 路由查询、消息格式化 |
| `store.ts` | D1 参数化 SQL 读写与统计 | HTTP 路由、鉴权决策 |
| `state-do.ts` | SQLite DO 限流、去重折叠、异步重试 Alarm | 外部 HTTP 路由逻辑 |
| `routing.ts` | 规则匹配、权限判断、免打扰计算 | 数据库 DDL、Provider IO |
| `formatter.ts` | MarkdownV2 转义与截断、纯文本格式化 | 任何 IO 操作 |
| `templates.ts` | 模板变量插值 | `eval` / 动态代码执行、IO |
| `providers/*` | 下游通道协议适配、配置校验 | 鉴权、路由逻辑 |
| `validator.ts` | 请求体与查询参数校验 | 业务逻辑、IO |
| `admin-ui.ts` | 零依赖 Web Console HTML/CSS/JS | 任何内嵌密钥或实时敏感数据 |
| `types.ts` | 纯类型定义 | 运行时代码 |

---

## 编码、版本与测试规范

- TypeScript 启用 `strict: true`，禁止使用 `any`（用 `unknown` + 类型收窄），所有导出函数须有明确返回类型注解。
- 所有外部调用（D1、DO、Telegram/Webhook `fetch`）必须 `try/catch` 兜底。
- **版本号变更**：需更新版本号时必须通过 `npm run version:patch|minor|major` 同步 `package.json`、`wrangler.toml`、`src/version.ts` 与 `CHANGELOG.md`，并确保 `npm run verify` 全绿。
- **D1 变更**：必须新增有序迁移脚本 `migrations/000N_*.sql`，不得破坏已有迁移文件。
- **测试**：使用 Vitest + `@cloudflare/vitest-pool-workers`（真实 Miniflare D1 + SQLite DO），Mock 下游 `fetch`，绝不向真实 Telegram Bot 发测试消息。

---

## 部署操作规范

- **本地开发**：`npm run db:migrate:local` / `npm run dev` —— Agent 可指导用户运行，不自动长时间驻留执行。
- **线上操作**：`wrangler deploy`、`wrangler secret put`、`wrangler d1 create`、`npm run db:migrate:remote` —— Agent **不得自动执行**，仅输出命令清单由用户确认后手动运行。

---

## 与用户沟通的指引

- **首选语言**：始终使用**中文**进行回复和技术沟通，并称呼我为 **xxsby**。
- **文件编码**：**强制要求！** 所有生成的代码文件、配置文件与文档必须以 **UTF-8 (无 BOM)** 格式保存。
- 当请求与上述安全硬规则冲突时，先清晰说明冲突条款与风险，给出合规替代方案，得到明确确认后再执行。
