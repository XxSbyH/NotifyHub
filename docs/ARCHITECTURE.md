# NotifyHub v1.0 系统架构与运维指南

> 本文档是 NotifyHub v1.0 的权威架构设计与自托管运维文档（历史 v0.1 规范见根目录 [TECHNICAL_SPEC.md](../TECHNICAL_SPEC.md)）。

---

## 一、系统架构

NotifyHub v1.0 运行于 **Cloudflare Workers**，采用 **D1 强一致主库 + SQLite-backed Durable Objects 实时状态引擎**，全栈零运行时第三方 npm 依赖，且所有组件均支持 Cloudflare Workers **Free Plan**。

```text
External Projects (Python / Go / Node / Shell / CI / Third-Party)
   │  POST /v1/notify (JSON / text/plain)
   │  GET|POST /v1/send/:key (opt-in URL push)
   ▼
┌──────────────────────────────────────────────────────────┐
│                  Cloudflare Worker                       │
│                                                          │
│  src/index.ts      路由分发 · 版本头 · 安全头 · 异步审计 │
│  src/auth.ts       Bearer Key · HMAC · URL Key · 防爆破  │
│  src/validator.ts  全量输入 Schema 校验 · 流式 10KB 限制 │
│  src/templates.ts  安全 {{var|default}} 模板引擎         │
│  src/routing.ts    规则匹配 · 多目标扇出 · 免打扰计算    │
│  src/formatter.ts  MarkdownV2 转义 · 4096 截断 · 纯文本  │
│  src/providers/*   插件化渠道（Telegram / Webhook）      │
│  src/admin-ui.ts   内置零依赖单页 Web Console (/admin)   │
└───────────┬──────────────────────────┬───────────────────┘
            │                          │
            ▼                          ▼
┌────────────────────────┐  ┌──────────────────────────────┐
│   Cloudflare D1 (DB)   │  │ SQLite Durable Object        │
│   强一致配置 + 审计库  │  │ (NotifyStateDO)              │
│                        │  │                              │
│ • targets              │  │ • 精准窗口限流 (按主体分片)  │
│ • api_keys             │  │ • 管理员登录防爆破           │
│ • routing_rules        │  │ • 告警去重与 Alarm 折叠汇总  │
│ • templates            │  │ • 失败消息 Alarm 异步重试    │
│ • discovered_projects  │  │   (完成即删，不落长期日志)   │
│ • settings             │  └──────────────────────────────┘
│ • deliveries (仅元数据)│
└────────────────────────┘
```

---

## 二、核心概念模型

1. **Targets（通知目标）**：物理投递终点，由插件化 `NotificationProvider` 驱动。支持设置全局默认 Target（`is_default = 1`）。
2. **API Keys（接入凭据）**：只存 SHA-256 哈希，签发时明文仅返回一次。支持 `allowed_targets: ["*"]` 通配权限、`default_project`、`default_target`、`ip_allowlist`、独立限流覆盖及显式开关 `allow_url_push`。
3. **Routing Rules（智能路由）**：按 `priority ASC` 评估，支持项目前缀通配（如 `prod-*`）、多级别、多标签匹配、多目标扇出（Fan-out）与强制静音覆盖。
4. **Templates（消息模板）**：安全纯正则 `{{var}}` / `{{var|default}}` 替换（零代码执行风险）。
5. **Discovered Projects（自动发现项目）**：零注册直推的业务项目会自动记录名称、首次/最近活跃时间与累计推送量，便于管理台一键查看和精细治理。
6. **Deliveries（投递审计元数据）**：记录每次发送的 `request_id`、`project`、`target_slug`、`provider`、`level`、`outcome`、`retry_count`、`duration_ms`、`external_message_id` / `error_code`——**绝不落盘消息正文、密钥、签名与 `chat_id`**。

---

## 三、如何扩展新通知渠道（Provider 插件机制）

所有渠道均实现 [src/providers/types.ts](../src/providers/types.ts) 中的 `NotificationProvider` 接口：

```ts
export interface NotificationProvider {
  readonly type: ProviderType;
  validateConfig(config: unknown): Result<TargetConfig>;
  send(input: ProviderSendInput): Promise<ProviderSendResult>;
}
```

