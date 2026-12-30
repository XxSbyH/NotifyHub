# NotifyHub API 参考手册（v1）

> 本文档描述 NotifyHub v1.0 的完整 HTTP 接口规范（含公开推送接口、管理后台 API 与旧版兼容端点）。
> 如需快速上手外部项目接入示例，请阅读 [docs/INTEGRATION_GUIDE.md](./docs/INTEGRATION_GUIDE.md)。

---

## 1. 通用约定

- **请求体上限**：`10 KB`（流式检查，超限返回 `413 payload_too_large`）
- **通用响应头**：
  - `X-Request-Id`: 请求唯一 UUID
  - `X-NotifyHub-Version`: 服务端语义化版本号（如 `1.0.0`）
  - `X-API-Version`: API 契约版本（`v1`）
  - `Cache-Control: no-store`
- **错误响应格式**：`{ "ok": false, "error": "<error_code>", "code": <http_status> }`

---

## 2. 公开与通知端点

### 2.1 `GET /health` & `GET /v1/health`

免鉴权健康检查。

```json
{
  "status": "ok",
  "version": "1.0.0",
  "api_version": "v1",
  "schema_version": 1
}
```

### 2.2 `GET /admin`

返回内置轻量 Web 管理台（静态单页 HTML，严格 CSP，不含任何敏感数据）。

### 2.3 `POST /v1/notify`（兼容别名：`POST /notify`）

- **鉴权**：`Authorization: Bearer <API_KEY>` 或 `X-Timestamp` + `X-Signature-256`（HMAC-SHA256）
- **Content-Type**：`application/json` 或 `text/plain`（管道模式，参数通过 URL Query 传递：`project` / `target` / `level` / `title` / `tags` / `silent` / `dedup_key` / `dedup_ttl` / `template`）
- **JSON 字段**：见 [docs/INTEGRATION_GUIDE.md](./docs/INTEGRATION_GUIDE.md) 第三章。
- **成功响应**：
  - 单目标直接发送：`200 { "ok": true, "message_id": 12345, "target": "default", "provider": "telegram", "fallback_plain": false, "deliveries": [...] }`
  - 命中等级过滤：`200 { "ok": true, "filtered": true, "target": "...", "deliveries": [...] }`
  - 命中防抖去重：`200 { "ok": true, "deduplicated": true, "target": "...", "deliveries": [...] }`
  - 已入异步重试队列：`202 { "ok": true, "queued_for_retry": true, "target": "...", "deliveries": [...] }`
  - 多目标扇出：`200` / `202` 返回 `{ "ok": true, "deliveries": [...] }`

### 2.4 `GET /v1/send/:key` & `POST /v1/send/:key`

URL 快捷推送（**仅当对应 API Key 显式开启 `allow_url_push: true` 时可用**，否则返回 `403 url_push_disabled`）。
支持 Query 参数（`message` / `msg` / `text`、`title`、`level`、`project`、`target`、`silent`、`dedup_key`、`template`），`POST` 时也支持 JSON 或 `text/plain` Body。

---

## 3. 管理端点（均需 `Authorization: Bearer <MASTER_TOKEN>`）

> 管理员鉴权严格校验独立 `MASTER_TOKEN`（不接受 `MASTER_SECRET`），并内置基于 Durable Object 的 IP 防爆破限流（5 分钟内失败 20 次触发 `429`）。

### 3.1 概览统计
- `GET /v1/admin/overview`：返回版本、组件状态、实体计数、24h 投递指标与近 7 日趋势数组。

### 3.2 通知目标（Targets）
- `GET /v1/admin/targets`：列出所有目标（Webhook `secret` 不回显明文，仅返回 `has_secret`）。
- `POST /v1/admin/targets`：创建或覆盖目标（`slug`, `name`, `provider: "telegram" | "webhook"`, `config`, `allowed_levels`, `silent_levels`, `default_dedup_ttl`, `is_default`, `enabled`）。
  - Telegram `config`: `{ "chat_id": "-100...", "thread_id": 12 }`（`thread_id` 可选）
  - Webhook `config`: `{ "url": "https://...", "method": "POST", "headers": {}, "secret": "..." }`
- `PUT /v1/admin/targets/:slug`：更新指定目标。
- `DELETE /v1/admin/targets/:slug`：删除目标。
- `POST /v1/admin/targets/:slug/test`：一键发送连通性测试通知。

### 3.3 接入密钥（API Keys）
- `GET /v1/admin/keys`：列出所有 Key 元数据（不含明文与哈希）。
- `POST /v1/admin/keys`：签发新 Key，返回 `201 { "ok": true, "key": {...}, "plaintext_key": "nh_..." }`（明文仅展示这一次）。
- `PATCH /v1/admin/keys/:id`：更新名称、默认项目、默认目标、允许目标、IP 白名单、`allow_url_push`、独立限流、启停状态。
- `DELETE /v1/admin/keys/:id`：吊销并删除 Key。

### 3.4 智能路由规则（Routing Rules）
- `GET /v1/admin/rules`
- `POST /v1/admin/rules`：`{ "name", "priority", "match_project", "match_levels", "match_tags", "target_slugs", "force_silent", "stop_on_match", "enabled" }`
- `PUT /v1/admin/rules/:id`
- `DELETE /v1/admin/rules/:id`

### 3.5 消息模板（Templates）
- `GET /v1/admin/templates`
- `POST /v1/admin/templates`：`{ "slug", "name", "default_level", "title_template", "message_template" }`
- `PUT /v1/admin/templates/:slug`
- `DELETE /v1/admin/templates/:slug`

### 3.6 自动发现项目、审计日志与全局设置
- `GET /v1/admin/projects`：返回自动发现的外部项目清单及统计。
- `GET /v1/admin/deliveries?project=&target=&level=&outcome=&key_id=&limit=50&offset=0`：分页筛选投递元数据日志。
- `GET /v1/admin/settings` / `PUT /v1/admin/settings`：读写 `rate_limit`、`quiet_hours`、`retry_policy`、`dedup_policy`。

---

## 4. 旧版兼容端点（v0.1）

- `GET /channels`（Admin）：列出所有目标。
- `POST /channels`（Admin）：兼容 `{ "action": "upsert", "channel": "...", "chat_id": "...", "name": "...", "allowed_levels": [...] }` 与 `{ "action": "delete", "channel": "..." }`，底层直接操作 D1 `targets` 表。
