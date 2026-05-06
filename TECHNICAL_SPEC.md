# 通用通知服务 · 技术实现文档

> **项目定位**：部署于 Cloudflare Workers 的轻量级通知网关，接收来自任意项目（Python、Go、CI/CD 流水线等）的事件推送，经安全验证后通过 Telegram Bot 实时下发消息。

---

## 一、系统边界

### 1.1 角色定义

| 角色 | 说明 |
|---|---|
| **Producer（生产者）** | 外部项目（Python 脚本、Go 服务、Webhook 源等），向本服务 POST 通知事件 |
| **Notification Gateway** | 本服务（CF Worker），负责鉴权、路由、格式化、限流 |
| **Telegram Bot** | 消息下发通道，最终将消息送达指定 Chat |
| **Operator（运维者）** | 配置和管理本服务的人员 |

### 1.2 职责边界（本服务 **做** 什么）

- 接收 HTTP POST 请求（Webhook 入口）
- 验证请求合法性（HMAC 签名 / Bearer Token）
- 解析标准化消息体，支持纯文本与 Markdown
- 按 `channel` 路由到不同 Telegram Chat ID
- 调用 Telegram Bot API 发送消息
- 返回统一的 JSON 响应
- 记录请求日志（CF Worker 日志 / KV 审计）

### 1.3 职责边界（本服务 **不做** 什么）

- 不负责触发部署脚本（由外部 CI/CD 或 Webhook 服务器完成）
- 不存储消息内容（无持久化需求，KV 仅用于配置与审计计数）
- 不提供消息重试（Telegram 侧超时由调用方自行重试）
- 不解析 Telegram 的 incoming update（单向推送，不处理用户回复）

---

## 二、架构概览

```
Producer (Python / Go / Shell)
        │
        │  POST /notify
        │  Header: Authorization: Bearer <token>
        │         or X-Signature-256: <hmac>
        ▼
┌──────────────────────────────────┐
│      Cloudflare Worker           │
│                                  │
│  ① 鉴权中间件                    │
│  ② 请求解析 & 校验               │
│  ③ Channel 路由                  │
│  ④ 消息格式化                    │
│  ⑤ Telegram Bot API 调用        │
│  ⑥ 响应 & 日志                   │
└──────────────┬───────────────────┘
               │  HTTPS
               ▼
        Telegram Bot API
        api.telegram.org
               │
               ▼
        Telegram Chat
        (个人 / 群组 / 频道)
```

**基础设施选型**

| 组件 | 选型 | 理由 |
|---|---|---|
| 运行时 | Cloudflare Workers | 全球边缘、免运维、免费额度充足 |
| 配置存储 | CF Workers KV | 存储 channel 路由表、token 白名单 |
| 消息通道 | Telegram Bot API (`sendMessage`) | 免费、可靠、支持 Markdown |
| 密钥管理 | CF Workers Secrets | 存储 Bot Token、Master Secret，不进代码 |

---

## 三、API 接口规范

### 3.1 核心端点

#### `POST /notify`

通用通知推送入口。

**请求头**

```
Content-Type: application/json
Authorization: Bearer <API_TOKEN>
```

或使用 HMAC 签名模式（推荐 CI/CD 场景）：

```
X-Signature-256: sha256=<hmac_hex>
X-Timestamp: <unix_timestamp>
```

**请求体（JSON）**

```json
{
  "channel": "deploy-prod",
  "level": "error",
  "title": "部署失败",
  "message": "main.go 编译错误：undefined: config.Load",
  "metadata": {
    "project": "api-gateway",
    "commit": "a3f9c12",
    "host": "build-server-01"
  }
}
```

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `channel` | string | ✅ | 路由标识，对应一个 Telegram Chat ID |
| `level` | string | ✅ | `info` / `warning` / `error` / `success` |
| `title` | string | ✅ | 消息标题，≤ 100 字符 |
| `message` | string | ✅ | 消息正文，≤ 4000 字符 |
| `metadata` | object | ❌ | 附加键值对，会格式化追加在消息末尾 |

**响应体**

```json
// 成功
{ "ok": true, "message_id": 12345 }

// 失败
{ "ok": false, "error": "invalid_signature", "code": 401 }
```

#### `GET /health`

健康检查，无需鉴权，返回 `{ "status": "ok" }` 及当前版本号。

#### `POST /channels` *(管理端点，需 Master Token)*

动态增删 channel 路由配置，写入 KV。

---

## 四、安全验证方案

### 4.1 双模式鉴权

**模式 A：Bearer Token（简单场景）**

- KV 中存储 `tokens` 白名单（token → channel 权限列表）
- 每个外部项目分配独立 Token，最小权限原则
- 验证：精确匹配，时间复杂度 O(1)，使用常量时间比较防止 timing attack

**模式 B：HMAC-SHA256 签名（CI/CD / 高安全场景）**

签名算法：
```
payload  = timestamp + "." + raw_request_body
signature = HMAC-SHA256(payload, SHARED_SECRET)
header   = "sha256=" + hex(signature)
```

验证规则：
1. 提取 `X-Timestamp`，拒绝 ±5 分钟以外的请求（防重放）
2. 用相同算法重新计算签名，与 Header 比对（常量时间）
3. 签名正确则通过