扩展新渠道（如飞书 / 钉钉 / 企业微信 / Bark / Discord）只需 4 步：
1. 在 `src/types.ts` 扩展 `ProviderType` 与对应 `*TargetConfig` 类型；
2. 在 `src/providers/` 下新增 `<provider>.ts` 实现 `validateConfig` 与 `send`（注意对自定义 URL 做好 SSRF 防护）；
3. 在 `src/providers/registry.ts` 注册该 Provider；
4. 在 `src/admin-ui.ts` 目标表单增加配置项，并补充单元测试。

---

## 四、版本号管理机制

项目采用 **SemVer 单一真相源（`package.json`）** + 自动化同步校验（[scripts/version.mjs](../scripts/version.mjs)）：

| 命令 | 作用 |
|---|---|
| `npm run version:check` | 校验 `package.json`、`wrangler.toml`、`src/version.ts` 三处版本号严格一致 |
| `npm run version:patch` | 递增修订号（如 `1.0.0 -> 1.0.1`），自动同步三处文件并在 `CHANGELOG.md` 生成新版本区块 |
| `npm run version:minor` | 递增次版本号（新功能、向下兼容） |
| `npm run version:major` | 递增主版本号（破坏性变更） |
| `npm run verify` | 依次执行 `version:check` → `typecheck` → 全量 `vitest run` |

运行时版本契约：
- 所有 HTTP 响应携带 `X-NotifyHub-Version` 与 `X-API-Version`；
- `GET /health` 返回 `{ status, version, api_version, schema_version }`；
- 数据库结构变更严格通过 `migrations/000N_*.sql` 递增管理。

---

## 五、自托管与 Cloudflare 部署清单

### 1. 本地开发

```bash
npm install
cp .dev.vars.example .dev.vars     # 填入本地测试 BOT_TOKEN / MASTER_SECRET / MASTER_TOKEN
npm run db:migrate:local           # 初始化本地 D1 表结构
npm run dev                        # 启动本地 Worker（访问 http://127.0.0.1:8787/admin）
```

### 2. 首次部署到 Cloudflare（支持 Git 自动部署，无需手动跑迁移）

本项目内置 **D1 运行时幂等自动迁移引擎**（[src/schema.ts](../src/schema.ts)）：冷启动首次收到业务/管理请求时自动初始化全部表与默认配置，后续请求零开销，因此 Cloudflare Builds 直接使用 `npx wrangler deploy` 即可开箱即用。

**方式 A：Cloudflare Workers Builds 自动部署（推荐）**
1. 在 Cloudflare 控制台创建 D1 数据库 `notify-hub-db`，并将 `database_id` 填入 `wrangler.toml`；
2. 在 Worker「设置 → 构建」连接 GitHub 仓库（分支 `main`）：
   - 构建命令：`npm run version:check && npm run typecheck`（可选）
   - 部署命令：`npx wrangler deploy`
3. 在 Worker「设置 → 变量和机密」配置 `BOT_TOKEN`、`MASTER_SECRET`、`MASTER_TOKEN`；
4. 推送代码到 `main` 即自动上线。

**方式 B：本地命令行手动部署**
```bash
# 1) 登录 Cloudflare
npx wrangler login

# 2) 创建 D1 数据库（将输出的 database_id 填入 wrangler.toml）
npx wrangler d1 create notify-hub-db

# 3) 配置远端 Secrets
npx wrangler secret put BOT_TOKEN
npx wrangler secret put MASTER_SECRET
npx wrangler secret put MASTER_TOKEN

# 4) 本地最终验证后部署（D1 表结构与 SQLite Durable Object 均自动就绪）
npm run verify
npx wrangler deploy
```

### 3. 首次初始化配置（1 分钟完成）

部署成功后，直接浏览器打开 `https://<your-worker>.workers.dev/admin`：
1. 输入 `MASTER_TOKEN` 登录；
2. 在「通知目标」创建一个默认目标（例如 Telegram 填入 `chat_id`，勾选「设为全局默认目标」），点「一键测通」验证；
3. 在「接入密钥」签发第一个 API Key，复制一次性明文或单行 DSN；
4. 在「快速接入代码」复制对应语言代码到你的业务项目即可开始推送。
