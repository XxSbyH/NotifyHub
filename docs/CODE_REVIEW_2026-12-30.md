# NotifyHub v1.0.0 代码审查与方案核查报告

- **审查日期**：2026-12-30
- **代码基线**：工作区未提交变更（v0.1.0 → v1.0.0 重构版本）
- **对照依据**：
  - `implementation_plan.md`（v0.2.0 成熟化重构方案）
  - [AGENTS.md](../AGENTS.md)（工程规范与安全红线）
  - [docs/ARCHITECTURE.md](./ARCHITECTURE.md) / [docs/INTEGRATION_GUIDE.md](./INTEGRATION_GUIDE.md) / [docs/API_REFERENCE.md](./API_REFERENCE.md)
- **自动化验证结果**：`npm run verify` 通过（`version:check` `v1.0.0`、`tsc --noEmit`、`vitest run` 5 个套件 27/27 用例通过）；全仓库源码与文档 UTF-8 无 BOM（0 个 BOM 文件）；[TECHNICAL_SPEC.md](../TECHNICAL_SPEC.md) 保持只读未修改。

---

## 一、总体结论

1. **方案目标整体达成并超额演进**：工作区代码已直接演进至 **v1.0.0**，移除了 Workers KV，统一由 **Cloudflare D1 + SQLite Durable Object (`NotifyStateDO`)** 承载，并扩展出插件化 Provider（Telegram + Webhook）、智能路由多目标扇出、消息模板、夜间免打扰、DO 异步重试与去重折叠汇总、`text/plain` 管道直推、可选 URL 快捷推与 5 语言零依赖客户端。v0.2.0 方案中的 6 大目标均已落地或升级实现。
2. **存在必须修复的缺陷**：逐行审查与实测发现 **3 个 P0 级问题**（Webhook SSRF 误杀与绕过、全局异常日志泄露明文 URL Key 违反硬规则 #10、Shell 客户端在现代 curl 下必现崩溃）、**5 个 P1 级功能/交互缺陷** 及 **4 个 P2 级健壮性与测试缺口**。建议先完成 P0/P1 修复并补充回归测试后再执行远端部署。

---

## 二、与 `implementation_plan.md`（v0.2.0）对照核查

