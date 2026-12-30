import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../src/auth";
import { dispatch, setupDatabase } from "./helpers";

function extractCookiePair(response: Response): string {
  const header = response.headers.get("set-cookie");
  if (!header) {
    throw new Error("Missing Set-Cookie header");
  }
  return header.split(";")[0];
}

describe("single-admin password auth, sessions & anti-brute-force", () => {
  beforeEach(async () => {
    await setupDatabase();
  });

  it("PBKDF2-SHA256 密码哈希与校验正确生效", async () => {
    const hash = await hashPassword("SecurePass123!");
    expect(hash.startsWith("pbkdf2_sha256$100000$")).toBe(true);
    expect(await verifyPassword("SecurePass123!", hash)).toBe(true);
    expect(await verifyPassword("WrongPass123!", hash)).toBe(false);
  });

  it("单管理员首次初始化、禁止重复注册、HttpOnly Session 与 CSRF 校验闭环", async () => {
    const ip = `198.51.100.${Math.floor(Math.random() * 100) + 1}`;

    // 1. 初始未初始化状态
    const status0 = await dispatch(new Request("https://example.com/v1/admin/auth/status"));
    expect(status0.status).toBe(200);
    expect(await status0.json()).toEqual({
      ok: true,
      initialized: false,
      authenticated: false,
    });

    // 2. 弱密码与错误授权码被拒绝
    const weakRes = await dispatch(
      new Request("https://example.com/v1/admin/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip },
        body: JSON.stringify({
          username: "xxsby",
          password: "onlyletters",
          setup_token: env.MASTER_TOKEN,
        }),
      }),
    );
    expect(weakRes.status).toBe(400);
    expect(await weakRes.json()).toMatchObject({ ok: false, error: "weak_password" });

    // 3. 正确初始化单管理员并下发 HttpOnly; SameSite=Strict; Secure Cookie
    const setupRes = await dispatch(
      new Request("https://example.com/v1/admin/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip },
        body: JSON.stringify({
          username: "xxsby",
          password: "MyPassword2026",
          setup_token: env.MASTER_TOKEN,
        }),
      }),
    );
    expect(setupRes.status).toBe(201);
    const setCookieHeader = setupRes.headers.get("set-cookie") ?? "";
    expect(setCookieHeader).toContain("nh_session=");
    expect(setCookieHeader).toContain("HttpOnly");
    expect(setCookieHeader).toContain("SameSite=Strict");
    expect(setCookieHeader).toContain("Secure");
    const cookiePair = extractCookiePair(setupRes);

    // 4. 严禁注册第二个管理员（单管理员硬约束 409）
    const dupSetup = await dispatch(
      new Request("https://example.com/v1/admin/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip },
        body: JSON.stringify({
          username: "hacker",
          password: "HackerPass123",
          setup_token: env.MASTER_TOKEN,
        }),
      }),
    );
    expect(dupSetup.status).toBe(409);
    expect(await dupSetup.json()).toMatchObject({ ok: false, error: "admin_already_initialized" });

    // 5. Cookie 会话访问 GET 管理接口成功，写操作缺 CSRF 头被拒绝
    const ovOk = await dispatch(
      new Request("https://example.com/v1/admin/overview", {
        headers: { Cookie: cookiePair },
      }),
    );
    expect(ovOk.status).toBe(200);

    const noCsrf = await dispatch(
      new Request("https://example.com/v1/admin/targets", {
        method: "POST",
        headers: { Cookie: cookiePair, "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: "default",
          name: "Default",
          provider: "telegram",
          config: { chat_id: "-1001" },
        }),
      }),
    );
    expect(noCsrf.status).toBe(403);
    expect(await noCsrf.json()).toMatchObject({ ok: false, error: "csrf_header_required" });

    const withCsrf = await dispatch(
      new Request("https://example.com/v1/admin/targets", {
        method: "POST",
        headers: {
          Cookie: cookiePair,
          "X-NotifyHub-CSRF": "1",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          slug: "default",
          name: "Default",
          provider: "telegram",
          config: { chat_id: "-1001" },
        }),
      }),
    );
    expect(withCsrf.status).toBe(200);

    // 6. 退出登录后原 Cookie 立即失效
    const logoutRes = await dispatch(
      new Request("https://example.com/v1/admin/auth/logout", {
        method: "POST",
        headers: { Cookie: cookiePair, "X-NotifyHub-CSRF": "1" },
      }),
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("set-cookie")).toContain("Max-Age=0");

    const afterLogout = await dispatch(
      new Request("https://example.com/v1/admin/overview", {
        headers: { Cookie: cookiePair },
      }),
    );
    expect(afterLogout.status).toBe(401);
  });

  it("登录连续 5 次输错触发 DO 15 分钟防爆破锁定（429 + Retry-After）", async () => {
    const setupIp = `198.51.100.${Math.floor(Math.random() * 50) + 110}`;
    const attackerIp = `203.0.113.${Math.floor(Math.random() * 80) + 10}`;
    const legitIp = `192.0.2.${Math.floor(Math.random() * 80) + 10}`;

    await dispatch(
      new Request("https://example.com/v1/admin/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": setupIp },
        body: JSON.stringify({
          username: "owner",
          password: "RightPassword99",
          setup_token: env.MASTER_TOKEN,
        }),
      }),
    );

    // 4 failures return 401 with decreasing remaining_attempts
    for (let i = 1; i <= 4; i += 1) {
      const bad = await dispatch(
        new Request("https://example.com/v1/admin/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json", "CF-Connecting-IP": attackerIp },
          body: JSON.stringify({ username: "owner", password: "WrongPassword1" }),
        }),
      );
      expect(bad.status).toBe(401);
      expect(await bad.json()).toMatchObject({
        ok: false,
        error: "invalid_credentials",
        remaining_attempts: 5 - i,
      });
    }

    // 5th failure hits limit -> 429 + retry_after_seconds
    const fifth = await dispatch(
      new Request("https://example.com/v1/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": attackerIp },
        body: JSON.stringify({ username: "owner", password: "WrongPassword1" }),
      }),
    );
    expect(fifth.status).toBe(429);
    expect(fifth.headers.get("retry-after")).toBeTruthy();
    expect(await fifth.json()).toMatchObject({
      ok: false,
      error: "too_many_login_attempts",
    });

    // Even valid password from locked IP is rejected with 429
    const blockedValid = await dispatch(
      new Request("https://example.com/v1/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": attackerIp },
        body: JSON.stringify({ username: "owner", password: "RightPassword99" }),
      }),
    );
    expect(blockedValid.status).toBe(429);

    // Legit IP can still sign in cleanly
    const legitLogin = await dispatch(
      new Request("https://example.com/v1/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": legitIp },
        body: JSON.stringify({ username: "owner", password: "RightPassword99" }),
      }),
    );
    expect(legitLogin.status).toBe(200);
    expect(await legitLogin.json()).toEqual({ ok: true, username: "owner" });
  });

  it("修改密码撤销旧会话，支持通过 MASTER_TOKEN 重设遗忘密码", async () => {
    const ip = `192.0.2.${Math.floor(Math.random() * 50) + 150}`;

    const setupRes = await dispatch(
      new Request("https://example.com/v1/admin/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip },
        body: JSON.stringify({
          username: "admin",
          password: "InitialPass123",
          setup_token: env.MASTER_TOKEN,
        }),
      }),
    );
    const oldCookie = extractCookiePair(setupRes);

    // Change password & username
    const changeRes = await dispatch(
      new Request("https://example.com/v1/admin/auth/password", {
        method: "POST",
        headers: {
          Cookie: oldCookie,
          "X-NotifyHub-CSRF": "1",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          current_password: "InitialPass123",
          new_username: "xxsby",
          new_password: "UpdatedPass456",
        }),
      }),
    );
    expect(changeRes.status).toBe(200);
    const freshCookie = extractCookiePair(changeRes);

    // Old cookie is revoked; fresh cookie works
    expect(
      (
        await dispatch(
          new Request("https://example.com/v1/admin/sessions", { headers: { Cookie: oldCookie } }),
        )
      ).status,
    ).toBe(401);

    const sessionsRes = await dispatch(
      new Request("https://example.com/v1/admin/sessions", { headers: { Cookie: freshCookie } }),
    );
    expect(sessionsRes.status).toBe(200);
    const sessionsJson = (await sessionsRes.json()) as {
      items: Array<{ username: string; is_current: boolean }>;
    };
    expect(sessionsJson.items).toHaveLength(1);
    expect(sessionsJson.items[0]).toMatchObject({ username: "xxsby", is_current: true });

    // Reset password using MASTER_TOKEN revokes all sessions
    const resetRes = await dispatch(
      new Request("https://example.com/v1/admin/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip },
        body: JSON.stringify({
          master_token: env.MASTER_TOKEN,
          new_password: "RecoveredPass789",
        }),
      }),
    );
    expect(resetRes.status).toBe(200);

    // Fresh cookie was revoked on reset
    expect(
      (
        await dispatch(
          new Request("https://example.com/v1/admin/overview", { headers: { Cookie: freshCookie } }),
        )
      ).status,
    ).toBe(401);

    // Login with recovered password works
    const loginRecovered = await dispatch(
      new Request("https://example.com/v1/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip },
        body: JSON.stringify({ username: "xxsby", password: "RecoveredPass789" }),
      }),
    );
    expect(loginRecovered.status).toBe(200);
  });
});
