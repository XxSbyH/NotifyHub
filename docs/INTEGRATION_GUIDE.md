# NotifyHub 外部项目接入开发文档（v1.0）

> 面向所有需要接入 NotifyHub 发送通知的外部业务项目（Python / Node.js / Go / Shell / PowerShell / CI/CD / 监控脚本）。
> **核心理念：新项目无需提前在 NotifyHub 注册绑定，配好 1 个环境变量（URL + Key 或单行 DSN）即可立即推送。**

---

## 一、5 分钟极速接入（零绑定直推）

只要运维侧已在 NotifyHub 管理台（`/admin`）配置好 **1 个默认目标（Default Target）** 并签发了 **API Key（`nh_...`）**，你的新项目**不需要先调用任何绑定接口**：

### 1. 最简 JSON 推送（只需 `message`）

```bash
curl -X POST "https://<your-notifyhub>/v1/notify" \
  -H "Authorization: Bearer nh_your_api_key" \
  -H "Content-Type: application/json" \
  -d '{"project":"my-app","message":"定时任务执行完成"}'
```

省略字段会自动使用安全默认值：
- `target`：未传时按 **路由规则 → Key 默认目标 → 全局默认目标** 自动路由；
- `level`：默认 `info`；
- `title`：默认 `<project> 通知` 或 `NotifyHub 通知`；
- `project`：NotifyHub 会自动发现并收录到管理台，后续随时可在后台为该项目配置专属分流或静音策略。

### 2. 纯文本管道直推（`text/plain`，Linux / Cron 利器）

无需手拼 JSON 转义，直接通过管道把标准输出推过来：

```bash
echo "数据库备份完成，文件大小 1.2GB" | curl -X POST \
  "https://<your-notifyhub>/v1/notify?project=db-backup&level=success&title=%E5%A4%87%E4%BB%BD%E5%AE%8C%E6%88%90" \
  -H "Authorization: Bearer nh_your_api_key" \
  -H "Content-Type: text/plain" \
  --data-binary @-
```

### 3. 单行 DSN 配置（推荐，仿 Sentry 体验）

配合 `clients/` 目录下的零依赖客户端，业务项目只需配置 **1 个环境变量**：

```dotenv
NOTIFYHUB_DSN="https://nh_your_api_key@<your-notifyhub>/v1/notify?project=billing-api"
```

---

## 二、鉴权方式选型

| 方式 | 适用场景 | 安全级别 | 调用方式 |
|---|---|---|---|
| **Bearer API Key**（推荐） | 绝大多数业务服务、脚本、定时任务 | 高（可按项目限权、限流、IP 白名单、随时吊销） | `Authorization: Bearer nh_xxx` |
| **HMAC-SHA256 签名** | CI/CD 流水线、防重放要求高的场景 | 极高（±5 分钟时间窗 + 原始 Body 防篡改） | `X-Timestamp` + `X-Signature-256` |
| **URL 快捷推**（按 Key 可选开启） | 不支持自定义 Header 的第三方监控/快捷指令 | 中（默认关闭，仅建议低敏场景） | `GET/POST /v1/send/nh_xxx?message=...` |

> **安全提醒**：URL 快捷推送默认关闭，需在管理台为特定 Key 显式勾选「允许 URL 快捷推送」后生效，避免凭据出现在通用代理日志中。

---

## 三、完整推送协议（`POST /v1/notify`）

> 兼容旧路径 `POST /notify`，新接入统一推荐使用 `POST /v1/notify`。

### 请求头

- `Content-Type`: `application/json` 或 `text/plain`
- 请求体上限：`10 KB`（超限返回 `413 payload_too_large`）
- 鉴权头：
  - Bearer 模式：`Authorization: Bearer <API_KEY>`
  - HMAC 模式：
    - `X-Timestamp`: 当前 Unix 秒级时间戳（允许 ±300 秒）
    - `X-Signature-256`: `sha256=` + `HMAC_SHA256(MASTER_SECRET, "<timestamp>.<raw_body>")` 的小写十六进制

### JSON 请求体字段