### 4.2 额外防护层

| 防护措施 | 实现方式 |
|---|---|
| IP 白名单（可选） | CF Worker 读取 `CF-Connecting-IP`，对比 KV 中的允许列表 |
| 请求频率限制 | CF Worker 内存计数器（按 token 维度），超限返回 429 |
| Body 大小限制 | 拒绝超过 10KB 的请求体 |
| HTTPS Only | CF Workers 默认强制 HTTPS |
| Secrets 隔离 | Bot Token 和 Master Secret 只存于 CF Secrets，不写入代码/KV |

---

## 五、Channel 路由机制

Channel 路由表存储在 CF Workers KV，Key 为 `channel:{name}`，Value 为：

```json
{
  "chat_id": "-1001234567890",
  "name": "生产环境部署通知",
  "allowed_levels": ["error", "warning", "success"],
  "token_ids": ["token_go_deployer", "token_python_monitor"]
}
```

**路由逻辑**：
1. 从请求 Token 查出该 Token 的可用 channel 列表
2. 对比请求中的 `channel` 字段，不在列表中则返回 403
3. 查询 KV 获取对应的 `chat_id`
4. 检查 `allowed_levels`，过滤不需要的等级消息

---

## 六、消息格式化规范

发送到 Telegram 时统一使用 `MarkdownV2` 格式：

```
[LEVEL_EMOJI] *TITLE*

MESSAGE_BODY

━━━━━━━━━━━━━━━━
🏷 project: `api-gateway`
🔖 commit:  `a3f9c12`
🖥 host:    `build-server-01`
⏰ time:    `2025-01-15 14:23:01 UTC`
```

Level Emoji 映射：

| level | emoji |
|---|---|
| info | ℹ️ |
| success | ✅ |
| warning | ⚠️ |
| error | 🔴 |

---

## 七、集成指南（外部项目接入）

### Python 示例（最小实现）

```python
import httpx, hmac, hashlib, time, json

NOTIFY_URL = "https://notify.example.workers.dev/notify"
SECRET = "your_shared_secret"

def notify(channel, level, title, message, metadata=None):
    body = json.dumps({
        "channel": channel, "level": level,
        "title": title, "message": message,
        "metadata": metadata or {}
    }, ensure_ascii=False)
    ts = str(int(time.time()))
    sig = hmac.new(SECRET.encode(), f"{ts}.{body}".encode(), hashlib.sha256).hexdigest()
    httpx.post(NOTIFY_URL, content=body, headers={
        "Content-Type": "application/json",
        "X-Signature-256": f"sha256={sig}",
        "X-Timestamp": ts,
    }, timeout=5)

# 使用
try:
    deploy()
except Exception as e:
    notify("deploy-prod", "error", "部署失败", str(e), {"project": "my-api"})
```

### Go 示例（最小实现）

```go
// 构造相同的 HMAC 签名逻辑，POST 到 /notify 即可
// 建议封装为独立的 notifier package，在 defer/recover 中调用
```

### Shell / CI 示例

```bash
curl -X POST https://notify.example.workers.dev/notify \
  -H "Authorization: Bearer $NOTIFY_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"channel":"ci","level":"error","title":"Build Failed","message":"exit code 1"}'
```

---

## 八、部署步骤

1. **创建 Telegram Bot**：通过 @BotFather 获取 `BOT_TOKEN`，将 Bot 加入目标群组/频道并设为管理员
2. **获取 Chat ID**：向群组发消息后通过 `getUpdates` API 获取
3. **初始化 CF Worker 项目**：`npm create cloudflare@latest notify-gateway`
4. **配置 Secrets**：`wrangler secret put BOT_TOKEN` / `wrangler secret put MASTER_SECRET`
5. **创建 KV Namespace**：`wrangler kv namespace create NOTIFY_KV`，绑定到 Worker
6. **初始化路由配置**：通过 `POST /channels`（Master Token）写入 channel 映射
7. **发放项目 Token**：为每个外部项目生成独立 Token，写入 KV token 白名单
8. **部署上线**：`wrangler deploy`
9. **验证**：从外部项目发送测试通知，确认 Telegram 收到消息

---

## 九、错误码速查

| Code | 含义 | 处理建议 |
|---|---|---|
| 400 | 请求体格式错误 / 字段缺失 | 检查 JSON 结构 |
| 401 | Token 无效或签名验证失败 | 核对 Token/Secret |
| 403 | Token 无权访问该 channel | 检查 channel 权限配置 |
| 408 | 时间戳超出 ±5 分钟 | 检查服务器时钟同步 |
| 429 | 请求频率超限 | 降低推送频率，添加退避逻辑 |
| 502 | Telegram API 调用失败 | 短暂重试，检查 Bot Token |

---

## 十、扩展方向（未来迭代）

- **多通道支持**：除 Telegram 外，扩展 Slack / 钉钉 / 飞书适配器
- **消息模板**：KV 中预存模板，Producer 只传参数
- **Webhook 签名轮换**：支持双 Secret 滚动更新，零停机轮换密钥
- **D1 审计日志**：使用 Cloudflare D1 存储每条通知的元数据，支持查询
- **Durable Objects 限流**：替代内存计数器，实现跨 Worker 实例的精准限流