| 核对维度 | 方案预期（v0.2.0） | 实际实现（v1.0.0） | 核查结论 |
|---|---|---|---|
| 存储分层 | Workers KV（配置）+ DO（限流/去重）+ D1（`notify_logs`） | D1 统一存储配置与审计（7 张表：`targets` / `api_keys` / `routing_rules` / `templates` / `discovered_projects` / `settings` / `deliveries`）+ SQLite DO（限流/防爆破/去重折叠/异步重试） | **升级替代**，全链路仍兼容 Cloudflare Free Plan |
| 外部项目零绑定直推 | 省略 `channel`/`level`/`title` 自动回退默认值，`project` 合入 `metadata` | 支持 `POST /v1/notify`（兼容 `/notify`）、`text/plain` 管道、按 Key 开启的 `/v1/send/:key`、自动项目发现 | **达标** |
| `/notify` 响应与错误码契约 | 响应返回 `channel` 字段；无默认通道返回 `400 missing_channel`；显式通道不存在返回 `403 channel_not_found` | 响应返回 `target` 字段（[src/index.ts:603](../src/index.ts#L603)）；错误码改为 `400 no_default_target` / `403 target_not_found` | **存在契约差异**：若已有旧调用方解析 `resp.channel`，需评估是否同时兼容回传 |
| 管理闭环 API | `/channels`、`/channels/test`、`/tokens`、`/tokens/:id`、`/config/defaults`、`/config/rate-limit`、`/logs`、`/stats` | 统一版本化迁至 `/v1/admin/*`（`/overview`、`/targets`、`/targets/:slug/test`、`/keys`、`/rules`、`/templates`、`/projects`、`/deliveries`、`/settings`）；保留 `GET/POST /channels` 兼容（字段为 `is_default` 而非 `set_default`，无 `description`） | 架构演进，已与 v1.0 文档对齐 |
| 版本号管理机制 | `scripts/version.mjs` 同步 `package.json`/`wrangler.toml`/`src/version.ts`/`CHANGELOG.md` + 响应头 + `/health` + 管理台展示 | 全部落地，`npm run version:check` 通过 | **基本达标**（见 P2 #11 测试硬编码问题） |
| Telegram 可靠性 | 修反斜杠转义、4096 安全截断、400 纯文本降级、429/5xx 重试、静音策略 | 全部落地；429 `retry_after <= 2s` 同步微重试，其余 429/5xx 与网络异常交由 DO Alarm 异步退避重试 | **达标/升级** |
| 内置 Web 管理台（`/admin`） | 零依赖、严格 CSP、完整 CRUD、一键代码生成器 | 8 大视图已实现且安全头齐全，但缺少编辑与分页能力，且登录流程有防爆破误锁 Bug | **部分缺陷**（见 P1 #4、#8） |
| 外部接入文档与客户端 | `docs/INTEGRATION_GUIDE.md` 入库（取消 `.gitignore` 忽略）+ 5 语言开箱代码 | 文档完整入库，`.gitignore` 已移除 `docs/`，额外拆出 `clients/` 5 个单文件客户端 | 客户端存在实测缺陷（见 P0 #3、P1 #5） |

---

## 三、代码审查发现清单（按严重度分级）

### P0 — 安全红线 / 必现故障（上线前必须修复）

#### [P0-1] Webhook SSRF 防护同时存在“误杀合法域名”与“多种内网绕过”
- **位置**：[src/providers/webhook.ts:19-54](../src/providers/webhook.ts#L19-L54)、[src/providers/webhook.ts:168-172](../src/providers/webhook.ts#L168-L172)
- **问题描述**：
  1. **误杀正常公网域名**：`lower.startsWith("fc") || lower.startsWith("fd")` 未检查是否为 IPv6 地址（未包含 `:`），导致所有以 `fc`/`fd` 开头的正常域名（例如 `https://fcm.googleapis.com/send`、`https://fc2.com/...`）被误判为 IPv6 ULA 并拒绝，返回 `400 webhook_url_blocked`。
  2. **多种 SSRF 绕过（经 Node/WHATWG URL 实测复现）**：
     - `http://[::ffff:127.0.0.1]/hook` → `hostname` 规范化为 `[::ffff:7f00:1]` → **未被拦截**；
     - `http://[::ffff:169.254.169.254]/latest/meta-data` → `[::ffff:a9fe:a9fe]` → **未被拦截**；
     - `http://[::]/hook` → `[::]` → **未被拦截**；
     - `http://localhost./hook`（带尾点 FQDN）→ `localhost.` → **未被拦截**；
     - IPv6 链路本地 `fe80::/10`（`fe80`–`febf`）仅检查了 `fe80:`；未屏蔽 CGNAT `100.64.0.0/10`、`127.0.0.0/8` 之外的多播/保留段；
     - `send()` 发起 `fetch()` 时未设置 `redirect: "error"` 或 `"manual"`，公网目标返回 `302 Location: http://169.254.169.254/...` 可绕过配置期校验。
- **修复建议**：
  - 对 `hostname` 先去除尾点 `.`；严格区分 IPv6（含 `:`）与域名，仅在 IPv6 下检查 `::`、`::1`、`fc00::/7`、`fe80::/10` 及 `::ffff:` 映射 IPv4 段（将 16 进制或点分十进制还原为 IPv4 后复用 IPv4 私网判定）；补齐 IPv4 `100.64.0.0/10`、`192.0.0.0/24`、`224.0.0.0/4` 等保留段。
  - 在 `webhookProvider.send()` 中增加发送期防御性二次 URL 检查，并设置 `redirect: "manual"`（或拒绝 3xx 重定向），防止重定向 SSRF。

#### [P0-2] 全局异常与 404 日志可能泄露 `/v1/send/:key` 明文 API Key（违反 `AGENTS.md` 硬规则 #10）
- **位置**：[src/index.ts:1815-1861](../src/index.ts#L1815-L1861)
- **问题描述**：
  - `handleNotify` 内部已将路径脱敏为 `"/v1/send/:key"`（[src/index.ts:283](../src/index.ts#L283)），但外层全局 `catch`（[src/index.ts:1860](../src/index.ts#L1860)）与 404 兜底（[src/index.ts:1854](../src/index.ts#L1854)）直接把原始 `url.pathname` 传入日志函数。
  - 只要 `/v1/send/<plaintext_key>` 触发任意未捕获异常（如带非法 `%` 触发 `decodeURIComponent` 抛 `URIError`），或调用方在路径末尾多加了斜杠 `/v1/send/<plaintext_key>/` 落入 404，明文 API Key 就会直接落盘到 Workers 控制台日志。
- **修复建议**：
  - 封装统一路径脱敏函数 `sanitizePathForLog(pathname: string)`：凡以 `/v1/send/` 开头的路径一律替换为 `"/v1/send/:key"`，在 `logRequest` / `logUnhandledError` 所有调用点统一使用。

#### [P0-3] Shell 客户端 `urlencode()` 在现代 `curl` 下必现崩溃
- **位置**：[clients/shell/notify.sh:55-58](../clients/shell/notify.sh#L55-L58)
- **问题描述**：
  - `printf '%s' "$raw" | curl -Gso /dev/null -w '%{url_effective}' --data-urlencode @- "" | cut -c 3-` 在本机 `curl 8.7.1` 实测直接报错 `curl: (2) no URL specified`（非零退出码 2）。
  - 由于脚本顶部启用了 `set -euo pipefail`，任何携带 `-p`/`-g`/`-t`/`-d`/`-s` 参数的调用都会立即崩溃失败。
- **修复建议**：
  - 改为使用 `curl` 原生 `--data-urlencode` 配合 `-G` 或使用纯 bash 字节级 URL 编码函数（或 `curl ... "http://x"` 再截断前缀），且对 `LEVEL` 同样做编码处理，避免依赖空 URL 行为。

---

### P1 — 核心功能与交互缺陷

#### [P1-4] Web 管理台登录输错 3 次即触发 5 分钟 IP 封禁
- **位置**：[src/admin-ui.ts:859-887](../src/admin-ui.ts#L859-L887)、[src/admin-ui.ts:916-933](../src/admin-ui.ts#L916-L933)
- **问题描述**：
  - `tryLogin()` 直接调用 `loadAll()`，通过 `Promise.all` **一次性并发请求 8 个管理接口**。
  - 当用户输入错误 `MASTER_TOKEN` 时，8 个请求同时返回 401，导致 DO 防爆破桶 `admin_fail:<ip>` 单次登录直接 `+8`；上限为 `ADMIN_FAIL_LIMIT = 20`，输错 3 次（24 > 20）即被锁定 5 分钟。
- **修复建议**：
  - `tryLogin()` 先单独请求 `/v1/admin/overview` 验证 Token；仅当该请求成功后，再并发加载其余 7 个接口。

#### [P1-5] 多语言客户端存在 3 处协议/边界缺陷
- **位置**：
  - [clients/python/notifyhub.py:101,113](../clients/python/notifyhub.py#L101-L113)
  - [clients/node/notifyhub.ts:108](../clients/node/notifyhub.ts#L108)
  - [clients/go/notifyhub.go:86-90](../clients/go/notifyhub.go#L86-L90)
  - [clients/powershell/Notify-Hub.ps1:75](../clients/powershell/Notify-Hub.ps1#L75)
- **问题描述**：
  1. **Python & Node.js 模板默认级别被覆盖**：未显式传 `level` 时仍向服务端发送 `"level": "info"`，导致服务端 `level = input.level ?? tpl.default_level`（[src/index.ts:248](../src/index.ts#L248)）永远无法使用模板预设的 `default_level`（例如 `"error"`）。Go 客户端（[clients/go/notifyhub.go:108](../clients/go/notifyhub.go#L108)）已正确处理此情况。
  2. **Go `FromDSN` 根路径错误**：当 DSN 为 `https://nh_key@host/` 时，`u.Path` 为 `"/"`（非空），拼接后的 `Endpoint` 为 `https://host/` 而非 `https://host/v1/notify`，请求会返回 404。
  3. **PowerShell 异常未默认吞吐**：与 [docs/INTEGRATION_GUIDE.md:245](../docs/INTEGRATION_GUIDE.md#L245)「`clients/` 中的封装均已默认做到捕获异常不阻断主业务」不完全一致。
- **修复建议**：
  - Python 将 `level: Optional[str] = None`（仅当传入值或未使用模板时设置）；Node.js 仅在 `input.level !== undefined || !input.template` 时设置 `level`；同时为两者补齐 `.debug()` 快捷方法。
  - Go `FromDSN` 复用 `NewClient` 的路径规范化逻辑（去除尾斜杠并补全 `/v1/notify`）。
  - PowerShell 默认 `try/catch` 写 `Write-Warning` 并返回 `$null`，增加 `-ThrowOnError` 开关按需抛错。

#### [P1-6] 停用目标后，Key 默认目标与路由规则会静默回落到全局默认目标
- **位置**：[src/routing.ts:188-268](../src/routing.ts#L188-L268)
- **问题描述**：
  - 当某个 API Key 显式配置了 `default_target: "proj-a"`，或某条路由规则显式匹配到 `"proj-a"`，若管理员将 `"proj-a"` 设置为 `enabled = false`（预期暂停该目标推送），当前逻辑会跳过停用目标并继续回退到步骤 4（全局默认目标），造成**原本应暂停或隔离的消息误发到全局默认群**。
- **修复建议**：
  - 当 Key 的 `default_target` 存在且被显式配置、或路由规则已命中目标集合时，若目标均被停用，应直接返回 `403 target_not_found`（或 `filtered`），不再穿透回落到全局默认目标。

#### [P1-7] `NotifyStateDO` 的 `dedup_windows` 存在存储泄露与过期窗口覆写风险
- **位置**：[src/state-do.ts:173-200](../src/state-do.ts#L173-L200)、[src/state-do.ts:273-315](../src/state-do.ts#L273-L315)
- **问题描述**：
  1. `scheduleNextAlarm()` 仅查询 `WHERE emit_summary = 1 AND count > 1`。当一个 `dedup_key` 只触发 1 次（或 `emit_summary = 0`）时，过期行永远不会被删除，长期使用动态 `dedup_key` 会造成 DO SQLite 表无限增长。
  2. 若旧窗口已过期（`expires_at <= now`）且 `count > 1, emit_summary = 1`，但在 Alarm 触发前恰好来了同 `dedup_id` 的新请求，`INSERT OR REPLACE` 会直接覆盖旧记录，导致折叠汇总丢失。
- **修复建议**：
  - 在 `handleDedupCheck()` 开头定期清理无汇总需求的过期行：`DELETE FROM dedup_windows WHERE expires_at <= ? AND (emit_summary = 0 OR count <= 1)`。
  - 若 `existing && existing.expires_at <= now && existing.emit_summary === 1 && existing.count > 1`，可在开启新窗口前触发汇总或延迟替换，避免丢汇总。

#### [P1-8] Web 管理台缺少编辑/分页能力，且代码生成器有 2 处细节 Bug
- **位置**：[src/admin-ui.ts:327,458-480,673-737,801-846,956-979](../src/admin-ui.ts)
- **问题描述**：
  1. **缺少编辑交互**：Targets / Keys / Rules / Templates 表格仅有删除（和 Key 启停），无法从列表一键载入表单编辑，虽然服务端已全部实现 `PUT`/`PATCH` 接口。
  2. **覆盖 Webhook 目标会清空 `method`/`headers`**：Targets 表单未提供 Webhook `method` 与自定义 `headers` 输入框，且 `upsertTarget` 全量覆盖 `config_json`（仅保留了 `secret`）。
  3. **投递日志缺少分页与筛选项**：前端写死 `limit=50` 无翻页按钮、无总条数展示，且缺少 `level` 和 `key_id` 筛选（后端 `GET /v1/admin/deliveries` 均已支持）。
  4. **代码生成器 Bug**：
     - PowerShell 代码片段（[src/admin-ui.ts:843-845](../src/admin-ui.ts#L843-L845)）直接将含中文的 `$body` 传给 `Invoke-RestMethod -Body`，在 Windows PowerShell 5.1 下会出现中文乱码（需使用 `[System.Text.Encoding]::UTF8.GetBytes($body)`）。
     - URL 快捷推片段（[src/admin-ui.ts:804](../src/admin-ui.ts#L804)）未拼接用户填写的 `target` 参数。
  5. **文案歧义**：`默认去重窗口（秒，0=仅由请求指定）`（[src/admin-ui.ts:327](../src/admin-ui.ts#L327)）易误导，实际当值为 `0` 且请求只传 `dedup_key` 时，服务端默认回退 `60` 秒（[src/index.ts:450](../src/index.ts#L450)）。
- **修复建议**：补齐各列表「编辑」按钮、Webhook `method`/`headers` 表单项、日志分页与 `level` 筛选，并修正代码生成器与字段说明文案。

---

### P2 — 边界健壮性、工程维护与测试缺口

#### [P2-9] URL 路径参数 `decodeURIComponent` 未做 `try/catch`
- **位置**：[src/index.ts:952,1040,1205,1376,1547,1827](../src/index.ts#L952)
- **问题**：非法 `%` 序列（如 `%ZZ`、`%E0%A4%A`）触发 `URIError` 并返回 `500 internal_error`。
- **建议**：封装 `safeDecodeURIComponent()`，解码失败时返回 `400 invalid_path_param`（`/v1/send/:key` 返回 `401 invalid_token`）。

#### [P2-10] `metadata.project` 兜底未做格式校验 & 模板标题截断未保护代理对
- **位置**：[src/index.ts:221-225,249](../src/index.ts#L221-L249)、[src/formatter.ts:69-74](../src/formatter.ts#L69-L74)
- **问题**：
  - `input.metadata.project` 最长可达 512 字符且含任意字符，未走 `PROJECT_PATTERN` 校验即被作为 `payload.project` 写入 `discovered_projects` 与 `deliveries`。
  - 同时存在 `key.default_project` 与 `metadata.project` 时，审计表记录前者，而 Telegram 消息因 `payload.metadata.project !== undefined` 展示后者。
  - 模板渲染标题使用 `.slice(0, 100)` 可能切断 Emoji 高低代理对，导致 Telegram 400。
- **建议**：对 `metadata.project` 兜底值应用 `PROJECT_PATTERN` 校验，统一项目名展示优先级，标题截断复用 `safeSliceCodeUnits`。

#### [P2-11] 版本同步脚本未联动测试配置 & `test/tsconfig.json` 类型检查报错
- **位置**：[vitest.config.ts:18](../vitest.config.ts#L18)、[test/integration.test.ts:25,30](../test/integration.test.ts#L25-L30)、[test/tsconfig.json](../test/tsconfig.json)
- **问题**：
  - `vitest.config.ts` 硬编码 `VERSION: "1.0.0"` 且 `integration.test.ts` 断言 `"1.0.0"`；运行 `npm run version:patch` 后，`env.VERSION` 会继续掩盖 `APP_VERSION` 导致版本号测试失真。
  - 执行 `npx tsc -p test/tsconfig.json --noEmit` 报找不到 `cloudflare:workers` / `cloudflare:test` 模块声明（退出码 2）。
- **建议**：`vitest.config.ts` 直接从 `src/version.ts` 或 `package.json` 读取 `APP_VERSION`，`integration.test.ts` 断言 `APP_VERSION`；修复 `test/tsconfig.json` 的类型声明引用。

#### [P2-12] 自动化测试覆盖缺口
- 当前 27 个用例运行通过，但以下核心链路尚未有自动化测试覆盖，建议补齐：
  1. 管理员连续鉴权失败 20 次触发 DO `429 rate_limit_exceeded` 防爆破；
  2. DO 去重窗口到期后 `alarm()` 自动下发「告警折叠汇总」并写入 D1 审计；
  3. DO 异步重试耗尽全部 `delays_seconds` 后删除任务并落盘 `outcome = "failed"`；
  4. Telegram `429`（`retry_after <= 2s` 同步微重试 / `> 2s` 标记 `retryable`）；
  5. Webhook SSRF 边界测试（阻断 `[::ffff:127.0.0.1]`、`[::]`、`localhost.`、302 重定向；放行 `https://fcm.googleapis.com/...`）；
  6. Webhook 更新保留原 `secret`，以及 API Key / Rule / Template 的 `PATCH`/`PUT`/`DELETE` 闭环；
  7. `/v1/send/:key` 触发异常或 404 时控制台日志不包含明文 Key。

---

## 四、`AGENTS.md` 硬约束合规核查表

| 编号 | 硬约束条款 | 状态 | 备注 |
|---|---|---|---|
| 1 | 严禁硬编码密钥与 Chat ID | 通过 | 源码与测试仅使用绑定与占位测试值 |
| 2 | 签名与密钥使用常量时间比较 | 通过 | [src/auth.ts:76-85](../src/auth.ts#L76-L85) 使用 `crypto.subtle.timingSafeEqual` |
| 3 | HMAC `X-Timestamp` 纯数字与 ±5 分钟窗口 | 通过 | `/^\d{9,12}$/` + `HMAC_WINDOW_SECONDS = 300` |
| 4 | 管理员仅校验 `MASTER_TOKEN` 且防爆破 | 通过 | 已移除 `MASTER_SECRET` 回退；前端登录并发倍率见 P1-4 |
| 5 | 请求体 10KB 流式限制不可移除 | 通过 | `Content-Length` 预检 + `ReadableStream` 逐块累加 |
| 6 | URL 快捷推送默认关闭 | 通过 | `allow_url_push` 默认 `0`，未开启返回 `403 url_push_disabled` |
| 7 | Webhook SSRF 防护不可移除 | **需修补** | 见 P0-1（误杀 `fc*`/`fd*` 域名 + IPv4-mapped IPv6/尾点/重定向绕过） |
| 8 | 保持单向推送模型 | 通过 | 无 Telegram webhook 接收端或 polling |
| 9 | 运行期零外部 npm 依赖 | 通过 | `package.json` 仅含 `devDependencies` |
| 10 | 审计日志与控制台日志绝不落盘正文/密钥 | **需修补** | D1 `deliveries` 合规；全局 `catch`/404 路径日志见 P0-2 |
| 11 | `TECHNICAL_SPEC.md` 保持只读 | 通过 | `git diff TECHNICAL_SPEC.md` 为空 |
| 编码 | 全文件 UTF-8（无 BOM） | 通过 | 实测 0 个 BOM 文件 |

---

## 五、建议修复排期

1. **第一批（P0 立即修补）**：P0-1 Webhook SSRF 完整加固、P0-2 日志路径统一脱敏、P0-3 Shell 客户端 `urlencode` 修复。
2. **第二批（P1 体验与正确性）**：P1-4 登录先验 overview 再拉全量、P1-5 Python/Node/Go/PowerShell 客户端修正、P1-6 停用目标防静默串群、P1-7 DO `dedup_windows` 过期清理、P1-8 管理台编辑/分页与代码生成器修复。
3. **第三批（P2 收尾加固）**：P2-9 `safeDecodeURIComponent`、P2-10 `metadata.project` 与代理对截断、P2-11 版本与 `test/tsconfig.json` 修复、P2-12 补齐全部回归测试用例并复跑 `npm run verify`。