| 字段 | 类型 | 必填 | 默认值 | 说明 |
|---|---|---|---|---|
| `message` | `string` | 模板模式外必填 | - | 通知正文（1~8000 字符；兼容 `text` / `content` 别名；Telegram 侧超 4096 字符自动安全截断） |
| `title` | `string` | 否 | `<project> 通知` | 标题（1~100 字符） |
| `project` | `string` | 否 | Key 的 `default_project` | 项目标识（字母/数字/`_`/`-`/`/`/`.`，最长 64 字符），用于路由匹配与自动发现 |
| `target` | `string` | 否 | 自动路由 | 显式指定目标 Slug（兼容旧字段名 `channel`） |
| `level` | `string` | 否 | `info` | `debug` / `info` / `success` / `warning` / `error` / `critical` |
| `tags` | `string[]` | 否 | `[]` | 标签数组（最多 16 个），用于智能路由规则匹配 |
| `metadata` | `object` | 否 | `{}` | 附加键值对（最多 32 项，值支持 `string` / `number` / `boolean`） |
| `silent` | `boolean` | 否 | 跟随目标与免打扰 | 显式指定静音（`true`）或响铃（`false`） |
| `dedup_key` | `string` | 否 | - | 告警防抖去重键（1~128 字符）；窗口内重复触发会被自动抑制并在窗口结束时汇总 |
| `dedup_ttl` | `number` | 否 | 目标默认值或 `60` | 去重窗口秒数（10~86400） |
| `link` | `object` | 否 | - | 跳转链接 `{ "text": "查看日志", "url": "https://..." }`（仅允许 `http`/`https`） |
| `template` | `string` | 否 | - | 使用管理台预存的模板 Slug |
| `vars` | `object` | 否 | `{}` | 渲染模板 `{{var}}` / `{{var\|默认值}}` 的变量字典 |

### 响应格式与版本头

所有响应均携带版本追踪头：
- `X-Request-Id`: 请求唯一 ID
- `X-NotifyHub-Version`: 服务端语义化版本号（如 `1.0.0`）
- `X-API-Version`: API 契约版本（`v1`）

```json
// 1. 发送成功（HTTP 200）
{
  "ok": true,
  "message_id": 12345,
  "target": "default",
  "provider": "telegram",
  "fallback_plain": false,
  "deliveries": [
    { "target": "default", "provider": "telegram", "outcome": "sent", "message_id": 12345, "fallback_plain": false }
  ]
}

// 2. 命中等级过滤（HTTP 200）
{ "ok": true, "filtered": true, "target": "default", "deliveries": [...] }

// 3. 命中防抖去重（HTTP 200）
{ "ok": true, "deduplicated": true, "target": "default", "deliveries": [...] }

// 4. 下游临时异常，已入 Durable Object 异步重试队列（HTTP 202）
{ "ok": true, "queued_for_retry": true, "target": "default", "deliveries": [...] }

// 5. 错误响应（HTTP 4xx / 5xx）
{ "ok": false, "error": "rate_limit_exceeded", "code": 429 }
```

---

## 四、使用模板推送（统一多项目文案）

先在管理台「消息模板」创建 slug 为 `deploy_result` 的模板：
- 标题模板：`{{project}} 部署 {{status|成功}}`
- 正文模板：`分支: {{branch|main}}\n提交: {{commit|unknown}}\n耗时: {{cost|0s}}`

业务项目调用时只需传变量：

```json
{
  "project": "api-gateway",
  "template": "deploy_result",
  "level": "success",
  "vars": {
    "status": "成功",
    "branch": "main",
    "commit": "a3f9c12",
    "cost": "18s"
  }
}
```

---

## 五、各语言零依赖接入示例

仓库 `clients/` 目录已内置零第三方依赖的单文件客户端，可直接复制到任意业务项目使用：

### 5.1 Python（[clients/python/notifyhub.py](../clients/python/notifyhub.py)）

```python
from notifyhub import NotifyHubClient

# 方式一：单行 DSN（或 NotifyHubClient.from_env()）
notifier = NotifyHubClient.from_dsn(
    "https://nh_your_key@your-worker.workers.dev/v1/notify?project=data-sync"
)

notifier.success("今日同步完成，写入 3200 条记录", title="数据同步")

# 方式二：函数异常自动告警装饰器（内置防抖去重，且发通知失败不掩盖原异常）
@notifier.notify_on_error(title="爬虫任务异常")
def run_spider():
    raise RuntimeError("upstream timeout")
```

### 5.2 Node.js / TypeScript（[clients/node/notifyhub.ts](../clients/node/notifyhub.ts)）

```ts
import { NotifyHubClient } from "./notifyhub";

const notifier = NotifyHubClient.fromDsn(process.env.NOTIFYHUB_DSN!);

await notifier.error("订单回调验签连续失败", {
  title: "支付回调告警",
  tags: ["prod", "payment"],
  dedup_key: "payment-callback-sig-fail",
  dedup_ttl: 300,
  link: { text: "查看监控面板", url: "https://monitor.example.com/payment" },
});
```

### 5.3 Go（[clients/go/notifyhub.go](../clients/go/notifyhub.go)）

