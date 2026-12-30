import { API_VERSION } from "./version";

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderAdminUiHtml(version: string): string {
  const safeVersion = escapeAttr(version);
  const safeApiVersion = escapeAttr(API_VERSION);

  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NotifyHub Console · v${safeVersion}</title>
  <style>
    :root, [data-theme="dark"] {
      --bg: #09090b;
      --bg-subtle: #0e0e12;
      --surface: #121217;
      --surface-2: #18181f;
      --surface-hover: #1f1f29;
      --border: rgba(255, 255, 255, 0.08);
      --border-strong: rgba(255, 255, 255, 0.14);
      --text: #f4f4f5;
      --text-2: #d4d4d8;
      --muted: #8b8b99;
      --accent: #6366f1;
      --accent-hover: #4f46e5;
      --accent-soft: rgba(99, 102, 241, 0.14);
      --ok: #10b981;
      --ok-soft: rgba(16, 185, 129, 0.14);
      --warn: #f59e0b;
      --warn-soft: rgba(245, 158, 11, 0.14);
      --err: #ef4444;
      --err-soft: rgba(239, 68, 68, 0.14);
      --info: #38bdf8;
      --info-soft: rgba(56, 189, 248, 0.14);
      --shadow: 0 24px 64px rgba(0, 0, 0, 0.55);
      --input-bg: #0b0b0f;
      --code-bg: #09090d;
      --grid-dot: rgba(255, 255, 255, 0.055);
      --glow-1: rgba(99, 102, 241, 0.22);
      --glow-2: rgba(16, 185, 129, 0.12);
    }
    [data-theme="light"] {
      --bg: #f6f7f9;
      --bg-subtle: #eef0f4;
      --surface: #ffffff;
      --surface-2: #f8f9fb;
      --surface-hover: #f1f3f7;
      --border: rgba(15, 23, 42, 0.09);
      --border-strong: rgba(15, 23, 42, 0.18);
      --text: #0f172a;
      --text-2: #334155;
      --muted: #64748b;
      --accent: #4f46e5;
      --accent-hover: #4338ca;
      --accent-soft: rgba(79, 70, 229, 0.1);
      --ok: #059669;
      --ok-soft: rgba(5, 150, 105, 0.1);
      --warn: #d97706;
      --warn-soft: rgba(217, 119, 6, 0.12);
      --err: #dc2626;
      --err-soft: rgba(220, 38, 38, 0.1);
      --info: #0284c7;
      --info-soft: rgba(2, 132, 199, 0.1);
      --shadow: 0 20px 50px rgba(15, 23, 42, 0.12);
      --input-bg: #ffffff;
      --code-bg: #0f172a;
      --grid-dot: rgba(15, 23, 42, 0.07);
      --glow-1: rgba(79, 70, 229, 0.14);
      --glow-2: rgba(16, 185, 129, 0.1);
    }
    * { box-sizing: border-box; }
    html, body { height: 100%; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, "PingFang SC", "Microsoft YaHei", sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    .mono, code, pre {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .hidden { display: none !important; }
    button {
      font: inherit;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      border: 1px solid var(--border-strong);
      background: var(--surface-2);
      color: var(--text);
      border-radius: 9px;
      padding: 8px 14px;
      font-size: 13.5px;
      font-weight: 500;
      transition: all 0.15s ease;
    }
    button:hover:not(:disabled) {
      background: var(--surface-hover);
      border-color: var(--accent);
    }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    button.primary {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
      font-weight: 600;
      box-shadow: 0 4px 14px rgba(99, 102, 241, 0.28);
    }
    button.primary:hover:not(:disabled) {
      background: var(--accent-hover);
      border-color: var(--accent-hover);
    }
    button.ghost {
      background: transparent;
      border-color: transparent;
      color: var(--muted);
    }
    button.ghost:hover:not(:disabled) {
      background: var(--surface-hover);
      border-color: transparent;
      color: var(--text);
    }
    button.danger {
      background: var(--err-soft);
      border-color: rgba(239, 68, 68, 0.35);
      color: var(--err);
    }
    button.danger:hover:not(:disabled) {
      background: rgba(239, 68, 68, 0.22);
      border-color: var(--err);
    }
    button.sm { padding: 5px 10px; font-size: 12.5px; border-radius: 7px; }
    button.icon-btn { padding: 6px; width: 32px; height: 32px; }
    input, select, textarea {
      width: 100%;
      font: inherit;
      font-size: 13.5px;
      color: var(--text);
      background: var(--input-bg);
      border: 1px solid var(--border-strong);
      border-radius: 9px;
      padding: 9px 12px;
      outline: none;
      transition: border-color 0.15s, box-shadow 0.15s;
    }
    input:focus, select:focus, textarea:focus {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }
    textarea { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; resize: vertical; }
    pre {
      background: var(--code-bg);
      color: #e4e4e7;
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 14px;
      overflow-x: auto;
      font-size: 12.5px;
      margin: 8px 0 0;
      white-space: pre-wrap;
      word-break: break-all;
    }
    .svg-icon { width: 16px; height: 16px; flex-shrink: 0; }

    /* Auth Screen */
    .auth-screen {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      position: relative;
      overflow: hidden;
      background-image:
        radial-gradient(circle at 20% 20%, var(--glow-1), transparent 45%),
        radial-gradient(circle at 80% 80%, var(--glow-2), transparent 45%),
        radial-gradient(var(--grid-dot) 1px, transparent 1px);
      background-size: 100% 100%, 100% 100%, 24px 24px;
    }
    .auth-card {
      width: 100%;
      max-width: 430px;
      background: var(--surface);
      border: 1px solid var(--border-strong);
      border-radius: 18px;
      padding: 32px;
      box-shadow: var(--shadow);
      position: relative;
      z-index: 1;
    }
    .auth-brand {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 20px;
    }
    .logo-mark {
      width: 40px;
      height: 40px;
      border-radius: 12px;
      background: linear-gradient(135deg, #6366f1, #10b981);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      box-shadow: 0 8px 20px rgba(99, 102, 241, 0.32);
      flex-shrink: 0;
    }
    .auth-title { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
    .auth-sub { margin: 4px 0 0; font-size: 13px; color: var(--muted); }
    .field { margin-bottom: 14px; }
    .field label {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 12.5px;
      font-weight: 500;
      color: var(--text-2);
      margin-bottom: 6px;
    }
    .pwd-wrap { position: relative; }
    .pwd-wrap input { padding-right: 40px; }
    .pwd-eye {
      position: absolute;
      right: 6px;
      top: 50%;
      transform: translateY(-50%);
      background: transparent;
      border: none;
      color: var(--muted);
      padding: 4px;
      width: 28px;
      height: 28px;
    }
    .pwd-eye:hover { background: transparent; color: var(--text); }
    .strength-bar {
      height: 4px;
      border-radius: 99px;
      background: var(--border);
      margin-top: 6px;
      overflow: hidden;
    }
    .strength-fill { height: 100%; width: 0%; transition: width 0.2s, background 0.2s; }
    .alert {
      border-radius: 10px;
      padding: 10px 12px;
      font-size: 12.5px;
      margin-bottom: 14px;
      border: 1px solid var(--border);
    }
    .alert.err { background: var(--err-soft); border-color: rgba(239, 68, 68, 0.35); color: var(--err); }
    .alert.ok { background: var(--ok-soft); border-color: rgba(16, 185, 129, 0.35); color: var(--ok); }
    .alert.info { background: var(--accent-soft); border-color: rgba(99, 102, 241, 0.35); color: var(--text); }
    .auth-foot {
      margin-top: 18px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 12px;
      color: var(--muted);
    }
    .link-btn {
      background: none;
      border: none;
      padding: 0;
      color: var(--accent);
      font-size: 12.5px;
      font-weight: 500;
    }
    .link-btn:hover { background: none; text-decoration: underline; }

    /* App Shell */
    .shell { display: flex; min-height: 100vh; }
    .sidebar {
      width: 248px;
      background: var(--surface);
      border-right: 1px solid var(--border);
      padding: 18px 14px;
      display: flex;
      flex-direction: column;
      flex-shrink: 0;
      position: sticky;
      top: 0;
      height: 100vh;
    }
    .sb-brand {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 4px 8px 16px;
      border-bottom: 1px solid var(--border);
      margin-bottom: 12px;
    }
    .sb-brand .logo-mark { width: 32px; height: 32px; border-radius: 9px; }
    .sb-title { font-size: 15.5px; font-weight: 700; letter-spacing: -0.02em; }
    .sb-ver { font-size: 11px; color: var(--muted); }
    .nav-group {
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
      padding: 10px 10px 4px;
    }
    .nav-btn {
      width: 100%;
      justify-content: flex-start;
      background: transparent;
      border: 1px solid transparent;
      padding: 8px 10px;
      font-size: 13.5px;
      color: var(--muted);
      border-radius: 8px;
      margin-bottom: 2px;
    }
    .nav-btn:hover { background: var(--surface-hover); color: var(--text); border-color: transparent; }
    .nav-btn.active {
      background: var(--accent-soft);
      color: var(--text);
      border-color: rgba(99, 102, 241, 0.28);
      font-weight: 600;
    }
    .nav-btn.active .svg-icon { color: var(--accent); }
    .sb-foot {
      margin-top: auto;
      padding-top: 12px;
      border-top: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .user-chip {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px;
      border-radius: 10px;
      background: var(--surface-2);
      border: 1px solid var(--border);
    }
    .avatar {
      width: 30px;
      height: 30px;
      border-radius: 8px;
      background: var(--accent-soft);
      color: var(--accent);
      font-weight: 700;
      font-size: 13px;
      display: flex;
      align-items: center;
      justify-content: center;
      text-transform: uppercase;
    }
    .user-name { font-size: 13px; font-weight: 600; line-height: 1.2; }
    .user-role { font-size: 11px; color: var(--muted); }

    .workspace { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .header {
      position: sticky;
      top: 0;
      z-index: 20;
      background: color-mix(in srgb, var(--bg) 82%, transparent);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
      padding: 14px 28px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .header h1 { margin: 0; font-size: 18px; font-weight: 700; letter-spacing: -0.02em; }
    .header-sub { font-size: 12.5px; color: var(--muted); margin-top: 1px; }
    .content { padding: 24px 28px 40px; max-width: 1260px; width: 100%; }

    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 20px;
      margin-bottom: 16px;
    }
    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 14px;
      flex-wrap: wrap;
    }
    .card-head h3 { margin: 0; font-size: 15px; font-weight: 600; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 14px;
      margin-bottom: 16px;
    }
    .kpi {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .kpi-top { display: flex; justify-content: space-between; align-items: center; }
    .kpi-label { font-size: 12.5px; color: var(--muted); font-weight: 500; }
    .kpi-val { font-size: 28px; font-weight: 700; letter-spacing: -0.03em; line-height: 1.1; }
    .kpi-sub { font-size: 12px; color: var(--muted); }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }
    .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .inline-check { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer; color: var(--text-2); }
    .inline-check input { width: auto; margin: 0; }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 500;
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--text-2);
    }
    .badge.ok { color: var(--ok); border-color: rgba(16, 185, 129, 0.35); background: var(--ok-soft); }
    .badge.warn { color: var(--warn); border-color: rgba(245, 158, 11, 0.35); background: var(--warn-soft); }
    .badge.err { color: var(--err); border-color: rgba(239, 68, 68, 0.35); background: var(--err-soft); }
    .badge.info { color: var(--info); border-color: rgba(56, 189, 248, 0.35); background: var(--info-soft); }
    .badge.accent { color: var(--accent); border-color: rgba(99, 102, 241, 0.35); background: var(--accent-soft); }
    .dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; display: inline-block; }

    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 11px 10px; border-bottom: 1px solid var(--border); vertical-align: middle; }
    th { color: var(--muted); font-weight: 600; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.04em; }
    tbody tr:hover { background: var(--surface-2); }
    tbody tr:last-child td { border-bottom: none; }
    .muted { color: var(--muted); font-size: 12.5px; }
    .tabs-bar { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 12px; }
    .tabs-bar button.active { background: var(--accent); border-color: var(--accent); color: #fff; }
    .secret-banner {
      border: 1px solid rgba(16, 185, 129, 0.4);
      background: var(--ok-soft);
      border-radius: 14px;
      padding: 16px 18px;
      margin-bottom: 16px;
    }
    .empty-state {
      text-align: center;
      padding: 36px 16px;
      color: var(--muted);
      font-size: 13.5px;
    }

    /* Modal */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.62);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      z-index: 100;
    }
    .modal {
      width: 100%;
      max-width: 640px;
      max-height: 90vh;
      overflow-y: auto;
      background: var(--surface);
      border: 1px solid var(--border-strong);
      border-radius: 16px;
      padding: 24px;
      box-shadow: var(--shadow);
    }
    .modal-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 18px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--border);
    }
    .modal-head h3 { margin: 0; font-size: 16.5px; }
    .modal-foot {
      margin-top: 18px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .preview-box {
      background: var(--surface-2);
      border: 1px dashed var(--border-strong);
      border-radius: 10px;
      padding: 12px 14px;
      font-size: 13px;
      margin-top: 8px;
    }

    .toast {
      position: fixed;
      right: 22px;
      bottom: 22px;
      background: var(--surface);
      border: 1px solid var(--accent);
      color: var(--text);
      padding: 11px 16px;
      border-radius: 11px;
      font-size: 13px;
      font-weight: 500;
      box-shadow: var(--shadow);
      z-index: 999;
    }
    .toast.err { border-color: var(--err); color: var(--err); }

    @media (max-width: 860px) {
      .shell { flex-direction: column; }
      .sidebar { position: static; width: 100%; height: auto; border-right: none; border-bottom: 1px solid var(--border); }
      .nav-list { display: flex; flex-wrap: wrap; gap: 4px; }
      .nav-group { display: none; }
      .nav-btn { width: auto; }
      .header, .content { padding: 14px 16px; }
    }
  </style>
</head>
<body>
  <!-- AUTH VIEW -->
  <div id="authScreen" class="auth-screen">
    <div class="auth-card">
      <div class="auth-brand">
        <div class="logo-mark">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
        </div>
        <div>
          <h1 class="auth-title">NotifyHub</h1>
          <p id="authSubtitle" class="auth-sub">正在检测系统状态…</p>
        </div>
      </div>

      <div id="authAlert" class="alert err hidden"></div>
      <div id="authNotice" class="alert ok hidden"></div>

      <!-- Loading state -->
      <div id="authLoading" class="muted" style="padding:18px 0;text-align:center">正在连接服务端安全认证…</div>

      <!-- 1. First-Run Single-Admin Setup -->
      <form id="setupForm" class="hidden" autocomplete="off">
        <div class="alert info">首次部署安全初始化：请创建唯一的管理员账号与强密码，并验证一次性初始化授权码（<code>MASTER_TOKEN</code>）。完成后仅凭账号密码登录。</div>
        <div class="field">
          <label for="setupUser">管理员用户名 <span class="muted">3-32位字母/数字</span></label>
          <input id="setupUser" value="admin" placeholder="如 admin / xxsby" required />
        </div>
        <div class="field">
          <label for="setupPwd">管理员密码 <span id="setupStrengthLabel" class="muted">至少8位含字母与数字</span></label>
          <div class="pwd-wrap">
            <input id="setupPwd" type="password" placeholder="设置高强度登录密码" required />
            <button type="button" class="pwd-eye" data-toggle-pwd="setupPwd" aria-label="显示密码">👁</button>
          </div>
          <div class="strength-bar"><div id="setupStrengthFill" class="strength-fill"></div></div>
        </div>
        <div class="field">
          <label for="setupPwd2">确认密码</label>
          <input id="setupPwd2" type="password" placeholder="再次输入密码" required />
        </div>
        <div class="field">
          <label for="setupToken">初始化授权码（仅本次验证）</label>
          <div class="pwd-wrap">
            <input id="setupToken" type="password" placeholder="输入 Cloudflare Secret 中的 MASTER_TOKEN" required />
            <button type="button" class="pwd-eye" data-toggle-pwd="setupToken" aria-label="显示授权码">👁</button>
          </div>
        </div>
        <button id="setupSubmitBtn" type="submit" class="primary" style="width:100%">创建管理员并登录</button>
      </form>

      <!-- 2. Standard Username + Password Login -->
      <form id="loginForm" class="hidden" autocomplete="on">
        <div class="field">
          <label for="loginUser">管理员账号</label>
          <input id="loginUser" name="username" autocomplete="username" placeholder="输入管理员用户名" required />
        </div>
        <div class="field">
          <label for="loginPwd">登录密码</label>
          <div class="pwd-wrap">
            <input id="loginPwd" name="password" type="password" autocomplete="current-password" placeholder="输入密码" required />
            <button type="button" class="pwd-eye" data-toggle-pwd="loginPwd" aria-label="显示密码">👁</button>
          </div>
        </div>
        <div class="row" style="justify-content:space-between;margin-bottom:16px">
          <label class="inline-check"><input id="loginRemember" type="checkbox" checked /> 7 天免重登（HttpOnly 安全会话）</label>
          <button type="button" id="showResetBtn" class="link-btn">忘记密码？</button>
        </div>
        <button id="loginSubmitBtn" type="submit" class="primary" style="width:100%">登录控制台</button>
      </form>

      <!-- 3. Password Recovery (via MASTER_TOKEN) -->
      <form id="resetForm" class="hidden" autocomplete="off">
        <div class="alert info">使用 Cloudflare 机密中的 <code>MASTER_TOKEN</code> 验证身份后即可重设密码，所有旧登录会话将立即失效。</div>
        <div class="field">
          <label for="resetMasterToken">恢复密钥 (MASTER_TOKEN)</label>
          <input id="resetMasterToken" type="password" placeholder="输入 MASTER_TOKEN" required />
        </div>
        <div class="field">
          <label for="resetNewUser">新用户名（可选，留空保持原用户名）</label>
          <input id="resetNewUser" placeholder="留空不修改" />
        </div>
        <div class="field">
          <label for="resetNewPwd">新密码（至少8位含字母与数字）</label>
          <input id="resetNewPwd" type="password" placeholder="输入新密码" required />
        </div>
        <div class="row" style="margin-top:14px">
          <button id="resetSubmitBtn" type="submit" class="primary" style="flex:1">验证并重设密码</button>
          <button type="button" id="backToLoginBtn">返回登录</button>
        </div>
      </form>

      <div class="auth-foot">
        <span class="mono">v${safeVersion} · API ${safeApiVersion}</span>
        <span>单管理员 · DO 防爆破保护</span>
      </div>
    </div>
  </div>

  <!-- MAIN CONSOLE SHELL -->
  <div id="appShell" class="shell hidden">
    <aside class="sidebar">
      <div class="sb-brand">
        <div class="logo-mark">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
        </div>
        <div>
          <div class="sb-title">NotifyHub</div>
          <div class="sb-ver mono">v${safeVersion} · API ${safeApiVersion}</div>
        </div>
      </div>

      <div class="nav-list">
        <div class="nav-group">监控与审计</div>
        <button class="nav-btn active" data-tab="overview">
          <svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>
          概览仪表盘
        </button>
        <button class="nav-btn" data-tab="deliveries">
          <svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
          投递日志
        </button>

        <div class="nav-group">通道与路由</div>
        <button class="nav-btn" data-tab="targets">
          <svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>
          通知目标
        </button>
        <button class="nav-btn" data-tab="keys">
          <svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>
          接入密钥
        </button>
        <button class="nav-btn" data-tab="rules">
          <svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>
          智能路由
        </button>
        <button class="nav-btn" data-tab="templates">
          <svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
          消息模板
        </button>

        <div class="nav-group">开发与安全</div>
        <button class="nav-btn" data-tab="integrate">
          <svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>
          快速接入代码
        </button>
        <button class="nav-btn" data-tab="settings">
          <svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          系统与安全
        </button>
      </div>

      <div class="sb-foot">
        <div class="user-chip">
          <div id="userAvatar" class="avatar">A</div>
          <div style="min-width:0;flex:1">
            <div id="userNameText" class="user-name">admin</div>
            <div class="user-role">单管理员 · 安全会话</div>
          </div>
          <button id="themeToggleBtn" class="ghost icon-btn" title="切换明暗主题">◐</button>
        </div>
        <button id="logoutBtn" class="sm" style="width:100%">退出登录</button>
      </div>
    </aside>

    <div class="workspace">
      <header class="header">
        <div>
          <h1 id="pageTitle">概览仪表盘</h1>
          <div id="pageDesc" class="header-sub">实时监控推送吞吐、通道健康与已接入项目</div>
        </div>
        <div class="row">
          <button id="headerPrimaryBtn" class="primary sm hidden">+ 新建</button>
          <button id="refreshBtn" class="sm">刷新数据</button>
        </div>
      </header>

      <main class="content">
        <div id="onboardingBanner" class="alert info hidden"></div>
        <div id="newKeyBanner" class="secret-banner hidden"></div>

        <!-- TAB: Overview -->
        <section id="tab-overview">
          <div id="kpiGrid" class="kpi-grid"></div>
          <div class="grid-2">
            <div class="card">
              <div class="card-head"><h3>近 7 日推送趋势</h3><span class="muted">绿=成功 · 蓝=过滤/去重 · 红=失败/重试</span></div>
              <div id="trendChart"></div>
            </div>
            <div class="card">
              <div class="card-head"><h3>组件健康与自动发现项目</h3></div>
              <div id="bindingsInfo" class="row" style="margin-bottom:14px"></div>
              <div id="projectsList"></div>
            </div>
          </div>
        </section>

        <!-- TAB: Deliveries -->
        <section id="tab-deliveries" class="hidden">
          <div class="card">
            <div class="row" style="margin-bottom:14px">
              <input id="fProject" placeholder="筛选项目名" style="width:150px" />
              <input id="fTarget" placeholder="筛选目标 Slug" style="width:140px" />
              <input id="fKeyId" placeholder="筛选 Key ID" style="width:140px" />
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
            <div class="row" style="justify-content:space-between;margin-top:14px">
              <span id="deliveriesPageInfo" class="muted">共 0 条</span>
              <div class="row">
                <button id="prevLogsBtn" class="sm">上一页</button>
                <button id="nextLogsBtn" class="sm">下一页</button>
              </div>
            </div>
          </div>
        </section>

        <!-- TAB: Targets -->
        <section id="tab-targets" class="hidden">
          <div class="card">
            <div class="card-head">
              <h3>通知目标列表</h3>
              <button id="openTargetModalBtn" class="primary sm">+ 新增目标</button>
            </div>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Slug</th><th>名称</th><th>渠道</th><th>配置摘要</th><th>状态</th><th>操作</th></tr></thead>
                <tbody id="targetsTable"></tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- TAB: Keys -->
        <section id="tab-keys" class="hidden">
          <div class="card">
            <div class="card-head">
              <h3>接入密钥 (API Keys)</h3>
              <button id="openKeyModalBtn" class="primary sm">+ 签发新 Key</button>
            </div>
            <div class="table-wrap">
              <table>
                <thead><tr><th>名称 / 前缀</th><th>默认归属</th><th>权限范围</th><th>推流特性</th><th>状态</th><th>操作</th></tr></thead>
                <tbody id="keysTable"></tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- TAB: Routing Rules -->
        <section id="tab-rules" class="hidden">
          <div class="card">
            <div class="card-head">
              <h3>智能路由规则（按优先级从小到大匹配）</h3>
              <button id="openRuleModalBtn" class="primary sm">+ 新建规则</button>
            </div>
            <div class="table-wrap">
              <table>
                <thead><tr><th>优先级</th><th>名称</th><th>IF 匹配条件</th><th>THEN 目标扇出</th><th>操作</th></tr></thead>
                <tbody id="rulesTable"></tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- TAB: Templates -->
        <section id="tab-templates" class="hidden">
          <div class="card">
            <div class="card-head">
              <h3>消息模板库</h3>
              <button id="openTplModalBtn" class="primary sm">+ 新建模板</button>
            </div>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Slug</th><th>名称</th><th>默认级别</th><th>模板预览</th><th>操作</th></tr></thead>
                <tbody id="templatesTable"></tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- TAB: Quick Integrate -->
        <section id="tab-integrate" class="hidden">
          <div class="card">
            <div class="card-head"><h3>交互式接入代码生成器</h3><span class="muted">配好默认目标后，新项目无需注册即可直推</span></div>
            <div class="grid-2">
              <div class="field"><label>API Key（粘贴明文 Key）</label><input id="genKey" value="nh_your_api_key_here" /></div>
              <div class="field"><label>项目名称 (project)</label><input id="genProject" value="my-app" /></div>
              <div class="field"><label>目标 Slug（可选，留空自动路由）</label><input id="genTarget" placeholder="留空表示零绑定直推" /></div>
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
              <button class="sm" data-lang="pipe">Shell 管道</button>
              <button class="sm" data-lang="url">URL 快捷推</button>
              <button class="sm" data-lang="python">Python</button>
              <button class="sm" data-lang="node">Node.js / TS</button>
              <button class="sm" data-lang="go">Go</button>
              <button class="sm" data-lang="ps">PowerShell</button>
              <button class="sm" data-lang="ai">AI 接入提示词</button>
            </div>
            <pre id="codePreview"></pre>
            <div class="row" style="margin-top:12px">
              <button id="copyCodeBtn" class="primary sm">复制代码</button>
            </div>
          </div>
        </section>

        <!-- TAB: Settings & Security -->
        <section id="tab-settings" class="hidden">
          <div class="grid-2">
            <div class="card">
              <div class="card-head"><h3>管理员账号与密码</h3><span class="badge ok"><span class="dot"></span>PBKDF2 + DO 防爆破</span></div>
              <div class="field"><label>当前密码</label><input id="secCurPwd" type="password" placeholder="输入当前登录密码" /></div>
              <div class="field"><label>新用户名（可选，留空保持当前）</label><input id="secNewUser" placeholder="3-32位字母/数字" /></div>
              <div class="field"><label>新密码（至少8位含字母与数字）</label><input id="secNewPwd" type="password" placeholder="输入新密码" /></div>
              <div class="field"><label>确认新密码</label><input id="secNewPwd2" type="password" placeholder="再次输入新密码" /></div>
              <button id="savePasswordBtn" class="primary sm">更新账号密码</button>
            </div>

            <div class="card">
              <div class="card-head">
                <h3>活跃登录会话</h3>
                <button id="revokeOtherSessionsBtn" class="danger sm">下线其他设备</button>
              </div>
              <div class="table-wrap">
                <table>
                  <thead><tr><th>设备 / IP</th><th>过期时间</th><th>操作</th></tr></thead>
                  <tbody id="sessionsTable"></tbody>
                </table>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-head"><h3>推送策略（限流 / 重试 / 去重）</h3></div>
            <div class="grid-2">
              <div class="field"><label>每窗口最大请求数 (limit)</label><input id="sLimit" type="number" /></div>
              <div class="field"><label>限流窗口秒数 (window_seconds)</label><input id="sWindow" type="number" /></div>
              <div class="field"><label>异步重试延迟序列（秒，逗号分隔）</label><input id="sRetryDelays" /></div>
              <div class="field" style="display:flex;flex-direction:column;justify-content:center;gap:10px">
                <label class="inline-check"><input id="sRetryEnabled" type="checkbox" /> 启用 Durable Object 异步失败重试</label>
                <label class="inline-check"><input id="sDedupSummary" type="checkbox" /> 去重窗口结束时发送告警折叠汇总</label>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-head"><h3>夜间免打扰时段 (Quiet Hours)</h3></div>
            <div class="row" style="margin-bottom:14px">
              <label class="inline-check"><input id="sQhEnabled" type="checkbox" /> 启用夜间免打扰（时段内自动静音）</label>
            </div>
            <div class="grid-2">
              <div class="field"><label>开始时间 (HH:MM)</label><input id="sQhStart" placeholder="23:00" /></div>
              <div class="field"><label>结束时间 (HH:MM)</label><input id="sQhEnd" placeholder="08:00" /></div>
              <div class="field"><label>时区偏移分钟（北京时间=480，UTC=0）</label><input id="sQhOffset" type="number" /></div>
              <div class="field"><label>穿透免打扰的紧急级别</label><input id="sQhBypass" placeholder="error,critical" /></div>
            </div>
            <button id="saveSettingsBtn" class="primary sm">保存全局策略</button>
          </div>
        </section>
      </main>
    </div>
  </div>

  <!-- MODAL: Target -->
  <div id="targetModal" class="modal-backdrop hidden">
    <div class="modal">
      <div class="modal-head">
        <h3 id="targetModalTitle">新增通知目标</h3>
        <button class="ghost icon-btn" data-close-modal="targetModal">✕</button>
      </div>
      <div class="grid-2">
        <div class="field"><label>Slug 标识（唯一）</label><input id="tSlug" placeholder="default" /></div>
        <div class="field"><label>显示名称</label><input id="tName" placeholder="我的默认通知群" /></div>
        <div class="field">
          <label>Provider 渠道</label>
          <select id="tProvider">
            <option value="telegram">Telegram Bot（支持 Forum Topic）</option>
            <option value="webhook">通用 Webhook（SSRF 防护 + HMAC）</option>
          </select>
        </div>
        <div class="field"><label>默认去重窗口（秒；0 表示请求仅传 dedup_key 时回退 60s）</label><input id="tDedup" type="number" value="0" min="0" max="86400" /></div>
      </div>
      <div id="tgFields" class="grid-2">
        <div class="field"><label>Telegram Chat ID</label><input id="tChatId" placeholder="-1001234567890" /></div>
        <div class="field"><label>Forum Topic Thread ID（可选）</label><input id="tThreadId" type="number" placeholder="留空表示主会话" /></div>
      </div>
      <div id="whFields" class="hidden">
        <div class="grid-2">
          <div class="field"><label>Webhook URL</label><input id="tWhUrl" placeholder="https://example.com/webhook" /></div>
          <div class="field">
            <label>HTTP Method</label>
            <select id="tWhMethod"><option value="POST">POST</option><option value="PUT">PUT</option></select>
          </div>
          <div class="field"><label>签名 Secret（更新留空保持原值）</label><input id="tWhSecret" type="password" placeholder="可选" /></div>
          <div class="field"><label>自定义 Headers JSON（可选）</label><input id="tWhHeaders" placeholder='{"X-Custom":"1"}' /></div>
        </div>
      </div>
      <div class="grid-2">
        <div class="field"><label>允许级别（逗号分隔）</label><input id="tAllowedLevels" value="debug,info,success,warning,error,critical" /></div>
        <div class="field"><label>静音级别（逗号分隔）</label><input id="tSilentLevels" value="debug,info" /></div>
      </div>
      <div class="row">
        <label class="inline-check"><input id="tIsDefault" type="checkbox" /> 设为全局默认目标</label>
        <label class="inline-check"><input id="tEnabled" type="checkbox" checked /> 启用</label>
      </div>
      <div class="modal-foot">
        <button data-close-modal="targetModal">取消</button>
        <button id="saveTargetBtn" class="primary">保存目标</button>
      </div>
    </div>
  </div>

  <!-- MODAL: API Key -->
  <div id="keyModal" class="modal-backdrop hidden">
    <div class="modal">
      <div class="modal-head">
        <h3 id="keyModalTitle">签发新接入密钥</h3>
        <button class="ghost icon-btn" data-close-modal="keyModal">✕</button>
      </div>
      <div class="grid-2">
        <div class="field"><label>名称</label><input id="kName" placeholder="通用接入 Key / billing-api" /></div>
        <div class="field"><label>默认项目名（可选）</label><input id="kDefaultProject" placeholder="留空由调用方传 project" /></div>
        <div class="field"><label>默认目标 Slug（可选）</label><input id="kDefaultTarget" placeholder="留空走全局默认" /></div>
        <div class="field"><label>允许目标（逗号分隔，* 不限）</label><input id="kAllowedTargets" value="*" /></div>
        <div class="field"><label>IP 白名单（可选，逗号分隔）</label><input id="kIpAllowlist" placeholder="留空不限制" /></div>
        <div class="field"><label>独立限流覆盖（可选）</label><input id="kRateOverride" type="number" placeholder="留空用全局限流" /></div>
      </div>
      <label class="inline-check"><input id="kAllowUrlPush" type="checkbox" /> 允许 URL 快捷推送（/v1/send/{key}，仅建议低敏场景）</label>
      <div class="modal-foot">
        <button data-close-modal="keyModal">取消</button>
        <button id="saveKeyBtn" class="primary">生成并签发 Key</button>
      </div>
    </div>
  </div>

  <!-- MODAL: Routing Rule -->
  <div id="ruleModal" class="modal-backdrop hidden">
    <div class="modal">
      <div class="modal-head">
        <h3 id="ruleModalTitle">新建智能路由规则</h3>
        <button class="ghost icon-btn" data-close-modal="ruleModal">✕</button>
      </div>
      <div class="grid-2">
        <div class="field"><label>规则名称</label><input id="rName" placeholder="严重告警抄送紧急群" /></div>
        <div class="field"><label>优先级（越小越先匹配）</label><input id="rPriority" type="number" value="100" /></div>
        <div class="field"><label>匹配项目（支持前缀通配 prod-*）</label><input id="rProject" placeholder="* 或 api-*" /></div>
        <div class="field"><label>匹配级别（留空匹配全部）</label><input id="rLevels" placeholder="error,critical" /></div>
        <div class="field"><label>匹配标签（需全部包含）</label><input id="rTags" placeholder="prod,alert" /></div>
        <div class="field"><label>路由目标 Slugs（支持多目标扇出）</label><input id="rTargets" placeholder="default,ops-webhook" /></div>
      </div>
      <div class="row">
        <label class="inline-check"><input id="rStop" type="checkbox" checked /> 命中后停止匹配后续规则</label>
        <select id="rSilent" style="width:auto">
          <option value="">静音策略：继承目标/免打扰</option>
          <option value="true">强制静音</option>
          <option value="false">强制响铃</option>
        </select>
      </div>
      <div class="modal-foot">
        <button data-close-modal="ruleModal">取消</button>
        <button id="saveRuleBtn" class="primary">保存规则</button>
      </div>
    </div>
  </div>

  <!-- MODAL: Template -->
  <div id="tplModal" class="modal-backdrop hidden">
    <div class="modal">
      <div class="modal-head">
        <h3 id="tplModalTitle">新建消息模板</h3>
        <button class="ghost icon-btn" data-close-modal="tplModal">✕</button>
      </div>
      <div class="grid-2">
        <div class="field"><label>模板 Slug</label><input id="tplSlug" placeholder="deploy_result" /></div>
        <div class="field"><label>模板名称</label><input id="tplName" placeholder="部署结果通知" /></div>
        <div class="field">
          <label>默认级别</label>
          <select id="tplLevel">
            <option value="info">info</option><option value="success">success</option><option value="warning">warning</option>
            <option value="error">error</option><option value="critical">critical</option><option value="debug">debug</option>
          </select>
        </div>
        <div class="field"><label>标题模板</label><input id="tplTitle" placeholder="{{project}} 部署 {{status|完成}}" /></div>
      </div>
      <div class="field"><label>正文模板（支持 {{var}} 与 {{var|默认值}}）</label><textarea id="tplMessage" rows="3" placeholder="分支: {{branch|main}}"></textarea></div>
      <div class="field">
        <label>实时渲染预览（示例变量：project=demo-api, status=成功, branch=main）</label>
        <div id="tplPreviewBox" class="preview-box muted">在上方输入模板即可实时预览</div>
      </div>
      <div class="modal-foot">
        <button data-close-modal="tplModal">取消</button>
        <button id="saveTplBtn" class="primary">保存模板</button>
      </div>
    </div>
  </div>

  <div id="toast" class="toast hidden"></div>

  <script>
    (function () {
      const DELIVERIES_PAGE_SIZE = 20;
      const THEME_KEY = "notifyhub_theme";
      let activeTab = "overview";
      let activeLang = "curl";
      let lockTimer = null;

      let state = {
        username: "",
        overview: null,
        targets: [],
        keys: [],
        rules: [],
        templates: [],
        projects: [],
        deliveries: [],
        deliveriesTotal: 0,
        deliveriesOffset: 0,
        sessions: [],
        editingKeyId: null,
        editingRuleId: null,
        settings: null,
      };

      const $ = (id) => document.getElementById(id);

      // Theme init
      const savedTheme = localStorage.getItem(THEME_KEY) || "dark";
      document.documentElement.setAttribute("data-theme", savedTheme);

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
        el._t = setTimeout(() => el.classList.add("hidden"), 3200);
      }

      function splitCsv(val) {
        return String(val || "").split(",").map((s) => s.trim()).filter(Boolean);
      }

      function openModal(id) { $(id).classList.remove("hidden"); }
      function closeModal(id) { $(id).classList.add("hidden"); }

      function setAuthAlert(msg, isOk) {
        $("authAlert").classList.add("hidden");
        $("authNotice").classList.add("hidden");
        if (!msg) return;
        const box = isOk ? $("authNotice") : $("authAlert");
        box.textContent = msg;
        box.classList.remove("hidden");
      }

      function startLockCountdown(seconds) {
        clearInterval(lockTimer);
        let remain = Math.max(1, Number(seconds) || 60);
        const btn = $("loginSubmitBtn");
        const tick = () => {
          if (remain <= 0) {
            clearInterval(lockTimer);
            btn.disabled = false;
            btn.textContent = "登录控制台";
            setAuthAlert("");
            return;
          }
          btn.disabled = true;
          btn.textContent = "防爆破冷却中 (" + remain + "s)";
          setAuthAlert("失败次数过多，已触发防爆破保护，请等待 " + remain + " 秒后重试");
          remain -= 1;
        };
        tick();
        lockTimer = setInterval(tick, 1000);
      }

      async function api(path, opts = {}) {
        const method = opts.method || "GET";
        const headers = Object.assign({}, opts.headers || {});
        if (method !== "GET" && method !== "HEAD") {
          headers["X-NotifyHub-CSRF"] = "1";
        }
        if (opts.body && !headers["Content-Type"]) {
          headers["Content-Type"] = "application/json";
        }
        const res = await fetch(path, {
          method,
          headers,
          body: opts.body,
          credentials: "same-origin",
        });
        const data = await res.json().catch(() => ({ ok: false, error: "invalid_response" }));
        if (!res.ok || data.ok === false) {
          const err = new Error(data.error || ("HTTP " + res.status));
          err.status = res.status;
          err.data = data;
          if (res.status === 401 && !path.startsWith("/v1/admin/auth/")) {
            showAuthScreen("login");
            toast("登录会话已过期，请重新登录", true);
          }
          throw err;
        }
        return data;
      }

      function friendlyError(err) {
        const code = err && err.message ? err.message : "unknown_error";
        const map = {
          invalid_credentials: "账号或密码错误",
          invalid_setup_token: "初始化授权码（MASTER_TOKEN）不正确",
          invalid_master_token: "MASTER_TOKEN 不正确",
          invalid_username: "用户名须为 3-32 位字母/数字开头（可含 _.-）",
          weak_password: "密码至少 8 位且必须同时包含字母和数字",
          admin_already_initialized: "管理员已初始化，请直接登录",
          admin_not_initialized: "尚未初始化管理员，请刷新页面",
          invalid_current_password: "当前密码不正确",
          too_many_login_attempts: "失败次数过多，已触发防爆破保护",
        };
        let text = map[code] || code;
        if (err && err.data && typeof err.data.remaining_attempts === "number") {
          text += "（剩余尝试次数：" + err.data.remaining_attempts + "）";
        }
        return text;
      }

      function showAuthScreen(mode) {
        $("appShell").classList.add("hidden");
        $("authScreen").classList.remove("hidden");
        $("authLoading").classList.add("hidden");
        $("setupForm").classList.add("hidden");
        $("loginForm").classList.add("hidden");
        $("resetForm").classList.add("hidden");
        setAuthAlert("");
        if (mode === "setup") {
          $("authSubtitle").textContent = "首次启动 · 创建唯一管理员账号";
          $("setupForm").classList.remove("hidden");
        } else if (mode === "reset") {
          $("authSubtitle").textContent = "通过 MASTER_TOKEN 重设管理员密码";
          $("resetForm").classList.remove("hidden");
        } else {
          $("authSubtitle").textContent = "请使用管理员账号密码登录控制台";
          $("loginForm").classList.remove("hidden");
        }
      }

      function enterConsole(username) {
        state.username = username || "admin";
        $("userNameText").textContent = state.username;
        $("userAvatar").textContent = state.username.slice(0, 1).toUpperCase();
        $("authScreen").classList.add("hidden");
        $("appShell").classList.remove("hidden");
      }

      function outcomeBadge(outcome) {
        if (outcome === "sent") return '<span class="badge ok"><span class="dot"></span>sent</span>';
        if (outcome === "failed") return '<span class="badge err"><span class="dot"></span>failed</span>';
        if (outcome === "retrying") return '<span class="badge warn"><span class="dot"></span>retrying</span>';
        return '<span class="badge info"><span class="dot"></span>' + esc(outcome) + '</span>';
      }

      function levelBadge(level) {
        const cls = level === "error" || level === "critical" ? "err" : level === "warning" ? "warn" : level === "success" ? "ok" : "info";
        return '<span class="badge ' + cls + '">' + esc(level) + '</span>';
      }

      function renderOverview() {
        const o = state.overview;
        if (!o) return;
        const d = o.deliveries_24h;
        const rate = d.total > 0 ? Math.round((d.sent / d.total) * 100) + "%" : "-";
        $("kpiGrid").innerHTML = [
          { l: "24h 推送总量", v: d.total, s: "成功 " + d.sent + " · 成功率 " + rate, b: '<span class="badge ok">24h</span>' },
          { l: "过滤 / 防抖抑制", v: d.filtered + d.deduplicated, s: "等级过滤 " + d.filtered + " · 去重 " + d.deduplicated, b: '<span class="badge info">降噪</span>' },
          { l: "平均响应耗时", v: d.avg_duration_ms + "ms", s: "失败 " + d.failed + " · 重试中 " + d.retrying, b: '<span class="badge accent">延迟</span>' },
          { l: "活跃目标 / 密钥", v: o.counts.enabled_targets + " / " + o.counts.keys, s: "规则 " + o.counts.rules + " · 模板 " + o.counts.templates, b: '<span class="badge">资产</span>' },
        ].map((k) =>
          '<div class="kpi"><div class="kpi-top"><span class="kpi-label">' + k.l + '</span>' + k.b + '</div>' +
          '<div class="kpi-val mono">' + esc(k.v) + '</div><div class="kpi-sub">' + esc(k.s) + '</div></div>'
        ).join("");

        const trend = o.deliveries_7d_trend || [];
        const maxVal = Math.max(1, ...trend.map((x) => x.sent + x.failed + x.suppressed));
        const barW = 36;
        const svgW = Math.max(340, trend.length * 56 + 24);
        const bars = trend.map((item, idx) => {
          const x = 18 + idx * 56;
          const total = item.sent + item.failed + item.suppressed;
          const hSent = Math.round((item.sent / maxVal) * 112);
          const hFail = Math.round((item.failed / maxVal) * 112);
          const hSup = Math.round((item.suppressed / maxVal) * 112);
          const ySent = 132 - hSent;
          const ySup = ySent - hSup;
          const yFail = ySup - hFail;
          return '<g>' +
            '<rect x="' + x + '" y="' + ySent + '" width="' + barW + '" height="' + hSent + '" rx="4" fill="#10b981"></rect>' +
            '<rect x="' + x + '" y="' + ySup + '" width="' + barW + '" height="' + hSup + '" rx="4" fill="#38bdf8"></rect>' +
            '<rect x="' + x + '" y="' + yFail + '" width="' + barW + '" height="' + hFail + '" rx="4" fill="#ef4444"></rect>' +
            '<text x="' + (x + barW / 2) + '" y="150" text-anchor="middle" fill="var(--muted)" font-size="11">' + esc(item.day.slice(5)) + '</text>' +
            '<text x="' + (x + barW / 2) + '" y="' + Math.max(13, yFail - 5) + '" text-anchor="middle" fill="var(--text)" font-size="10.5">' + total + '</text>' +
          '</g>';
        }).join("");
        $("trendChart").innerHTML = '<svg viewBox="0 0 ' + svgW + ' 160" style="width:100%;height:175px">' +
          '<line x1="10" y1="132" x2="' + (svgW - 10) + '" y2="132" stroke="var(--border-strong)" stroke-width="1"/>' +
          bars + '</svg>';

        const b = o.bindings;
        $("bindingsInfo").innerHTML =
          '<span class="badge ' + (b.db ? "ok" : "err") + '"><span class="dot"></span>D1 ' + (b.db ? "就绪" : "异常") + '</span>' +
          '<span class="badge ' + (b.durable_object ? "ok" : "err") + '"><span class="dot"></span>SQLite DO ' + (b.durable_object ? "就绪" : "异常") + '</span>' +
          '<span class="badge ' + (b.bot_token_configured ? "ok" : "warn") + '"><span class="dot"></span>BOT_TOKEN</span>' +
          '<span class="badge accent">Schema v' + esc(o.schema_version) + '</span>';

        if (!state.projects.length) {
          $("projectsList").innerHTML = '<div class="empty-state">暂无项目推送记录。外部项目带 <code>project</code> 推送后将自动收录于此。</div>';
        } else {
          $("projectsList").innerHTML = state.projects.slice(0, 10).map((p) =>
            '<div class="row" style="justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border)">' +
            '<div class="row"><code style="font-weight:600">' + esc(p.project) + '</code> ' + levelBadge(p.last_level) + '</div>' +
            '<div class="muted">' + p.total_count + ' 次 · 目标 ' + esc(p.last_target || "-") + '</div></div>'
          ).join("");
        }

        const banner = $("onboardingBanner");
        if (o.counts.targets === 0) {
          banner.classList.remove("hidden");
          banner.innerHTML = '<strong>快速上手 (1/2)：</strong>请先前往「通知目标」创建一个默认目标（如 Telegram Chat ID 并勾选全局默认），之后所有新项目即可零绑定直推。';
        } else if (o.counts.keys === 0) {
          banner.classList.remove("hidden");
          banner.innerHTML = '<strong>快速上手 (2/2)：</strong>目标已就绪！前往「接入密钥」签发首个 API Key，再到「快速接入代码」复制接入代码即可。';
        } else {
          banner.classList.add("hidden");
        }
      }

      function renderTargets() {
        const rows = state.targets.map((t) => {
          const cfgText = t.provider === "telegram"
            ? "chat_id: " + esc(t.config.chat_id) + (t.config.thread_id ? " · topic #" + esc(t.config.thread_id) : "")
            : (t.config.method || "POST") + " " + esc(t.config.url) + (t.has_secret ? " · [HMAC]" : "");
          return '<tr>' +
            '<td><code>' + esc(t.slug) + '</code>' + (t.is_default ? ' <span class="badge ok">默认</span>' : '') + '</td>' +
            '<td><strong>' + esc(t.name) + '</strong></td>' +
            '<td><span class="badge info">' + esc(t.provider) + '</span></td>' +
            '<td class="muted">' + cfgText + '<br/>级别: ' + esc(t.allowed_levels.join(", ")) + '</td>' +
            '<td>' + (t.enabled ? '<span class="badge ok">启用</span>' : '<span class="badge warn">停用</span>') + '</td>' +
            '<td class="row">' +
              '<button class="sm" data-act="edit-target" data-slug="' + esc(t.slug) + '">编辑</button>' +
              '<button class="sm" data-act="test-target" data-slug="' + esc(t.slug) + '">测通</button>' +
              '<button class="sm danger" data-act="del-target" data-slug="' + esc(t.slug) + '">删除</button>' +
            '</td></tr>';
        }).join("");
        $("targetsTable").innerHTML = rows || '<tr><td colspan="6"><div class="empty-state">暂无通知目标，点击右上角「+ 新增目标」开始配置</div></td></tr>';
      }

      function renderKeys() {
        const rows = state.keys.map((k) =>
          '<tr>' +
          '<td><strong>' + esc(k.name) + '</strong><br/><code class="muted">' + esc(k.key_prefix) + '…</code></td>' +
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
        $("keysTable").innerHTML = rows || '<tr><td colspan="6"><div class="empty-state">暂无 API Key，点击右上角「+ 签发新 Key」</div></td></tr>';
      }

      function renderRules() {
        const rows = state.rules.map((r) => {
          const pills = [
            '<span class="badge">project=' + esc(r.match_project || "*") + '</span>',
            '<span class="badge info">levels=' + esc(r.match_levels.length ? r.match_levels.join(",") : "*") + '</span>',
            r.match_tags.length ? '<span class="badge accent">tags=' + esc(r.match_tags.join("+")) + '</span>' : "",
          ].filter(Boolean).join(" ");
          return '<tr>' +
            '<td><span class="badge mono">' + r.priority + '</span></td>' +
            '<td><strong>' + esc(r.name) + '</strong>' + (r.stop_on_match ? '' : ' <span class="badge info">继续匹配</span>') + '</td>' +
            '<td><div class="row">' + pills + '</div></td>' +
            '<td><code>' + esc(r.target_slugs.join(", ")) + '</code></td>' +
            '<td class="row">' +
              '<button class="sm" data-act="edit-rule" data-id="' + esc(r.id) + '">编辑</button>' +
              '<button class="sm danger" data-act="del-rule" data-id="' + esc(r.id) + '">删除</button>' +
            '</td></tr>';
        }).join("");
        $("rulesTable").innerHTML = rows || '<tr><td colspan="5"><div class="empty-state">暂无路由规则（未匹配时自动走默认目标）</div></td></tr>';
      }

      function renderTemplates() {
        const rows = state.templates.map((t) =>
          '<tr>' +
          '<td><code>' + esc(t.slug) + '</code></td>' +
          '<td><strong>' + esc(t.name) + '</strong></td>' +
          '<td>' + levelBadge(t.default_level) + '</td>' +
          '<td class="muted"><strong>' + esc(t.title_template) + '</strong><br/>' + esc(t.message_template) + '</td>' +
          '<td class="row">' +
            '<button class="sm" data-act="edit-tpl" data-slug="' + esc(t.slug) + '">编辑</button>' +
            '<button class="sm danger" data-act="del-tpl" data-slug="' + esc(t.slug) + '">删除</button>' +
          '</td></tr>'
        ).join("");
        $("templatesTable").innerHTML = rows || '<tr><td colspan="5"><div class="empty-state">暂无消息模板，点击右上角「+ 新建模板」</div></td></tr>';
      }

      function renderDeliveries() {
        const rows = state.deliveries.map((d) =>
          '<tr>' +
          '<td class="muted mono">' + esc(new Date(d.created_at).toLocaleString()) + '</td>' +
          '<td><code>' + esc(d.project || "-") + '</code></td>' +
          '<td><code>' + esc(d.target_slug) + '</code> <span class="muted">(' + esc(d.provider) + ')</span></td>' +
          '<td>' + levelBadge(d.level) + '</td>' +
          '<td>' + outcomeBadge(d.outcome) + (d.fallback_plain ? ' <span class="badge warn">纯文本降级</span>' : '') + '</td>' +
          '<td class="muted mono">重试 ' + d.retry_count + ' · ' + d.duration_ms + 'ms</td>' +
          '<td class="muted mono">' + esc(d.external_message_id || d.error_code || "-") + '</td>' +
          '</tr>'
        ).join("");
        $("deliveriesTable").innerHTML = rows || '<tr><td colspan="7"><div class="empty-state">暂无投递记录</div></td></tr>';
        const startIdx = state.deliveriesTotal === 0 ? 0 : state.deliveriesOffset + 1;
        const endIdx = Math.min(state.deliveriesOffset + state.deliveries.length, state.deliveriesTotal);
        $("deliveriesPageInfo").textContent = "第 " + startIdx + "-" + endIdx + " 条 / 共 " + state.deliveriesTotal + " 条";
        $("prevLogsBtn").disabled = state.deliveriesOffset <= 0;
        $("nextLogsBtn").disabled = state.deliveriesOffset + DELIVERIES_PAGE_SIZE >= state.deliveriesTotal;
      }

      function renderSessions() {
        const rows = state.sessions.map((s) =>
          '<tr>' +
          '<td><div class="row"><strong>' + esc(s.ip_address || "未知 IP") + '</strong>' + (s.is_current ? ' <span class="badge ok">当前会话</span>' : '') + '</div>' +
          '<div class="muted" style="max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(s.user_agent || "-") + '</div></td>' +
          '<td class="muted mono">' + esc(new Date(s.expires_at).toLocaleString()) + '</td>' +
          '<td>' + (s.is_current ? '<span class="muted">-</span>' : '<button class="sm danger" data-act="del-session" data-id="' + esc(s.id) + '">踢出</button>') + '</td>' +
          '</tr>'
        ).join("");
        $("sessionsTable").innerHTML = rows || '<tr><td colspan="3" class="muted">暂无活跃会话</td></tr>';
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

      function renderTplPreview() {
        const sample = { project: "demo-api", status: "成功", branch: "main", commit: "a3f9c12", detail: "耗时 12s" };
        const interp = (txt) => String(txt || "").replace(/\\{\\{\\s*([A-Za-z0-9_.-]+)\\s*(?:\\|([^}]*))?\\s*\\}\\}/g, (_, k, fb) =>
          sample[k] !== undefined ? String(sample[k]) : (fb !== undefined ? fb.trim() : "{{" + k + "}}")
        );
        const t = interp($("tplTitle").value);
        const m = interp($("tplMessage").value);
        if (!t && !m) {
          $("tplPreviewBox").innerHTML = '<span class="muted">在上方输入模板即可实时预览</span>';
          return;
        }
        $("tplPreviewBox").innerHTML = '<div><strong>' + esc(t || "(无标题)") + '</strong></div><div style="white-space:pre-wrap;margin-top:4px">' + esc(m) + '</div>';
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

      async function loadAll() {
        const [ov, tg, ky, rl, tp, pj, dl, st, ses] = await Promise.all([
          api("/v1/admin/overview"),
          api("/v1/admin/targets"),
          api("/v1/admin/keys"),
          api("/v1/admin/rules"),
          api("/v1/admin/templates"),
          api("/v1/admin/projects"),
          api("/v1/admin/deliveries?limit=" + DELIVERIES_PAGE_SIZE + "&offset=" + state.deliveriesOffset),
          api("/v1/admin/settings"),
          api("/v1/admin/sessions"),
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
        state.sessions = ses.items || [];

        renderOverview();
        renderTargets();
        renderKeys();
        renderRules();
        renderTemplates();
        renderDeliveries();
        renderSettings();
        renderSessions();
        renderCodePreview();
      }

      async function loadDeliveriesFiltered(resetOffset) {
        if (resetOffset) state.deliveriesOffset = 0;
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
        const meta = {
          overview: ["概览仪表盘", "实时监控推送吞吐、通道健康与已接入项目", null],
          deliveries: ["投递日志", "仅存元数据，支持按项目、目标、级别与结果分页检索", null],
          targets: ["通知目标", "配置 Telegram（含 Topic）与通用 Webhook 接收端", ["+ 新增目标", () => openTargetCreate()]],
          keys: ["接入密钥", "按项目隔离权限、限流与可选 URL 快捷推送", ["+ 签发密钥", () => openKeyCreate()]],
          rules: ["智能路由", "按项目、级别与标签实现灵活分流与多目标扇出", ["+ 新建规则", () => openRuleCreate()]],
          templates: ["消息模板", "管理可复用模板，业务方仅传变量即可推送", ["+ 新建模板", () => openTplCreate()]],
          integrate: ["快速接入代码", "一键复制多语言接入代码与 AI 接入提示词", null],
          settings: ["系统与安全", "管理唯一管理员账号密码、活跃会话、限流与免打扰策略", null],
        };
        const info = meta[tab] || [tab, "", null];
        $("pageTitle").textContent = info[0];
        $("pageDesc").textContent = info[1];
        const primaryBtn = $("headerPrimaryBtn");
        if (info[2]) {
          primaryBtn.textContent = info[2][0];
          primaryBtn.onclick = info[2][1];
          primaryBtn.classList.remove("hidden");
        } else {
          primaryBtn.classList.add("hidden");
        }
        document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
        document.querySelectorAll("main section").forEach((s) => s.classList.toggle("hidden", s.id !== "tab-" + tab));
      }

      function syncTargetProviderFields() {
        const isTg = $("tProvider").value === "telegram";
        $("tgFields").classList.toggle("hidden", !isTg);
        $("whFields").classList.toggle("hidden", isTg);
      }

      function openTargetCreate() {
        $("targetModalTitle").textContent = "新增通知目标";
        $("tSlug").value = "";
        $("tSlug").disabled = false;
        $("tName").value = "";
        $("tProvider").value = "telegram";
        syncTargetProviderFields();
        $("tChatId").value = "";
        $("tThreadId").value = "";
        $("tWhUrl").value = "";
        $("tWhMethod").value = "POST";
        $("tWhSecret").value = "";
        $("tWhHeaders").value = "";
        $("tAllowedLevels").value = "debug,info,success,warning,error,critical";
        $("tSilentLevels").value = "debug,info";
        $("tDedup").value = "0";
        $("tIsDefault").checked = state.targets.length === 0;
        $("tEnabled").checked = true;
        openModal("targetModal");
      }

      function openKeyCreate() {
        state.editingKeyId = null;
        $("keyModalTitle").textContent = "签发新接入密钥";
        $("saveKeyBtn").textContent = "生成并签发 Key";
        $("kName").value = "";
        $("kDefaultProject").value = "";
        $("kDefaultTarget").value = "";
        $("kAllowedTargets").value = "*";
        $("kIpAllowlist").value = "";
        $("kRateOverride").value = "";
        $("kAllowUrlPush").checked = false;
        openModal("keyModal");
      }

      function openRuleCreate() {
        state.editingRuleId = null;
        $("ruleModalTitle").textContent = "新建智能路由规则";
        $("rName").value = "";
        $("rPriority").value = "100";
        $("rProject").value = "";
        $("rLevels").value = "";
        $("rTags").value = "";
        $("rTargets").value = "";
        $("rSilent").value = "";
        $("rStop").checked = true;
        openModal("ruleModal");
      }

      function openTplCreate() {
        $("tplModalTitle").textContent = "新建消息模板";
        $("tplSlug").value = "";
        $("tplSlug").disabled = false;
        $("tplName").value = "";
        $("tplLevel").value = "info";
        $("tplTitle").value = "";
        $("tplMessage").value = "";
        renderTplPreview();
        openModal("tplModal");
      }

      // Password eye toggles & modal close
      document.addEventListener("click", (e) => {
        const eye = e.target.closest("[data-toggle-pwd]");
        if (eye) {
          const inp = $(eye.dataset.togglePwd);
          if (inp) inp.type = inp.type === "password" ? "text" : "password";
          return;
        }
        const closeBtn = e.target.closest("[data-close-modal]");
        if (closeBtn) {
          closeModal(closeBtn.dataset.closeModal);
          return;
        }
        if (e.target.classList && e.target.classList.contains("modal-backdrop")) {
          e.target.classList.add("hidden");
        }
      });

      // Setup password strength indicator
      $("setupPwd").addEventListener("input", () => {
        const v = $("setupPwd").value;
        let score = 0;
        if (v.length >= 8) score += 1;
        if (v.length >= 12) score += 1;
        if (/[A-Za-z]/.test(v) && /\\d/.test(v)) score += 1;
        if (/[^A-Za-z0-9]/.test(v)) score += 1;
        const fill = $("setupStrengthFill");
        const label = $("setupStrengthLabel");
        const colors = ["#ef4444", "#ef4444", "#f59e0b", "#10b981", "#10b981"];
        const texts = ["至少8位含字母与数字", "强度：弱", "强度：中", "强度：强", "强度：极强"];
        fill.style.width = (score * 25) + "%";
        fill.style.background = colors[score];
        label.textContent = texts[score];
      });

      // Auth Forms
      $("setupForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        setAuthAlert("");
        const pwd = $("setupPwd").value;
        if (pwd !== $("setupPwd2").value) {
          setAuthAlert("两次输入的密码不一致");
          return;
        }
        try {
          $("setupSubmitBtn").disabled = true;
          const res = await api("/v1/admin/auth/setup", {
            method: "POST",
            body: JSON.stringify({
              username: $("setupUser").value.trim(),
              password: pwd,
              setup_token: $("setupToken").value.trim(),
            }),
          });
          enterConsole(res.username);
          await loadAll();
          toast("管理员初始化成功，欢迎使用 NotifyHub！");
        } catch (err) {
          if (err.status === 429 && err.data && err.data.retry_after_seconds) {
            setAuthAlert("尝试过多，请等待 " + err.data.retry_after_seconds + " 秒后重试");
          } else {
            setAuthAlert(friendlyError(err));
          }
        } finally {
          $("setupSubmitBtn").disabled = false;
        }
      });

      $("loginForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        setAuthAlert("");
        try {
          $("loginSubmitBtn").disabled = true;
          const res = await api("/v1/admin/auth/login", {
            method: "POST",
            body: JSON.stringify({
              username: $("loginUser").value.trim(),
              password: $("loginPwd").value,
              remember: $("loginRemember").checked,
            }),
          });
          $("loginPwd").value = "";
          enterConsole(res.username);
          await loadAll();
        } catch (err) {
          if (err.status === 429 && err.data && err.data.retry_after_seconds) {
            startLockCountdown(err.data.retry_after_seconds);
          } else {
            setAuthAlert(friendlyError(err));
            $("loginSubmitBtn").disabled = false;
          }
        }
      });

      $("showResetBtn").addEventListener("click", () => showAuthScreen("reset"));
      $("backToLoginBtn").addEventListener("click", () => showAuthScreen("login"));

      $("resetForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        setAuthAlert("");
        try {
          $("resetSubmitBtn").disabled = true;
          await api("/v1/admin/auth/reset-password", {
            method: "POST",
            body: JSON.stringify({
              master_token: $("resetMasterToken").value.trim(),
              new_username: $("resetNewUser").value.trim() || undefined,
              new_password: $("resetNewPwd").value,
            }),
          });
          $("resetMasterToken").value = "";
          $("resetNewPwd").value = "";
          showAuthScreen("login");
          setAuthAlert("密码已重设，请使用新密码登录", true);
        } catch (err) {
          setAuthAlert(friendlyError(err));
        } finally {
          $("resetSubmitBtn").disabled = false;
        }
      });

      $("logoutBtn").addEventListener("click", async () => {
        try { await api("/v1/admin/auth/logout", { method: "POST" }); } catch {}
        showAuthScreen("login");
        toast("已安全退出登录");
      });

      $("themeToggleBtn").addEventListener("click", () => {
        const cur = document.documentElement.getAttribute("data-theme") || "dark";
        const next = cur === "dark" ? "light" : "dark";
        document.documentElement.setAttribute("data-theme", next);
        localStorage.setItem(THEME_KEY, next);
      });

      $("refreshBtn").addEventListener("click", () => loadAll().then(() => toast("已刷新")).catch((e) => toast(friendlyError(e), true)));
      document.querySelectorAll(".nav-btn").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));

      // Modal open triggers
      $("openTargetModalBtn").addEventListener("click", openTargetCreate);
      $("openKeyModalBtn").addEventListener("click", openKeyCreate);
      $("openRuleModalBtn").addEventListener("click", openRuleCreate);
      $("openTplModalBtn").addEventListener("click", openTplCreate);
      $("tProvider").addEventListener("change", syncTargetProviderFields);
      $("tplTitle").addEventListener("input", renderTplPreview);
      $("tplMessage").addEventListener("input", renderTplPreview);

      // Save Target
      $("saveTargetBtn").addEventListener("click", async () => {
        try {
          const provider = $("tProvider").value;
          let config;
          if (provider === "telegram") {
            config = { chat_id: $("tChatId").value.trim(), thread_id: $("tThreadId").value ? Number($("tThreadId").value) : undefined };
          } else {
            const rawH = $("tWhHeaders").value.trim();
            config = {
              url: $("tWhUrl").value.trim(),
              method: $("tWhMethod").value || "POST",
              headers: rawH ? JSON.parse(rawH) : undefined,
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
          closeModal("targetModal");
          toast("目标保存成功");
          await loadAll();
        } catch (err) { toast(friendlyError(err), true); }
      });

      $("targetsTable").addEventListener("click", async (e) => {
        const btn = e.target.closest("button");
        if (!btn) return;
        const slug = btn.dataset.slug;
        try {
          if (btn.dataset.act === "edit-target") {
            const t = state.targets.find((i) => i.slug === slug);
            if (!t) return;
            $("targetModalTitle").textContent = "编辑通知目标 · " + slug;
            $("tSlug").value = t.slug;
            $("tSlug").disabled = true;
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
            openModal("targetModal");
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
        } catch (err) { toast(friendlyError(err), true); }
      });

      // Save Key
      $("saveKeyBtn").addEventListener("click", async () => {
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
            closeModal("keyModal");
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
          closeModal("keyModal");
          const keyVal = res.plaintext_key;
          const dsn = location.origin.replace("://", "://" + keyVal + "@") + "/v1/notify" + (res.key.default_project ? "?project=" + encodeURIComponent(res.key.default_project) : "");
          $("newKeyBanner").classList.remove("hidden");
          $("newKeyBanner").innerHTML =
            '<div class="row" style="justify-content:space-between"><strong>🎉 新 API Key 已签发（明文仅展示这一次，请立即保存）</strong><button class="sm ghost" id="dismissKeyBannerBtn">关闭</button></div>' +
            '<pre>' + esc(keyVal) + '</pre>' +
            '<div class="muted" style="margin-top:8px">单行 DSN：<code>' + esc(dsn) + '</code></div>';
          $("dismissKeyBannerBtn").onclick = () => $("newKeyBanner").classList.add("hidden");
          $("genKey").value = keyVal;
          renderCodePreview();
          toast("Key 签发成功");
          await loadAll();
        } catch (err) { toast(friendlyError(err), true); }
      });

      $("keysTable").addEventListener("click", async (e) => {
        const btn = e.target.closest("button");
        if (!btn) return;
        const id = btn.dataset.id;
        try {
          if (btn.dataset.act === "edit-key") {
            const k = state.keys.find((i) => i.id === id);
            if (!k) return;
            state.editingKeyId = k.id;
            $("keyModalTitle").textContent = "编辑 API Key · " + k.name;
            $("saveKeyBtn").textContent = "保存修改";
            $("kName").value = k.name;
            $("kDefaultProject").value = k.default_project || "";
            $("kDefaultTarget").value = k.default_target || "";
            $("kAllowedTargets").value = (k.allowed_targets || ["*"]).join(",");
            $("kIpAllowlist").value = (k.ip_allowlist || []).join(",");
            $("kRateOverride").value = k.rate_limit_override || "";
            $("kAllowUrlPush").checked = !!k.allow_url_push;
            openModal("keyModal");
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
            toast("Key 已吊销");
            await loadAll();
          }
        } catch (err) { toast(friendlyError(err), true); }
      });

      // Save Rule
      $("saveRuleBtn").addEventListener("click", async () => {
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
            toast("路由规则已更新");
          } else {
            await api("/v1/admin/rules", { method: "POST", body });
            toast("路由规则已创建");
          }
          closeModal("ruleModal");
          await loadAll();
        } catch (err) { toast(friendlyError(err), true); }
      });

      $("rulesTable").addEventListener("click", async (e) => {
        const btn = e.target.closest("button");
        if (!btn) return;
        const id = btn.dataset.id;
        try {
          if (btn.dataset.act === "edit-rule") {
            const r = state.rules.find((i) => i.id === id);
            if (!r) return;
            state.editingRuleId = r.id;
            $("ruleModalTitle").textContent = "编辑路由规则";
            $("rName").value = r.name;
            $("rPriority").value = String(r.priority);
            $("rProject").value = r.match_project || "";
            $("rLevels").value = (r.match_levels || []).join(",");
            $("rTags").value = (r.match_tags || []).join(",");
            $("rTargets").value = (r.target_slugs || []).join(",");
            $("rSilent").value = r.force_silent === undefined ? "" : String(r.force_silent);
            $("rStop").checked = !!r.stop_on_match;
            openModal("ruleModal");
          } else if (btn.dataset.act === "del-rule") {
            await api("/v1/admin/rules/" + encodeURIComponent(id), { method: "DELETE" });
            toast("规则已删除");
            await loadAll();
          }
        } catch (err) { toast(friendlyError(err), true); }
      });

      // Save Template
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
          closeModal("tplModal");
          toast("模板已保存");
          await loadAll();
        } catch (err) { toast(friendlyError(err), true); }
      });

      $("templatesTable").addEventListener("click", async (e) => {
        const btn = e.target.closest("button");
        if (!btn) return;
        const slug = btn.dataset.slug;
        try {
          if (btn.dataset.act === "edit-tpl") {
            const t = state.templates.find((i) => i.slug === slug);
            if (!t) return;
            $("tplModalTitle").textContent = "编辑模板 · " + slug;
            $("tplSlug").value = t.slug;
            $("tplSlug").disabled = true;
            $("tplName").value = t.name;
            $("tplLevel").value = t.default_level;
            $("tplTitle").value = t.title_template;
            $("tplMessage").value = t.message_template;
            renderTplPreview();
            openModal("tplModal");
          } else if (btn.dataset.act === "del-tpl") {
            await api("/v1/admin/templates/" + encodeURIComponent(slug), { method: "DELETE" });
            toast("模板已删除");
            await loadAll();
          }
        } catch (err) { toast(friendlyError(err), true); }
      });

      // Deliveries filters & pagination
      $("filterLogsBtn").addEventListener("click", () => loadDeliveriesFiltered(true).catch((e) => toast(friendlyError(e), true)));
      $("prevLogsBtn").addEventListener("click", () => {
        state.deliveriesOffset = Math.max(0, state.deliveriesOffset - DELIVERIES_PAGE_SIZE);
        loadDeliveriesFiltered(false).catch((e) => toast(friendlyError(e), true));
      });
      $("nextLogsBtn").addEventListener("click", () => {
        if (state.deliveriesOffset + DELIVERIES_PAGE_SIZE < state.deliveriesTotal) {
          state.deliveriesOffset += DELIVERIES_PAGE_SIZE;
          loadDeliveriesFiltered(false).catch((e) => toast(friendlyError(e), true));
        }
      });

      // Code generator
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

      // Settings & Admin Security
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
          toast("全局策略已保存");
          await loadAll();
        } catch (err) { toast(friendlyError(err), true); }
      });

      $("savePasswordBtn").addEventListener("click", async () => {
        const np = $("secNewPwd").value;
        if (np !== $("secNewPwd2").value) {
          toast("两次输入的新密码不一致", true);
          return;
        }
        try {
          const res = await api("/v1/admin/auth/password", {
            method: "POST",
            body: JSON.stringify({
              current_password: $("secCurPwd").value,
              new_username: $("secNewUser").value.trim() || undefined,
              new_password: np,
            }),
          });
          $("secCurPwd").value = "";
          $("secNewUser").value = "";
          $("secNewPwd").value = "";
          $("secNewPwd2").value = "";
          enterConsole(res.username);
          toast("管理员账号密码已更新，其他设备会话已自动下线");
          await loadAll();
        } catch (err) { toast(friendlyError(err), true); }
      });

      $("sessionsTable").addEventListener("click", async (e) => {
        const btn = e.target.closest("button");
        if (!btn || btn.dataset.act !== "del-session") return;
        try {
          await api("/v1/admin/sessions/" + encodeURIComponent(btn.dataset.id), { method: "DELETE" });
          toast("该会话已下线");
          await loadAll();
        } catch (err) { toast(friendlyError(err), true); }
      });

      $("revokeOtherSessionsBtn").addEventListener("click", async () => {
        try {
          const res = await api("/v1/admin/sessions", { method: "DELETE" });
          toast("已注销其他 " + (res.revoked || 0) + " 个设备会话");
          await loadAll();
        } catch (err) { toast(friendlyError(err), true); }
      });

      // Bootstrap auth status on page load
      async function bootstrap() {
        try {
          const st = await api("/v1/admin/auth/status");
          if (st.authenticated) {
            enterConsole(st.username);
            await loadAll();
          } else if (!st.initialized) {
            showAuthScreen("setup");
          } else {
            showAuthScreen("login");
          }
        } catch (err) {
          showAuthScreen("login");
          setAuthAlert("无法获取认证状态：" + friendlyError(err));
        }
      }

      bootstrap();
    })();
  </script>
</body>
</html>`;
}
