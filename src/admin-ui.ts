import { API_VERSION } from "./version";

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function renderAdminUiHtml(version: string): string {
  const safeVersion = escapeAttr(version);
  const safeApiVersion = escapeAttr(API_VERSION);

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NotifyHub Console · v${safeVersion}</title>
  <style>
    :root {
      --bg: #0b1020;
      --surface: #121931;
      --surface-2: #192341;
      --border: #26335c;
      --text: #e6ecff;
      --muted: #8ea0c9;
      --primary: #5b8cff;
      --primary-hover: #4778f5;
      --ok: #22c55e;
      --warn: #f59e0b;
      --err: #ef4444;
      --info: #38bdf8;
      --radius: 10px;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: var(--sans);
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
      min-height: 100vh;
    }
    a { color: var(--primary); text-decoration: none; }
    button {
      font: inherit;
      cursor: pointer;
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--text);
      border-radius: 8px;
      padding: 7px 14px;
      transition: background 0.15s, border-color 0.15s;
    }
    button:hover { border-color: var(--primary); }
    button.primary {
      background: var(--primary);
      border-color: var(--primary);
      color: #fff;
      font-weight: 600;
    }
    button.primary:hover { background: var(--primary-hover); }
    button.danger {
      background: rgba(239, 68, 68, 0.14);
      border-color: rgba(239, 68, 68, 0.45);
      color: #fca5a5;
    }
    button.danger:hover { background: rgba(239, 68, 68, 0.25); }
    button.sm { padding: 4px 10px; font-size: 12px; }
    input, select, textarea {
      width: 100%;
      font: inherit;
      color: var(--text);
      background: #0d1428;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 8px 10px;
      outline: none;
    }
    input:focus, select:focus, textarea:focus { border-color: var(--primary); }
    textarea { font-family: var(--mono); font-size: 13px; resize: vertical; }
    code, pre { font-family: var(--mono); }
    pre {
      background: #090e1c;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 12px;
      overflow-x: auto;
      font-size: 12.5px;
      margin: 8px 0 0;
      white-space: pre-wrap;
      word-break: break-all;
    }
    .hidden { display: none !important; }
    .login-wrap {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .login-card {
      width: 100%;
      max-width: 420px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 28px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.4);
    }
    .login-card h1 { margin: 0 0 6px; font-size: 22px; }
    .login-card p { margin: 0 0 20px; color: var(--muted); font-size: 13.5px; }
    .shell { display: flex; min-height: 100vh; }
    .sidebar {
      width: 228px;
      background: var(--surface);
      border-right: 1px solid var(--border);
      padding: 18px 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      flex-shrink: 0;
    }
    .brand {
      padding: 6px 10px 16px;
      border-bottom: 1px solid var(--border);
      margin-bottom: 8px;
    }
    .brand-title { font-size: 17px; font-weight: 700; display: flex; align-items: center; gap: 8px; }
    .brand-meta { font-size: 11.5px; color: var(--muted); margin-top: 4px; font-family: var(--mono); }
    .nav-btn {
      width: 100%;
      text-align: left;
      background: transparent;
      border: 1px solid transparent;
      padding: 9px 12px;
      font-size: 14px;
      color: var(--muted);
    }
    .nav-btn:hover { background: var(--surface-2); color: var(--text); border-color: transparent; }
    .nav-btn.active {
      background: rgba(91, 140, 255, 0.16);
      color: #fff;
      border-color: rgba(91, 140, 255, 0.4);
      font-weight: 600;
    }
    .sidebar-foot { margin-top: auto; padding-top: 12px; border-top: 1px solid var(--border); }
    .main { flex: 1; padding: 24px 28px; max-width: 1280px; width: 100%; overflow-x: hidden; }
    .topbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 20px;
      gap: 12px;
      flex-wrap: wrap;
    }
    .topbar h2 { margin: 0; font-size: 20px; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 18px;
      margin-bottom: 16px;
    }
    .card h3 { margin: 0 0 12px; font-size: 15px; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 12px;
      margin-bottom: 16px;
    }
    .kpi {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 14px 16px;
    }
    .kpi-label { font-size: 12px; color: var(--muted); }
    .kpi-value { font-size: 26px; font-weight: 700; margin-top: 4px; font-family: var(--mono); }
    .kpi-sub { font-size: 11.5px; color: var(--muted); margin-top: 2px; }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px; }
    .field { margin-bottom: 12px; }
    .field label { display: block; font-size: 12.5px; color: var(--muted); margin-bottom: 5px; }
    .inline-check { display: flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer; }
    .inline-check input { width: auto; }
    .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11.5px;
      font-family: var(--mono);
      border: 1px solid var(--border);
      background: var(--surface-2);
    }
    .badge.ok { color: #86efac; border-color: rgba(34, 197, 94, 0.4); background: rgba(34, 197, 94, 0.12); }
    .badge.warn { color: #fde68a; border-color: rgba(245, 158, 11, 0.4); background: rgba(245, 158, 11, 0.12); }
    .badge.err { color: #fca5a5; border-color: rgba(239, 68, 68, 0.4); background: rgba(239, 68, 68, 0.12); }
    .badge.info { color: #7dd3fc; border-color: rgba(56, 189, 248, 0.4); background: rgba(56, 189, 248, 0.12); }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td {
      text-align: left;
      padding: 10px 8px;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    th { color: var(--muted); font-weight: 600; font-size: 12px; }
    .table-wrap { overflow-x: auto; }
    .banner {
      border: 1px solid rgba(91, 140, 255, 0.45);
      background: rgba(91, 140, 255, 0.1);
      border-radius: var(--radius);
      padding: 14px 16px;
      margin-bottom: 16px;
      font-size: 13.5px;
    }
    .secret-box {
      border: 1px solid rgba(34, 197, 94, 0.5);
      background: rgba(34, 197, 94, 0.1);
      border-radius: var(--radius);
      padding: 14px 16px;
      margin-bottom: 16px;
    }
    .toast {
      position: fixed;
      right: 20px;
      bottom: 20px;
      background: var(--surface-2);
      border: 1px solid var(--primary);
      color: var(--text);
      padding: 10px 16px;
      border-radius: 10px;
      font-size: 13px;
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45);
      z-index: 999;
    }
    .toast.err { border-color: var(--err); color: #fecaca; }
    .muted { color: var(--muted); font-size: 12.5px; }
    .tabs-bar { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; }
    .tabs-bar button.active { background: var(--primary); border-color: var(--primary); color: #fff; }
    @media (max-width: 820px) {
      .shell { flex-direction: column; }
      .sidebar { width: 100%; flex-direction: row; flex-wrap: wrap; border-right: none; border-bottom: 1px solid var(--border); }
      .brand, .sidebar-foot { width: 100%; }
      .nav-btn { width: auto; }
      .main { padding: 16px; }
    }
  </style>
</head>
<body>
  <div id="loginView" class="login-wrap">
    <div class="login-card">
      <h1>🔔 NotifyHub Console</h1>
      <p>输入 <code>MASTER_TOKEN</code> 登录管理台（仅暂存于当前标签页 <code>sessionStorage</code>）</p>
      <div class="field">
        <label for="tokenInput">Master Token</label>
        <input id="tokenInput" type="password" placeholder="粘贴你的 MASTER_TOKEN" autocomplete="off" />
      </div>
      <div class="row">
        <button id="loginBtn" class="primary" style="width:100%">登录管理台</button>
      </div>
      <p id="loginError" class="muted" style="color:#fca5a5;margin-top:10px"></p>
      <p class="muted" style="margin-top:14px">Server v${safeVersion} · API ${safeApiVersion}</p>
    </div>
  </div>

  <div id="appView" class="shell hidden">
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-title">🔔 NotifyHub</div>
        <div class="brand-meta">v${safeVersion} · API ${safeApiVersion}</div>
      </div>
      <button class="nav-btn active" data-tab="overview">概览与健康</button>
      <button class="nav-btn" data-tab="targets">通知目标 (Targets)</button>
      <button class="nav-btn" data-tab="keys">接入密钥 (Keys)</button>
      <button class="nav-btn" data-tab="rules">智能路由 (Rules)</button>
      <button class="nav-btn" data-tab="templates">消息模板 (Templates)</button>
      <button class="nav-btn" data-tab="deliveries">投递日志 (Deliveries)</button>
      <button class="nav-btn" data-tab="integrate">快速接入代码</button>
      <button class="nav-btn" data-tab="settings">系统设置</button>
      <div class="sidebar-foot">
        <button id="logoutBtn" style="width:100%">退出登录</button>
      </div>
    </aside>

    <main class="main">
      <div class="topbar">
        <h2 id="pageTitle">概览与健康</h2>
        <div class="row">
          <button id="refreshBtn" class="sm">刷新数据</button>
        </div>
      </div>

      <div id="onboardingBanner" class="banner hidden"></div>
      <div id="newKeyBanner" class="secret-box hidden"></div>

      <!-- TAB: Overview -->
      <section id="tab-overview">
        <div id="kpiGrid" class="kpi-grid"></div>
        <div class="grid-2">
          <div class="card">
            <h3>近 7 日推送趋势</h3>
            <div id="trendChart"></div>
          </div>
          <div class="card">
            <h3>系统状态 &amp; 自动发现的项目</h3>
            <div id="bindingsInfo" class="row" style="margin-bottom:14px"></div>
            <div id="projectsList"></div>
          </div>
        </div>
      </section>

      <!-- TAB: Targets -->
      <section id="tab-targets" class="hidden">
        <div class="card">
          <h3>新增 / 更新通知目标</h3>
          <div class="grid-2">
            <div class="field"><label>Slug 标识（唯一，如 default / deploy-prod）</label><input id="tSlug" placeholder="default" /></div>
            <div class="field"><label>显示名称</label><input id="tName" placeholder="我的默认通知群" /></div>
            <div class="field">
              <label>Provider 渠道类型</label>
              <select id="tProvider">
                <option value="telegram">Telegram Bot（支持 Forum Topic）</option>
                <option value="webhook">通用 Webhook（支持 HMAC 签名）</option>
              </select>
            </div>
            <div class="field"><label>默认去重窗口（秒；0 表示请求仅传 dedup_key 时回退 60 秒）</label><input id="tDedup" type="number" value="0" min="0" max="86400" /></div>
          </div>
          <div id="tgFields" class="grid-2">
            <div class="field"><label>Telegram Chat ID</label><input id="tChatId" placeholder="-1001234567890" /></div>
            <div class="field"><label>Forum Topic Thread ID（可选，正整数）</label><input id="tThreadId" type="number" placeholder="留空表示主会话" /></div>
          </div>
          <div id="whFields" class="hidden">
            <div class="grid-2">
              <div class="field"><label>Webhook URL (https://...)</label><input id="tWhUrl" placeholder="https://example.com/webhook" /></div>
              <div class="field">
                <label>HTTP Method</label>
                <select id="tWhMethod">
                  <option value="POST">POST</option>
                  <option value="PUT">PUT</option>
                </select>
              </div>
              <div class="field"><label>签名 Secret（可选，用于 X-NotifyHub-Signature-256）</label><input id="tWhSecret" type="password" placeholder="留空不签名；更新时留空保持原值" /></div>
              <div class="field"><label>自定义 Headers JSON（可选，如 {"X-Custom":"1"}）</label><input id="tWhHeaders" placeholder='{"X-Custom":"value"}' /></div>
            </div>
          </div>
          <div class="grid-2">
            <div class="field"><label>允许级别（逗号分隔）</label><input id="tAllowedLevels" value="debug,info,success,warning,error,critical" /></div>
            <div class="field"><label>静音级别（逗号分隔）</label><input id="tSilentLevels" value="debug,info" /></div>
          </div>
          <div class="row" style="margin-bottom:12px">
            <label class="inline-check"><input id="tIsDefault" type="checkbox" /> 设为全局默认目标（新项目不传 target 时直推此处）</label>
            <label class="inline-check"><input id="tEnabled" type="checkbox" checked /> 启用</label>
          </div>
          <button id="saveTargetBtn" class="primary">保存目标</button>
        </div>

        <div class="card">
          <h3>已配置的通知目标</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Slug</th><th>名称</th><th>Provider</th><th>配置摘要</th><th>状态</th><th>操作</th></tr></thead>
              <tbody id="targetsTable"></tbody>
            </table>
          </div>
        </div>
      </section>

      <!-- TAB: Keys -->
      <section id="tab-keys" class="hidden">
        <div class="card">
          <h3>签发新接入密钥 (API Key)</h3>
          <div class="grid-2">
            <div class="field"><label>名称（如 通用个人Key / billing-api）</label><input id="kName" placeholder="通用接入 Key" /></div>
            <div class="field"><label>默认项目名（可选，调用方省略 project 时自动补全）</label><input id="kDefaultProject" placeholder="留空由调用方传 project" /></div>
            <div class="field"><label>默认目标 Slug（可选，留空走全局默认目标）</label><input id="kDefaultTarget" placeholder="留空走全局默认" /></div>
            <div class="field"><label>允许访问目标（逗号分隔，* 表示不限）</label><input id="kAllowedTargets" value="*" /></div>
            <div class="field"><label>IP 白名单（可选，逗号分隔）</label><input id="kIpAllowlist" placeholder="留空不限制来源 IP" /></div>
            <div class="field"><label>独立限流覆盖（可选，每窗口最大请求数）</label><input id="kRateOverride" type="number" placeholder="留空使用全局限流" /></div>
          </div>
          <div class="row" style="margin-bottom:12px">
            <label class="inline-check"><input id="kAllowUrlPush" type="checkbox" /> 允许 URL 快捷推送（/v1/send/{key}，仅建议用于低敏快捷场景）</label>
          </div>
          <div class="row">
            <button id="createKeyBtn" class="primary">生成并签发 Key</button>
            <button id="cancelEditKeyBtn" class="hidden">取消编辑</button>
          </div>
        </div>

        <div class="card">
          <h3>已签发的 API Keys</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>名称 / 前缀</th><th>默认项目 / 目标</th><th>权限范围</th><th>特性</th><th>状态</th><th>操作</th></tr></thead>
              <tbody id="keysTable"></tbody>
            </table>
          </div>
        </div>
      </section>

      <!-- TAB: Routing Rules -->
      <section id="tab-rules" class="hidden">
        <div class="card">
          <h3>新增路由规则（按 priority 从小到大匹配）</h3>
          <div class="grid-2">
            <div class="field"><label>规则名称</label><input id="rName" placeholder="严重告警抄送紧急群" /></div>
            <div class="field"><label>优先级（越小越先匹配）</label><input id="rPriority" type="number" value="100" /></div>
            <div class="field"><label>匹配项目（支持前缀通配如 prod-*，留空匹配全部）</label><input id="rProject" placeholder="* 或 api-*" /></div>
            <div class="field"><label>匹配级别（逗号分隔，留空匹配全部）</label><input id="rLevels" placeholder="error,critical" /></div>
            <div class="field"><label>匹配标签（逗号分隔，需全部包含）</label><input id="rTags" placeholder="prod,alert" /></div>
            <div class="field"><label>路由目标 Slugs（逗号分隔，支持扇出多目标）</label><input id="rTargets" placeholder="default,ops-webhook" /></div>
          </div>
          <div class="row" style="margin-bottom:12px">
            <label class="inline-check"><input id="rStop" type="checkbox" checked /> 命中后停止匹配后续规则</label>
            <select id="rSilent" style="width:auto">
              <option value="">静音策略：继承目标/免打扰设置</option>
              <option value="true">强制静音</option>
              <option value="false">强制响铃</option>
            </select>
          </div>
          <div class="row">
            <button id="createRuleBtn" class="primary">添加规则</button>
            <button id="cancelEditRuleBtn" class="hidden">取消编辑</button>
          </div>
        </div>

        <div class="card">
          <h3>已配置路由规则</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>优先级</th><th>名称</th><th>匹配条件</th><th>目标扇出</th><th>操作</th></tr></thead>
              <tbody id="rulesTable"></tbody>
            </table>
          </div>
        </div>
      </section>

      <!-- TAB: Templates -->
      <section id="tab-templates" class="hidden">
        <div class="card">
          <h3>新增 / 更新消息模板（支持 <code>{{var}}</code> 与 <code>{{var|默认值}}</code>）</h3>
          <div class="grid-2">
            <div class="field"><label>模板 Slug（如 deploy_result）</label><input id="tplSlug" placeholder="deploy_result" /></div>
            <div class="field"><label>模板名称</label><input id="tplName" placeholder="部署结果通知" /></div>
            <div class="field">
              <label>默认级别</label>
              <select id="tplLevel">
                <option value="info">info</option>
                <option value="success">success</option>
                <option value="warning">warning</option>
                <option value="error">error</option>
                <option value="critical">critical</option>
                <option value="debug">debug</option>
              </select>
            </div>
            <div class="field"><label>标题模板</label><input id="tplTitle" placeholder="{{project}} 部署 {{status|完成}}" /></div>
          </div>
          <div class="field"><label>正文模板</label><textarea id="tplMessage" rows="3" placeholder="分支: {{branch|main}}&#10;提交: {{commit|unknown}}&#10;详情: {{detail|无}}"></textarea></div>
          <button id="saveTplBtn" class="primary">保存模板</button>
        </div>

        <div class="card">
          <h3>模板列表</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Slug</th><th>名称</th><th>默认级别</th><th>模板内容</th><th>操作</th></tr></thead>
              <tbody id="templatesTable"></tbody>
            </table>
          </div>
        </div>
      </section>

      <!-- TAB: Deliveries -->
      <section id="tab-deliveries" class="hidden">
        <div class="card">
          <div class="row" style="margin-bottom:12px">
            <input id="fProject" placeholder="筛选项目名" style="width:150px" />
            <input id="fTarget" placeholder="筛选目标 Slug" style="width:140px" />
            <input id="fKeyId" placeholder="筛选 Key ID" style="width:150px" />
            <select id="fLevel" style="width:120px">
              <option value="">全部级别</option>
              <option value="debug">debug</option>
              <option value="info">info</option>
              <option value="success">success</option>
              <option value="warning">warning</option>
              <option value="error">error</option>
              <option value="critical">critical</option>
            </select>
            <select id="fOutcome" style="width:130px">
              <option value="">全部结果</option>
              <option value="sent">sent</option>
              <option value="filtered">filtered</option>
              <option value="deduplicated">deduplicated</option>
              <option value="retrying">retrying</option>
              <option value="failed">failed</option>
            </select>
            <button id="filterLogsBtn" class="primary sm">查询</button>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>时间</th><th>项目</th><th>目标 / 渠道</th><th>级别</th><th>结果</th><th>重试 / 耗时</th><th>回执 / 错误</th></tr></thead>
              <tbody id="deliveriesTable"></tbody>
            </table>
          </div>
          <div class="row" style="justify-content:space-between;margin-top:12px">
            <span id="deliveriesPageInfo" class="muted">共 0 条</span>
            <div class="row">
              <button id="prevLogsBtn" class="sm">上一页</button>
              <button id="nextLogsBtn" class="sm">下一页</button>
            </div>
          </div>
        </div>
      </section>

      <!-- TAB: Quick Integrate -->
      <section id="tab-integrate" class="hidden">
        <div class="card">
          <h3>交互式接入代码生成器</h3>
          <p class="muted">配好默认目标后，新项目无需再提前绑定 channel，填好 Key 即可复制开跑。</p>
          <div class="grid-2">
            <div class="field"><label>API Key（可粘贴你刚签发的明文 Key）</label><input id="genKey" value="nh_your_api_key_here" /></div>
            <div class="field"><label>项目名称 (project)</label><input id="genProject" value="my-app" /></div>
            <div class="field"><label>目标 Slug（可选，留空自动走默认目标/路由规则）</label><input id="genTarget" placeholder="留空表示零绑定直推" /></div>
            <div class="field">
              <label>示例级别</label>
              <select id="genLevel">
                <option value="info">info</option>
                <option value="success">success</option>
                <option value="warning">warning</option>
                <option value="error">error</option>
                <option value="critical">critical</option>
              </select>
            </div>
          </div>
          <div class="tabs-bar" id="langTabs">
            <button class="sm active" data-lang="curl">cURL (JSON)</button>
            <button class="sm" data-lang="pipe">Shell 管道 (text/plain)</button>
            <button class="sm" data-lang="url">URL 快捷推</button>
            <button class="sm" data-lang="python">Python (零依赖)</button>
            <button class="sm" data-lang="node">Node.js / TS</button>
            <button class="sm" data-lang="go">Go</button>
            <button class="sm" data-lang="ps">PowerShell</button>
            <button class="sm" data-lang="ai">AI 接入提示词</button>
          </div>
          <pre id="codePreview"></pre>
          <div class="row" style="margin-top:10px">
            <button id="copyCodeBtn" class="primary sm">复制代码</button>
          </div>
        </div>
      </section>

      <!-- TAB: Settings -->
      <section id="tab-settings" class="hidden">
        <div class="card">
          <h3>全局限流与重试策略</h3>
          <div class="grid-2">
            <div class="field"><label>每窗口最大请求数 (limit)</label><input id="sLimit" type="number" /></div>
            <div class="field"><label>限流窗口秒数 (window_seconds)</label><input id="sWindow" type="number" /></div>
            <div class="field"><label>异步重试延迟序列（秒，逗号分隔，如 10,30,120）</label><input id="sRetryDelays" /></div>
            <div class="field" style="display:flex;flex-direction:column;justify-content:center;gap:8px">
              <label class="inline-check"><input id="sRetryEnabled" type="checkbox" /> 启用 Durable Object 异步失败重试</label>
              <label class="inline-check"><input id="sDedupSummary" type="checkbox" /> 去重窗口结束时发送告警折叠汇总</label>
            </div>
          </div>
        </div>

        <div class="card">
          <h3>夜间免打扰时段 (Quiet Hours)</h3>
          <div class="row" style="margin-bottom:12px">
            <label class="inline-check"><input id="sQhEnabled" type="checkbox" /> 启用免打扰（时段内自动静音）</label>
          </div>
          <div class="grid-2">
            <div class="field"><label>开始时间 (HH:MM)</label><input id="sQhStart" placeholder="23:00" /></div>
            <div class="field"><label>结束时间 (HH:MM)</label><input id="sQhEnd" placeholder="08:00" /></div>
            <div class="field"><label>时区偏移分钟（北京时间=480，UTC=0）</label><input id="sQhOffset" type="number" /></div>
            <div class="field"><label>穿透免打扰的紧急级别（逗号分隔）</label><input id="sQhBypass" placeholder="error,critical" /></div>
          </div>
          <button id="saveSettingsBtn" class="primary">保存全局设置</button>
        </div>
      </section>
    </main>
  </div>

  <div id="toast" class="toast hidden"></div>

  <script>
    (function () {
      const STORAGE_KEY = "notifyhub_master_token";
      let masterToken = sessionStorage.getItem(STORAGE_KEY) || "";
      let activeTab = "overview";
      let activeLang = "curl";
      const DELIVERIES_PAGE_SIZE = 20;
      let state = {
        overview: null,
        targets: [],
        keys: [],
        rules: [],
        templates: [],
        projects: [],
        deliveries: [],
        deliveriesTotal: 0,
        deliveriesOffset: 0,
        editingKeyId: null,
        editingRuleId: null,
        settings: null,
      };

      const $ = (id) => document.getElementById(id);

      function esc(s) {
        return String(s ?? "")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");
      }

      function toast(msg, isErr) {
        const el = $("toast");
        el.textContent = msg;
        el.className = "toast" + (isErr ? " err" : "");
        clearTimeout(el._t);
        el._t = setTimeout(() => el.classList.add("hidden"), 3000);
      }

      function splitCsv(val) {
        return String(val || "").split(",").map((s) => s.trim()).filter(Boolean);
      }

      async function api(path, opts = {}) {
        const headers = Object.assign({ Authorization: "Bearer " + masterToken }, opts.headers || {});
        if (opts.body && !headers["Content-Type"]) {
          headers["Content-Type"] = "application/json";
        }
        const res = await fetch(path, { method: opts.method || "GET", headers, body: opts.body });
        const data = await res.json().catch(() => ({ ok: false, error: "invalid_response" }));
        if (!res.ok || data.ok === false) {
          throw new Error(data.error || ("HTTP " + res.status));
        }
        return data;
      }

      function outcomeBadge(outcome) {
        if (outcome === "sent") return '<span class="badge ok">sent</span>';
        if (outcome === "failed") return '<span class="badge err">failed</span>';
        if (outcome === "retrying") return '<span class="badge warn">retrying</span>';
        return '<span class="badge info">' + esc(outcome) + '</span>';
      }

      function levelBadge(level) {
        const cls = level === "error" || level === "critical" ? "err" : level === "warning" ? "warn" : level === "success" ? "ok" : "info";
        return '<span class="badge ' + cls + '">' + esc(level) + '</span>';
      }

      function renderOverview() {
        const o = state.overview;
        if (!o) return;

        const d = o.deliveries_24h;
        $("kpiGrid").innerHTML = [
          { l: "24h 推送总量", v: d.total, s: "成功 " + d.sent + " / 失败 " + d.failed },
          { l: "24h 过滤 / 去重", v: d.filtered + d.deduplicated, s: "过滤 " + d.filtered + " · 去重 " + d.deduplicated },
          { l: "24h 平均耗时", v: d.avg_duration_ms + "ms", s: "重试中 " + d.retrying },
          { l: "活跃目标 / 密钥", v: o.counts.enabled_targets + " / " + o.counts.keys, s: "规则 " + o.counts.rules + " · 模板 " + o.counts.templates },
        ].map((k) => '<div class="kpi"><div class="kpi-label">' + k.l + '</div><div class="kpi-value">' + esc(k.v) + '</div><div class="kpi-sub">' + esc(k.s) + '</div></div>').join("");

        const trend = o.deliveries_7d_trend || [];
        const maxVal = Math.max(1, ...trend.map((x) => x.sent + x.failed + x.suppressed));
        const barW = 42;
        const svgW = Math.max(320, trend.length * 56 + 20);
        const bars = trend.map((item, idx) => {
          const x = 16 + idx * 56;
          const total = item.sent + item.failed + item.suppressed;
          const hSent = Math.round((item.sent / maxVal) * 110);
          const hFail = Math.round((item.failed / maxVal) * 110);
          const hSup = Math.round((item.suppressed / maxVal) * 110);
          const ySent = 128 - hSent;
          const ySup = ySent - hSup;
          const yFail = ySup - hFail;
          return '<g>' +
            '<rect x="' + x + '" y="' + ySent + '" width="' + barW + '" height="' + hSent + '" rx="3" fill="#22c55e"></rect>' +
            '<rect x="' + x + '" y="' + ySup + '" width="' + barW + '" height="' + hSup + '" rx="3" fill="#38bdf8"></rect>' +
            '<rect x="' + x + '" y="' + yFail + '" width="' + barW + '" height="' + hFail + '" rx="3" fill="#ef4444"></rect>' +
            '<text x="' + (x + barW / 2) + '" y="145" text-anchor="middle" fill="#8ea0c9" font-size="11">' + esc(item.day.slice(5)) + '</text>' +
            '<text x="' + (x + barW / 2) + '" y="' + Math.max(12, yFail - 4) + '" text-anchor="middle" fill="#e6ecff" font-size="10">' + total + '</text>' +
          '</g>';
        }).join("");
        $("trendChart").innerHTML = '<svg viewBox="0 0 ' + svgW + ' 155" style="width:100%;height:170px">' + bars + '</svg><div class="muted">绿=成功 · 蓝=过滤/去重 · 红=失败/重试</div>';

        const b = o.bindings;
        $("bindingsInfo").innerHTML =
          '<span class="badge ' + (b.db ? "ok" : "err") + '">D1 ' + (b.db ? "正常" : "缺失") + '</span>' +
          '<span class="badge ' + (b.durable_object ? "ok" : "err") + '">Durable Object ' + (b.durable_object ? "正常" : "缺失") + '</span>' +
          '<span class="badge ' + (b.bot_token_configured ? "ok" : "warn") + '">BOT_TOKEN ' + (b.bot_token_configured ? "已配置" : "未配置") + '</span>' +
          '<span class="badge info">Schema v' + esc(o.schema_version) + '</span>';

        if (!state.projects.length) {
          $("projectsList").innerHTML = '<p class="muted">暂未发现外部项目推送记录。新项目直接带 <code>project</code> 字段推送后会自动出现在此处。</p>';
        } else {
          $("projectsList").innerHTML = state.projects.slice(0, 12).map((p) =>
            '<div class="row" style="justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border)">' +
            '<div><code>' + esc(p.project) + '</code> ' + levelBadge(p.last_level) + '</div>' +
            '<div class="muted">共 ' + p.total_count + ' 次 · 目标 ' + esc(p.last_target || "-") + '</div>' +
            '</div>'
          ).join("");
        }

        const banner = $("onboardingBanner");
        if (o.counts.targets === 0) {
          banner.classList.remove("hidden");
          banner.innerHTML = '<strong>首次使用引导（1/2）：</strong>请先前往「通知目标」创建一个默认 Target（如填入你的 Telegram Chat ID 并勾选全局默认），之后所有新项目即可零绑定直推！';
        } else if (o.counts.keys === 0) {
          banner.classList.remove("hidden");
          banner.innerHTML = '<strong>首次使用引导（2/2）：</strong>目标已就绪！前往「接入密钥」生成你的第一个通用 API Key，然后即可在「快速接入代码」中一键复制调用。';
        } else {
          banner.classList.add("hidden");
        }
      }

      function renderTargets() {
        const rows = state.targets.map((t) => {
          const cfgText = t.provider === "telegram"
            ? "chat_id: " + esc(t.config.chat_id) + (t.config.thread_id ? " · topic #" + esc(t.config.thread_id) : "")
            : "url: " + esc(t.config.url) + (t.has_secret ? " · [HMAC已签名]" : "");
          return '<tr>' +
            '<td><code>' + esc(t.slug) + '</code>' + (t.is_default ? ' <span class="badge ok">默认</span>' : '') + '</td>' +
            '<td>' + esc(t.name) + '</td>' +
            '<td><span class="badge info">' + esc(t.provider) + '</span></td>' +
            '<td class="muted">' + cfgText + '<br/>允许: ' + esc(t.allowed_levels.join(",")) + '</td>' +
            '<td>' + (t.enabled ? '<span class="badge ok">启用</span>' : '<span class="badge warn">停用</span>') + '</td>' +
            '<td class="row">' +
              '<button class="sm" data-act="edit-target" data-slug="' + esc(t.slug) + '">编辑</button>' +
              '<button class="sm" data-act="test-target" data-slug="' + esc(t.slug) + '">一键测通</button>' +
              '<button class="sm danger" data-act="del-target" data-slug="' + esc(t.slug) + '">删除</button>' +
            '</td></tr>';
        }).join("");
        $("targetsTable").innerHTML = rows || '<tr><td colspan="6" class="muted">暂无通知目标</td></tr>';
      }

      function renderKeys() {
        const rows = state.keys.map((k) =>
          '<tr>' +
          '<td><strong>' + esc(k.name) + '</strong><br/><code>' + esc(k.key_prefix) + '…</code></td>' +
          '<td class="muted">项目: ' + esc(k.default_project || "由请求指定") + '<br/>目标: ' + esc(k.default_target || "全局默认") + '</td>' +
          '<td class="muted">' + esc(k.allowed_targets.join(", ")) + (k.ip_allowlist.length ? '<br/>IP: ' + esc(k.ip_allowlist.join(",")) : '') + '</td>' +
          '<td>' + (k.allow_url_push ? '<span class="badge warn">URL推开启</span>' : '<span class="badge">仅Header</span>') + '</td>' +
          '<td>' + (k.enabled ? '<span class="badge ok">正常</span>' : '<span class="badge err">已停用</span>') + '</td>' +
          '<td class="row">' +
            '<button class="sm" data-act="edit-key" data-id="' + esc(k.id) + '">编辑</button>' +
            '<button class="sm" data-act="toggle-key" data-id="' + esc(k.id) + '" data-enabled="' + (k.enabled ? "1" : "0") + '">' + (k.enabled ? "停用" : "启用") + '</button>' +
            '<button class="sm danger" data-act="del-key" data-id="' + esc(k.id) + '">吊销</button>' +
          '</td></tr>'
        ).join("");
        $("keysTable").innerHTML = rows || '<tr><td colspan="6" class="muted">暂无 API Key</td></tr>';
      }

      function renderRules() {
        const rows = state.rules.map((r) => {
          const cond = [
            "project=" + (r.match_project || "*"),
            "levels=" + (r.match_levels.length ? r.match_levels.join(",") : "*"),
            r.match_tags.length ? "tags=" + r.match_tags.join("+") : "",
          ].filter(Boolean).join(" · ");
          return '<tr>' +
            '<td><code>' + r.priority + '</code></td>' +
            '<td>' + esc(r.name) + (r.stop_on_match ? '' : ' <span class="badge info">继续匹配</span>') + '</td>' +
            '<td class="muted">' + esc(cond) + '</td>' +
            '<td><code>' + esc(r.target_slugs.join(", ")) + '</code></td>' +
            '<td class="row">' +
              '<button class="sm" data-act="edit-rule" data-id="' + esc(r.id) + '">编辑</button>' +
              '<button class="sm danger" data-act="del-rule" data-id="' + esc(r.id) + '">删除</button>' +
            '</td>' +
          '</tr>';
        }).join("");
        $("rulesTable").innerHTML = rows || '<tr><td colspan="5" class="muted">暂无自定义路由规则（未匹配时自动走默认目标）</td></tr>';
      }

      function renderTemplates() {
        const rows = state.templates.map((t) =>
          '<tr>' +
          '<td><code>' + esc(t.slug) + '</code></td>' +
          '<td>' + esc(t.name) + '</td>' +
          '<td>' + levelBadge(t.default_level) + '</td>' +
          '<td class="muted"><strong>' + esc(t.title_template) + '</strong><br/>' + esc(t.message_template) + '</td>' +
          '<td class="row">' +
            '<button class="sm" data-act="edit-tpl" data-slug="' + esc(t.slug) + '">编辑</button>' +
            '<button class="sm danger" data-act="del-tpl" data-slug="' + esc(t.slug) + '">删除</button>' +
          '</td>' +
          '</tr>'
        ).join("");
        $("templatesTable").innerHTML = rows || '<tr><td colspan="5" class="muted">暂无消息模板</td></tr>';
      }

      function renderDeliveries() {
        const rows = state.deliveries.map((d) =>
          '<tr>' +
          '<td class="muted">' + esc(new Date(d.created_at).toLocaleString()) + '</td>' +
          '<td><code>' + esc(d.project || "-") + '</code></td>' +
          '<td><code>' + esc(d.target_slug) + '</code> <span class="muted">(' + esc(d.provider) + ')</span></td>' +
          '<td>' + levelBadge(d.level) + '</td>' +
          '<td>' + outcomeBadge(d.outcome) + (d.fallback_plain ? ' <span class="badge warn">纯文本降级</span>' : '') + '</td>' +
          '<td class="muted">重试 ' + d.retry_count + ' · ' + d.duration_ms + 'ms</td>' +
          '<td class="muted">' + esc(d.external_message_id || d.error_code || "-") + '</td>' +
          '</tr>'
        ).join("");
        $("deliveriesTable").innerHTML = rows || '<tr><td colspan="7" class="muted">暂无投递记录</td></tr>';
        const startIdx = state.deliveriesTotal === 0 ? 0 : state.deliveriesOffset + 1;
        const endIdx = Math.min(state.deliveriesOffset + state.deliveries.length, state.deliveriesTotal);
        $("deliveriesPageInfo").textContent = "第 " + startIdx + "-" + endIdx + " 条 / 共 " + state.deliveriesTotal + " 条";
        $("prevLogsBtn").disabled = state.deliveriesOffset <= 0;
        $("nextLogsBtn").disabled = state.deliveriesOffset + DELIVERIES_PAGE_SIZE >= state.deliveriesTotal;
      }

      function renderSettings() {
        const s = state.settings;
        if (!s) return;
        $("sLimit").value = s.rate_limit.limit;
        $("sWindow").value = s.rate_limit.window_seconds;
        $("sRetryEnabled").checked = s.retry_policy.enabled;
        $("sRetryDelays").value = s.retry_policy.delays_seconds.join(",");
        $("sDedupSummary").checked = s.dedup_policy.emit_summary;
        $("sQhEnabled").checked = s.quiet_hours.enabled;
        $("sQhStart").value = s.quiet_hours.start;
        $("sQhEnd").value = s.quiet_hours.end;
        $("sQhOffset").value = s.quiet_hours.timezone_offset_minutes;
        $("sQhBypass").value = s.quiet_hours.bypass_levels.join(",");
      }

      function renderCodePreview() {
        const origin = location.origin;
        const key = $("genKey").value.trim() || "nh_your_api_key_here";
        const project = $("genProject").value.trim() || "my-app";
        const target = $("genTarget").value.trim();
        const level = $("genLevel").value;
        const payload = { project, level, title: "任务执行完成", message: "所有步骤已正常结束" };
        if (target) payload.target = target;
        const jsonBody = JSON.stringify(payload, null, 2);
        const compactJson = JSON.stringify(payload);

        const NL = String.fromCharCode(10);
        const BT = String.fromCharCode(96);
        const BS = String.fromCharCode(92);
        const SQ = String.fromCharCode(39);

        let out = "";
        if (activeLang === "curl") {
          out = [
            'curl -X POST "' + origin + '/v1/notify" ' + BS,
            '  -H "Authorization: Bearer ' + key + '" ' + BS,
            '  -H "Content-Type: application/json" ' + BS,
            '  -d ' + SQ + compactJson + SQ,
          ].join(NL);
        } else if (activeLang === "pipe") {
          const qs = '?project=' + encodeURIComponent(project) + '&level=' + encodeURIComponent(level) + (target ? '&target=' + encodeURIComponent(target) : '');
          out = [
            'echo "数据库备份完成，耗时 12s" | curl -X POST "' + origin + '/v1/notify' + qs + '" ' + BS,
            '  -H "Authorization: Bearer ' + key + '" ' + BS,
            '  -H "Content-Type: text/plain" ' + BS,
            '  --data-binary @-',
          ].join(NL);
        } else if (activeLang === "url") {
          const urlQs = '?project=' + encodeURIComponent(project) + '&level=' + encodeURIComponent(level) + (target ? '&target=' + encodeURIComponent(target) : '') + '&title=Hello&message=QuickPush';
          out = [
            '# 需在 API Key 上开启「允许 URL 快捷推送」开关',
            'curl "' + origin + '/v1/send/' + key + urlQs + '"',
          ].join(NL);
        } else if (activeLang === "python") {
          out = [
            'import json, urllib.request',
            '',
            'def notify(message, title="任务通知", level="' + level + '", project="' + project + '"):',
            '    payload = {"project": project, "level": level, "title": title, "message": message' + (target ? ', "target": "' + target + '"' : '') + '}',
            '    req = urllib.request.Request(',
            '        "' + origin + '/v1/notify",',
            '        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),',
            '        headers={"Authorization": "Bearer ' + key + '", "Content-Type": "application/json"},',
            '        method="POST",',
            '    )',
            '    with urllib.request.urlopen(req, timeout=5) as resp:',
            '        return json.loads(resp.read().decode("utf-8"))',
            '',
            'notify("每日同步完成")',
          ].join(NL);
        } else if (activeLang === "node") {
          out = [
            'await fetch("' + origin + '/v1/notify", {',
            '  method: "POST",',
            '  headers: {',
            '    "Authorization": "Bearer ' + key + '",',
            '    "Content-Type": "application/json",',
            '  },',
            '  body: JSON.stringify(' + jsonBody + '),',
            '});',
          ].join(NL);
        } else if (activeLang === "go") {
          out = [
            'req, _ := http.NewRequest("POST", "' + origin + '/v1/notify", bytes.NewBufferString(' + BT + compactJson + BT + '))',
            'req.Header.Set("Authorization", "Bearer ' + key + '")',
            'req.Header.Set("Content-Type", "application/json")',
            'resp, err := (&http.Client{Timeout: 5 * time.Second}).Do(req)',
          ].join(NL);
        } else if (activeLang === "ps") {
          out = [
            '$headers = @{ Authorization = "Bearer ' + key + '"; "Content-Type" = "application/json; charset=UTF-8" }',
            '$body = ' + SQ + compactJson + SQ,
            '$bodyBytes = [System.Text.Encoding]::UTF8.GetBytes($body)',
            'Invoke-RestMethod -Uri "' + origin + '/v1/notify" -Method Post -Headers $headers -Body $bodyBytes',
          ].join(NL);
        } else if (activeLang === "ai") {
          out = [
            '请为当前项目封装一个轻量的 NotifyHub 通知模块：',
            '- 接口地址：POST ' + origin + '/v1/notify',
            '- 鉴权头：Authorization: Bearer <从环境变量 NOTIFYHUB_TOKEN 读取>',
            '- JSON 体：{ "project": "' + project + '", "level": "info|success|warning|error|critical", "title": "...", "message": "...", "dedup_key": "可选防抖键", "metadata": {} }',
            '- 要求：5 秒超时，通知发送失败时记录警告日志但绝不阻断主业务流程。',
          ].join(NL);
        }
        $("codePreview").textContent = out;
      }

      async function loadAll(preloadedOverview) {
        const ov = preloadedOverview || await api("/v1/admin/overview");
        const [tg, ky, rl, tp, pj, dl, st] = await Promise.all([
          api("/v1/admin/targets"),
          api("/v1/admin/keys"),
          api("/v1/admin/rules"),
          api("/v1/admin/templates"),
          api("/v1/admin/projects"),
          api("/v1/admin/deliveries?limit=" + DELIVERIES_PAGE_SIZE + "&offset=" + state.deliveriesOffset),
          api("/v1/admin/settings"),
        ]);
        state.overview = ov;
        state.targets = tg.items || [];
        state.keys = ky.items || [];
        state.rules = rl.items || [];
        state.templates = tp.items || [];
        state.projects = pj.items || [];
        state.deliveries = dl.items || [];
        state.deliveriesTotal = dl.total || 0;
        state.settings = st.settings;

        renderOverview();
        renderTargets();
        renderKeys();
        renderRules();
        renderTemplates();
        renderDeliveries();
        renderSettings();
        renderCodePreview();
      }

      async function loadDeliveriesFiltered(resetOffset) {
        if (resetOffset) {
          state.deliveriesOffset = 0;
        }
        const qs = new URLSearchParams({
          limit: String(DELIVERIES_PAGE_SIZE),
          offset: String(state.deliveriesOffset),
        });
        if ($("fProject").value.trim()) qs.set("project", $("fProject").value.trim());
        if ($("fTarget").value.trim()) qs.set("target", $("fTarget").value.trim());
        if ($("fKeyId").value.trim()) qs.set("key_id", $("fKeyId").value.trim());
        if ($("fLevel").value) qs.set("level", $("fLevel").value);
        if ($("fOutcome").value) qs.set("outcome", $("fOutcome").value);
        const res = await api("/v1/admin/deliveries?" + qs.toString());
        state.deliveries = res.items || [];
        state.deliveriesTotal = res.total || 0;
        renderDeliveries();
      }

      function switchTab(tab) {
        activeTab = tab;
        const titles = {
          overview: "概览与健康",
          targets: "通知目标 (Targets)",
          keys: "接入密钥 (API Keys)",
          rules: "智能路由 (Routing Rules)",
          templates: "消息模板 (Templates)",
          deliveries: "投递日志 (Deliveries)",
          integrate: "快速接入代码",
          settings: "系统设置",
        };
        $("pageTitle").textContent = titles[tab] || tab;
        document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
        document.querySelectorAll("main section").forEach((s) => s.classList.toggle("hidden", s.id !== "tab-" + tab));
      }

      async function tryLogin(token) {
        masterToken = token.trim();
        if (!masterToken) {
          $("loginError").textContent = "请输入 MASTER_TOKEN";
          return;
        }
        try {
          // Verify token with a single request first so typos never multiply brute-force penalties
          const ov = await api("/v1/admin/overview");
          sessionStorage.setItem(STORAGE_KEY, masterToken);
          $("loginError").textContent = "";
          $("loginView").classList.add("hidden");
          $("appView").classList.remove("hidden");
          await loadAll(ov);
        } catch (err) {
          masterToken = "";
          sessionStorage.removeItem(STORAGE_KEY);
          $("loginError").textContent = "登录失败：" + err.message;
        }
      }

      $("loginBtn").addEventListener("click", () => tryLogin($("tokenInput").value));
      $("tokenInput").addEventListener("keydown", (e) => { if (e.key === "Enter") tryLogin($("tokenInput").value); });
      $("logoutBtn").addEventListener("click", () => {
        masterToken = "";
        sessionStorage.removeItem(STORAGE_KEY);
        $("appView").classList.add("hidden");
        $("loginView").classList.remove("hidden");
        $("tokenInput").value = "";
      });
      $("refreshBtn").addEventListener("click", () => loadAll().then(() => toast("已刷新")).catch((e) => toast(e.message, true)));

      document.querySelectorAll(".nav-btn").forEach((btn) => {
        btn.addEventListener("click", () => switchTab(btn.dataset.tab));
      });

      function syncTargetProviderFields() {
        const isTg = $("tProvider").value === "telegram";
        $("tgFields").classList.toggle("hidden", !isTg);
        $("whFields").classList.toggle("hidden", isTg);
      }

      $("tProvider").addEventListener("change", syncTargetProviderFields);

      $("saveTargetBtn").addEventListener("click", async () => {
        try {
          const provider = $("tProvider").value;
          let config;
          if (provider === "telegram") {
            config = { chat_id: $("tChatId").value.trim(), thread_id: $("tThreadId").value ? Number($("tThreadId").value) : undefined };
          } else {
            let parsedHeaders;
            const rawHeaders = $("tWhHeaders").value.trim();
            if (rawHeaders) {
              parsedHeaders = JSON.parse(rawHeaders);
            }
            config = {
              url: $("tWhUrl").value.trim(),
              method: $("tWhMethod").value || "POST",
              headers: parsedHeaders,
              secret: $("tWhSecret").value.trim() || undefined,
            };
          }
          await api("/v1/admin/targets", {
            method: "POST",
            body: JSON.stringify({
              slug: $("tSlug").value.trim(),
              name: $("tName").value.trim(),
              provider,
              config,
              allowed_levels: splitCsv($("tAllowedLevels").value),
              silent_levels: splitCsv($("tSilentLevels").value),
              default_dedup_ttl: Number($("tDedup").value || 0),
              is_default: $("tIsDefault").checked,
              enabled: $("tEnabled").checked,
            }),
          });
          $("tWhSecret").value = "";
          toast("目标保存成功");
          await loadAll();
        } catch (err) { toast(err.message, true); }
      });

      $("targetsTable").addEventListener("click", async (e) => {
        const btn = e.target.closest("button");
        if (!btn) return;
        const slug = btn.dataset.slug;
        try {
          if (btn.dataset.act === "edit-target") {
            const t = state.targets.find((item) => item.slug === slug);
            if (!t) return;
            $("tSlug").value = t.slug;
            $("tName").value = t.name;
            $("tProvider").value = t.provider;
            syncTargetProviderFields();
            if (t.provider === "telegram") {
              $("tChatId").value = t.config.chat_id || "";
              $("tThreadId").value = t.config.thread_id || "";
            } else {
              $("tWhUrl").value = t.config.url || "";
              $("tWhMethod").value = t.config.method || "POST";
              $("tWhHeaders").value = t.config.headers ? JSON.stringify(t.config.headers) : "";
              $("tWhSecret").value = "";
            }
            $("tAllowedLevels").value = (t.allowed_levels || []).join(",");
            $("tSilentLevels").value = (t.silent_levels || []).join(",");
            $("tDedup").value = String(t.default_dedup_ttl || 0);
            $("tIsDefault").checked = !!t.is_default;
            $("tEnabled").checked = !!t.enabled;
            window.scrollTo({ top: 0, behavior: "smooth" });
            toast("已载入目标 " + slug + " 到表单");
          } else if (btn.dataset.act === "test-target") {
            const res = await api("/v1/admin/targets/" + encodeURIComponent(slug) + "/test", { method: "POST" });
            toast("测试发送成功！回执: " + (res.message_id || "ok"));
            await loadAll();
          } else if (btn.dataset.act === "del-target") {
            if (!confirm("确认删除目标 " + slug + " ?")) return;
            await api("/v1/admin/targets/" + encodeURIComponent(slug), { method: "DELETE" });
            toast("目标已删除");
            await loadAll();
          }
        } catch (err) { toast(err.message, true); }
      });

      function resetKeyForm() {
        state.editingKeyId = null;
        $("kName").value = "";
        $("kDefaultProject").value = "";
        $("kDefaultTarget").value = "";
        $("kAllowedTargets").value = "*";
        $("kIpAllowlist").value = "";
        $("kRateOverride").value = "";
        $("kAllowUrlPush").checked = false;
        $("createKeyBtn").textContent = "生成并签发 Key";
        $("cancelEditKeyBtn").classList.add("hidden");
      }

      $("cancelEditKeyBtn").addEventListener("click", resetKeyForm);

      $("createKeyBtn").addEventListener("click", async () => {
        try {
          if (state.editingKeyId) {
            await api("/v1/admin/keys/" + encodeURIComponent(state.editingKeyId), {
              method: "PATCH",
              body: JSON.stringify({
                name: $("kName").value.trim(),
                default_project: $("kDefaultProject").value.trim() || null,
                default_target: $("kDefaultTarget").value.trim() || null,
                allowed_targets: splitCsv($("kAllowedTargets").value),
                ip_allowlist: splitCsv($("kIpAllowlist").value),
                allow_url_push: $("kAllowUrlPush").checked,
                rate_limit_override: $("kRateOverride").value ? Number($("kRateOverride").value) : null,
              }),
            });
            resetKeyForm();
            toast("Key 配置已更新");
            await loadAll();
            return;
          }
          const res = await api("/v1/admin/keys", {
            method: "POST",
            body: JSON.stringify({
              name: $("kName").value.trim(),
              default_project: $("kDefaultProject").value.trim() || undefined,
              default_target: $("kDefaultTarget").value.trim() || undefined,
              allowed_targets: splitCsv($("kAllowedTargets").value),
              ip_allowlist: splitCsv($("kIpAllowlist").value),
              allow_url_push: $("kAllowUrlPush").checked,
              rate_limit_override: $("kRateOverride").value ? Number($("kRateOverride").value) : undefined,
            }),
          });
          const keyVal = res.plaintext_key;
          const dsn = location.origin.replace("://", "://" + keyVal + "@") + "/v1/notify" + (res.key.default_project ? "?project=" + encodeURIComponent(res.key.default_project) : "");
          $("newKeyBanner").classList.remove("hidden");
          $("newKeyBanner").innerHTML =
            '<strong>🎉 新 API Key 已签发（明文仅展示这一次，请立即妥善保存）：</strong>' +
            '<pre>' + esc(keyVal) + '</pre>' +
            '<div class="muted" style="margin-top:6px">单行 DSN：<code>' + esc(dsn) + '</code></div>';
          $("genKey").value = keyVal;
          renderCodePreview();
          resetKeyForm();
          toast("Key 签发成功");
          await loadAll();
        } catch (err) { toast(err.message, true); }
      });

      $("keysTable").addEventListener("click", async (e) => {
        const btn = e.target.closest("button");
        if (!btn) return;
        const id = btn.dataset.id;
        try {
          if (btn.dataset.act === "edit-key") {
            const k = state.keys.find((item) => item.id === id);
            if (!k) return;
            state.editingKeyId = k.id;
            $("kName").value = k.name;
            $("kDefaultProject").value = k.default_project || "";
            $("kDefaultTarget").value = k.default_target || "";
            $("kAllowedTargets").value = (k.allowed_targets || ["*"]).join(",");
            $("kIpAllowlist").value = (k.ip_allowlist || []).join(",");
            $("kRateOverride").value = k.rate_limit_override || "";
            $("kAllowUrlPush").checked = !!k.allow_url_push;
            $("createKeyBtn").textContent = "保存 Key 修改";
            $("cancelEditKeyBtn").classList.remove("hidden");
            window.scrollTo({ top: 0, behavior: "smooth" });
          } else if (btn.dataset.act === "toggle-key") {
            const nextEnabled = btn.dataset.enabled !== "1";
            await api("/v1/admin/keys/" + encodeURIComponent(id), {
              method: "PATCH",
              body: JSON.stringify({ enabled: nextEnabled }),
            });
            toast(nextEnabled ? "Key 已启用" : "Key 已停用");
            await loadAll();
          } else if (btn.dataset.act === "del-key") {
            if (!confirm("确认彻底吊销此 API Key？")) return;
            await api("/v1/admin/keys/" + encodeURIComponent(id), { method: "DELETE" });
            if (state.editingKeyId === id) resetKeyForm();
            toast("Key 已吊销");
            await loadAll();
          }
        } catch (err) { toast(err.message, true); }
      });

      function resetRuleForm() {
        state.editingRuleId = null;
        $("rName").value = "";
        $("rPriority").value = "100";
        $("rProject").value = "";
        $("rLevels").value = "";
        $("rTags").value = "";
        $("rTargets").value = "";
        $("rSilent").value = "";
        $("rStop").checked = true;
        $("createRuleBtn").textContent = "添加规则";
        $("cancelEditRuleBtn").classList.add("hidden");
      }

      $("cancelEditRuleBtn").addEventListener("click", resetRuleForm);

      $("createRuleBtn").addEventListener("click", async () => {
        try {
          const silentVal = $("rSilent").value;
          const body = JSON.stringify({
            name: $("rName").value.trim(),
            priority: Number($("rPriority").value || 100),
            match_project: $("rProject").value.trim() || null,
            match_levels: splitCsv($("rLevels").value),
            match_tags: splitCsv($("rTags").value),
            target_slugs: splitCsv($("rTargets").value),
            force_silent: silentVal === "" ? null : silentVal === "true",
            stop_on_match: $("rStop").checked,
          });
          if (state.editingRuleId) {
            await api("/v1/admin/rules/" + encodeURIComponent(state.editingRuleId), { method: "PUT", body });
            resetRuleForm();
            toast("路由规则已更新");
          } else {
            await api("/v1/admin/rules", { method: "POST", body });
            resetRuleForm();
            toast("路由规则已添加");
          }
          await loadAll();
        } catch (err) { toast(err.message, true); }
      });

      $("rulesTable").addEventListener("click", async (e) => {
        const btn = e.target.closest("button");
        if (!btn) return;
        const id = btn.dataset.id;
        try {
          if (btn.dataset.act === "edit-rule") {
            const r = state.rules.find((item) => item.id === id);
            if (!r) return;
            state.editingRuleId = r.id;
            $("rName").value = r.name;
            $("rPriority").value = String(r.priority);
            $("rProject").value = r.match_project || "";
            $("rLevels").value = (r.match_levels || []).join(",");
            $("rTags").value = (r.match_tags || []).join(",");
            $("rTargets").value = (r.target_slugs || []).join(",");
            $("rSilent").value = r.force_silent === undefined ? "" : String(r.force_silent);
            $("rStop").checked = !!r.stop_on_match;
            $("createRuleBtn").textContent = "保存规则修改";
            $("cancelEditRuleBtn").classList.remove("hidden");
            window.scrollTo({ top: 0, behavior: "smooth" });
          } else if (btn.dataset.act === "del-rule") {
            await api("/v1/admin/rules/" + encodeURIComponent(id), { method: "DELETE" });
            if (state.editingRuleId === id) resetRuleForm();
            toast("规则已删除");
            await loadAll();
          }
        } catch (err) { toast(err.message, true); }
      });

      $("saveTplBtn").addEventListener("click", async () => {
        try {
          await api("/v1/admin/templates", {
            method: "POST",
            body: JSON.stringify({
              slug: $("tplSlug").value.trim(),
              name: $("tplName").value.trim(),
              default_level: $("tplLevel").value,
              title_template: $("tplTitle").value,
              message_template: $("tplMessage").value,
            }),
          });
          toast("模板已保存");
          await loadAll();
        } catch (err) { toast(err.message, true); }
      });

      $("templatesTable").addEventListener("click", async (e) => {
        const btn = e.target.closest("button");
        if (!btn) return;
        const slug = btn.dataset.slug;
        try {
          if (btn.dataset.act === "edit-tpl") {
            const t = state.templates.find((item) => item.slug === slug);
            if (!t) return;
            $("tplSlug").value = t.slug;
            $("tplName").value = t.name;
            $("tplLevel").value = t.default_level;
            $("tplTitle").value = t.title_template;
            $("tplMessage").value = t.message_template;
            window.scrollTo({ top: 0, behavior: "smooth" });
            toast("已载入模板 " + slug + " 到表单");
          } else if (btn.dataset.act === "del-tpl") {
            await api("/v1/admin/templates/" + encodeURIComponent(slug), { method: "DELETE" });
            toast("模板已删除");
            await loadAll();
          }
        } catch (err) { toast(err.message, true); }
      });

      $("filterLogsBtn").addEventListener("click", () => loadDeliveriesFiltered(true).catch((e) => toast(e.message, true)));
      $("prevLogsBtn").addEventListener("click", () => {
        state.deliveriesOffset = Math.max(0, state.deliveriesOffset - DELIVERIES_PAGE_SIZE);
        loadDeliveriesFiltered(false).catch((e) => toast(e.message, true));
      });
      $("nextLogsBtn").addEventListener("click", () => {
        if (state.deliveriesOffset + DELIVERIES_PAGE_SIZE < state.deliveriesTotal) {
          state.deliveriesOffset += DELIVERIES_PAGE_SIZE;
          loadDeliveriesFiltered(false).catch((e) => toast(e.message, true));
        }
      });

      $("langTabs").addEventListener("click", (e) => {
        const btn = e.target.closest("button");
        if (!btn || !btn.dataset.lang) return;
        activeLang = btn.dataset.lang;
        $("langTabs").querySelectorAll("button").forEach((b) => b.classList.toggle("active", b === btn));
        renderCodePreview();
      });
      ["genKey", "genProject", "genTarget", "genLevel"].forEach((id) => {
        $(id).addEventListener("input", renderCodePreview);
        $(id).addEventListener("change", renderCodePreview);
      });
      $("copyCodeBtn").addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText($("codePreview").textContent || "");
          toast("代码已复制到剪贴板");
        } catch { toast("复制失败，请手动选中复制", true); }
      });

      $("saveSettingsBtn").addEventListener("click", async () => {
        try {
          await api("/v1/admin/settings", {
            method: "PUT",
            body: JSON.stringify({
              rate_limit: { limit: Number($("sLimit").value), window_seconds: Number($("sWindow").value) },
              retry_policy: { enabled: $("sRetryEnabled").checked, delays_seconds: splitCsv($("sRetryDelays").value).map(Number) },
              dedup_policy: { emit_summary: $("sDedupSummary").checked },
              quiet_hours: {
                enabled: $("sQhEnabled").checked,
                start: $("sQhStart").value.trim(),
                end: $("sQhEnd").value.trim(),
                timezone_offset_minutes: Number($("sQhOffset").value),
                bypass_levels: splitCsv($("sQhBypass").value),
              },
            }),
          });
          toast("全局设置已保存");
          await loadAll();
        } catch (err) { toast(err.message, true); }
      });

      if (masterToken) {
        tryLogin(masterToken);
      }
    })();
  </script>
</body>
</html>`;
}