```go
client, err := notifyhub.FromDSN(os.Getenv("NOTIFYHUB_DSN"))
if err == nil {
    defer client.RecoverAndNotify(context.Background(), "order-worker")
    _, _ = client.Notify(context.Background(), notifyhub.Message{
        Level:   "success",
        Title:   "服务启动",
        Message: "order-worker v2.3.1 已就绪",
    })
}
```

### 5.4 Linux Shell / Cron（[clients/shell/notify.sh](../clients/shell/notify.sh)）

```bash
export NOTIFYHUB_URL="https://your-worker.workers.dev"
export NOTIFYHUB_TOKEN="nh_your_key"

./notify.sh -p cron-backup -l success -t "夜间备份完成" "备份大小 820MB，耗时 9s"
# 或管道输入
df -h / | ./notify.sh -p server-01 -l info -t "磁盘巡检"
```

### 5.5 Windows PowerShell（[clients/powershell/Notify-Hub.ps1](../clients/powershell/Notify-Hub.ps1)）

```powershell
. .\Notify-Hub.ps1
$env:NOTIFYHUB_URL = "https://your-worker.workers.dev"
$env:NOTIFYHUB_TOKEN = "nh_your_key"

Send-NotifyHub -Project "win-sync" -Level "warning" -Title "同步延迟" -Message "延迟超过 60 秒" -DedupKey "win-sync-lag"
```

---

## 六、错误码速查与处理建议

| HTTP | `error` | 原因 | 业务侧处理建议 |
|---|---|---|---|
| `400` | `invalid_content_type` / `invalid_json` / `invalid_*` | 请求格式或字段非法 | 检查字段长度、级别枚举与 JSON 结构 |
| `400` | `no_default_target` | 未指定 `target` 且后台尚未配置默认目标 | 在 `/admin` 配置一个默认目标 |
| `401` | `missing_authorization` / `invalid_token` / `invalid_signature` | 鉴权失败 | 核对 Key 或 HMAC Secret 与原始 Body |
| `403` | `token_disabled` / `url_push_disabled` / `ip_not_allowed` / `forbidden_target` / `target_not_found` | 权限或配置限制 | 在管理台检查 Key 权限与 Target 状态 |
| `404` | `template_not_found` | 指定的 `template` 不存在 | 在管理台确认模板 Slug |
| `408` | `timestamp_out_of_window` | HMAC 时间戳偏差超过 ±5 分钟 | 检查业务服务器 NTP 时钟同步 |
| `413` | `payload_too_large` | 请求体超过 `10KB` | 精简日志摘要后再推送 |
| `429` | `rate_limit_exceeded` | 超过限流阈值 | 使用 `dedup_key` 聚合或增加业务侧退避 |
| `502` | `telegram_request_failed` / `webhook_http_*` | 下游通道永久性错误 | 检查 Telegram Bot 权限 / Chat ID 或 Webhook 目标 |

---

## 七、工程最佳实践

1. **通知绝不阻断主业务**：务必为请求设置 `3~5 秒` 超时，并捕获网络异常（`clients/` 中的封装均已默认做到）。
2. **合理使用级别与静音**：
   - `debug` / `info`：例行状态，建议保持默认静音；
   - `success`：关键发布或大任务完成；
   - `warning`：需关注但不必半夜吵醒；
   - `error` / `critical`：可穿透夜间免打扰（Quiet Hours）并路由到紧急群。
3. **循环/定时任务务必带 `dedup_key`**：避免故障持续时每分钟轰炸群；NotifyHub 会在去重窗口结束后自动发一条折叠汇总。
4. **一个项目建议一个 `project` 名**：即使共用同一个通用 Key，也请始终传入清晰的 `project`，方便后台自动发现、审计筛选和后续单独改路由。

---

## 八、给其他项目的 AI 助手直接使用的接入 Prompt

当你在新项目里开发时，直接把下面这段复制给 AI 编程助手即可 30 秒完成接入：

```text
请为本项目添加一个零第三方依赖的 NotifyHub 通知模块：
1. 从环境变量 NOTIFYHUB_DSN（格式 https://<token>@<host>/v1/notify?project=<name>）或 NOTIFYHUB_URL + NOTIFYHUB_TOKEN 读取配置；若未配置则静默跳过，不报错。
2. 推送接口：POST <endpoint>，请求头 Authorization: Bearer <token> 和 Content-Type: application/json。
3. 请求体支持：project、level (debug|info|success|warning|error|critical)、title、message、tags、metadata、dedup_key、dedup_ttl、silent、link。
4. 超时 5 秒，任何网络或 HTTP 异常仅记录 warning 日志，绝不能影响或中断主业务流程。
```
