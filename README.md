# NotifyHub

基于 Cloudflare Workers 的轻量级通知网关，用于接收外部项目事件并转发到 Telegram。

它适合这些场景：

- CI/CD 构建失败通知
- 部署完成/回滚告警
- 定时任务异常提醒
- 服务器巡检、监控脚本通知

项目采用单向推送模型，不接收 Telegram webhook，也不依赖数据库；配置与路由信息存储在 Workers KV 中。

---

## 功能特性

- 支持 `POST /notify` 统一通知入口
- 支持 Bearer Token 与 HMAC-SHA256 双鉴权模式
- 内置 `±5` 分钟时间窗口的重放防护
- 请求体大小限制 `10KB`
- 基于 Workers KV 的 channel 路由
- 按 `allowed_levels` 过滤通知等级
- 统一 Telegram `MarkdownV2` 格式化输出
- 结构化 JSON 日志
- 提供 `POST /channels` 管理端点
- 内置 Vitest 单元测试与集成测试

---

## 技术栈

- Cloudflare Workers
- TypeScript
- Workers KV
- Telegram Bot API
- Vitest

---

## 已实现接口

- `GET /health`
- `POST /notify`
- `POST /channels`

---

## 快速开始

## 1. 安装依赖

```bash
npm install
```

## 2. 配置 KV 绑定

在 [wrangler.toml](./wrangler.toml) 中填入你的 Workers KV namespace：

```toml
[[kv_namespaces]]
binding = "NOTIFY_KV"
id = "your_kv_namespace_id"
```

如果以后使用 `wrangler dev --remote`，建议额外补上 `preview_id`。

## 3. 配置本地环境变量

复制 [.dev.vars.example](./.dev.vars.example) 为 `.dev.vars`：

```dotenv
BOT_TOKEN="replace_with_telegram_bot_token"
MASTER_SECRET="replace_with_random_hmac_secret"
MASTER_TOKEN="replace_with_random_admin_token"
```

说明：

- `BOT_TOKEN`：由 BotFather 提供
- `MASTER_SECRET`：HMAC 验签共享密钥
- `MASTER_TOKEN`：管理接口令牌

`.dev.vars` 仅用于本地开发，不要提交到 GitHub。

## 4. 启动本地开发

```bash
npm run dev
```

默认本地地址通常为：

```text
http://127.0.0.1:8787
```

健康检查：

```bash
curl http://127.0.0.1:8787/health
```

---

## 本地验证流程

由于 `/notify` 会从 KV 中读取 channel 路由，本地第一次运行时需要先写入一个 channel 配置。

## 1. 创建本地 channel

```powershell
$headers = @{
  Authorization = "Bearer 你的MASTER_TOKEN"
  "Content-Type" = "application/json"
}

$body = @'
{
  "action": "upsert",
  "channel": "deploy-prod",
  "chat_id": "你的TelegramChatId",
  "name": "生产部署通知",
  "allowed_levels": ["error", "warning", "success"],
  "token_ids": []
}
'@

Invoke-RestMethod -Uri "http://127.0.0.1:8787/channels" -Method Post -Headers $headers -Body $body
```

## 2. 使用 HMAC 模式发送测试通知

```powershell
$secret = "你的MASTER_SECRET"
$body = '{"channel":"deploy-prod","level":"success","title":"NotifyHub Test","message":"local wrangler dev test","metadata":{"project":"notifyhub","env":"local"}}'
$ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$payload = "$ts.$body"

$hmac = New-Object System.Security.Cryptography.HMACSHA256
$hmac.Key = [System.Text.Encoding]::UTF8.GetBytes($secret)
$hashBytes = $hmac.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($payload))
$hmac.Dispose()

$signature = -join ($hashBytes | ForEach-Object { $_.ToString("x2") })

$headers = @{
  "Content-Type" = "application/json"
  "X-Timestamp" = "$ts"
  "X-Signature-256" = "sha256=$signature"
}

Invoke-RestMethod -Uri "http://127.0.0.1:8787/notify" -Method Post -Headers $headers -Body $body
```

如果成功，Telegram 会收到测试消息。

---

## 环境变量与 Secrets

当前项目要求以下 3 个 secret：

| 名称 | 必填 | 用途 |
|---|---|---|
| `BOT_TOKEN` | 是 | 调用 Telegram Bot API |
| `MASTER_SECRET` | 是 | HMAC 验签密钥 |
| `MASTER_TOKEN` | 是 | `/channels` 管理接口鉴权 |

当前 [wrangler.toml](./wrangler.toml) 已配置：

```toml
[secrets]
required = ["BOT_TOKEN", "MASTER_SECRET", "MASTER_TOKEN"]
```

本地使用 `.dev.vars`；部署到 Cloudflare 后，使用 `wrangler secret put`：

```bash
npx wrangler secret put BOT_TOKEN
npx wrangler secret put MASTER_SECRET
npx wrangler secret put MASTER_TOKEN
```

---

## Bearer 与 HMAC 选择建议

- 推荐优先使用 HMAC 模式接入 CI/CD、部署流水线和脚本任务
- Bearer Token 模式已经实现，但当前仓库尚未提供独立的 token 管理接口
- 如果要快速接入现有项目，HMAC 是最直接的方式

---

## 测试命令

```bash
npm run typecheck
npm test
```

当前测试覆盖：

- Bearer/HMAC 鉴权边界
- 时间戳重放保护
- 频率限制
- MarkdownV2 转义
- channel 管理与通知主链路

---

## 部署

## 1. 登录 Cloudflare

```bash
npx wrangler login
npx wrangler whoami
```

## 2. 配置远端 Secrets

```bash
npx wrangler secret put BOT_TOKEN
npx wrangler secret put MASTER_SECRET
npx wrangler secret put MASTER_TOKEN
```

## 3. 部署

```bash
npx wrangler deploy
```

注意：

- 远端环境的 KV 是独立的，部署后仍需调用一次远端 `POST /channels` 初始化 channel
- `wrangler.toml` 中的 KV namespace ID 可以提交到 GitHub，但真实 secrets 不可以

---

## 项目结构

```text
NotifyHub/
├── src/
│   ├── auth.ts
│   ├── formatter.ts
│   ├── index.ts
│   ├── router.ts
│   ├── telegram.ts
│   ├── types.ts
│   ├── validator.ts
│   └── worker-configuration.d.ts
├── test/
│   ├── auth.test.ts
│   ├── formatter.test.ts
│   ├── integration.test.ts
│   ├── env.d.ts
│   └── tsconfig.json
├── API_REFERENCE.md
├── TECHNICAL_SPEC.md
├── wrangler.toml
└── README.md
```

---

## 安全注意事项

- 不要把 `BOT_TOKEN`、`MASTER_SECRET`、`MASTER_TOKEN` 写进源码
- 不要提交 `.dev.vars`
- 不要把 Telegram `chat_id` 硬编码到源码中
- HMAC 请求必须使用原始请求体参与签名
- 建议为不同系统分配不同 channel 和不同接入凭据

---

