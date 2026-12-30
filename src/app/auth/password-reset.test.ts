import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sendPasswordReset, updatePassword } from "./actions";
import { GET as confirm } from "./confirm/route";
import { requestPasswordReset } from "@/lib/password-reset";
import { createClient } from "@/lib/supabase/server";

const m = vi.hoisted(() => ({
  generate: vi.fn(),
  limits: vi.fn(),
  reset: vi.fn(),
  send: vi.fn(),
  verify: vi.fn(),
  exchange: vi.fn(),
  getUser: vi.fn(),
  update: vi.fn(),
  getCookie: vi.fn(),
  setCookie: vi.fn(),
  destination: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(url);
  },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: m.getCookie, set: m.setCookie }),
  headers: async () => new Headers({ origin: "https://untrusted.example", "x-forwarded-for": "192.0.2.1" }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ auth: { admin: { generateLink: m.generate } } }),
}));
vi.mock("@/lib/email-rate-limit", () => ({ allowEmailRequest: m.limits }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      resetPasswordForEmail: m.reset,
      verifyOtp: m.verify,
      exchangeCodeForSession: m.exchange,
      updateUser: m.update,
      getUser: m.getUser,
    },
  }),
}));
vi.mock("@/lib/after-sign-in", () => ({ afterSignInPath: m.destination }));

const user = { id: "new-session", email: "family@example.test" };
const auth = { data: { session: { user }, user }, error: null };
const site = "https://portal.example";
const flow = "badfd001-1122-4123-8055-123456789abc";
function fields(entries: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(entries)) form.set(key, value);
  return form;
}
const request = () => fields({ email: " FAMILY@EXAMPLE.TEST " });
const password = "  new password  ";
const change = () => fields({ password, confirmPassword: password, reset: flow });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", site);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only");
  vi.stubEnv("RESEND_API_KEY", "test-only");
  vi.stubGlobal("fetch", m.send);
  m.send.mockResolvedValue({ ok: true });
  m.limits.mockResolvedValue({ emailOk: true, requesterOk: true });
  m.generate.mockResolvedValue({
    data: { user, properties: { hashed_token: "one-time-token" } },
    error: null,
  });
  m.reset.mockResolvedValue({ error: null });
  m.verify.mockResolvedValue(auth);
  m.exchange.mockResolvedValue(auth);
  m.getUser.mockResolvedValue(auth);
  m.update.mockResolvedValue(auth);
  m.getCookie.mockReturnValue({ value: "recovery:one-time-token" });
  m.destination.mockResolvedValue("/account");
});

describe("password email", () => {
  it("uses the configured site, the account email and a recovery-only link", async () => {
    await expect(sendPasswordReset(request())).rejects.toThrow("/forgot-password?sent=1");
    expect(m.limits).toHaveBeenCalledWith("recovery:family@example.test", "recovery:192.0.2.1");
    expect(m.generate).toHaveBeenCalledWith({ type: "recovery", email: user.email });
    const sent = JSON.parse(m.send.mock.calls[0][1].body);
    expect(sent.to).toEqual([user.email]);
    expect(sent.text).toContain(site + "/auth/confirm?");
    expect(sent.text).toContain("type=recovery&token_hash=one-time-token");
    expect(sent.html).not.toContain("untrusted.example");
    expect(m.reset).not.toHaveBeenCalled();
  });

  it("does not announce whether the user exists", async () => {
    m.generate.mockResolvedValue({ error: { code: "user_not_found" } });
    await expect(sendPasswordReset(request())).rejects.toThrow("/forgot-password?sent=1");
    expect(m.send).not.toHaveBeenCalled();
  });

  it("validates addresses and limits requests before generating any tokens", async () => {
    await expect(sendPasswordReset(fields({ email: "bad" }))).rejects.toThrow("error=email");
    m.limits.mockResolvedValue({ emailOk: false, requesterOk: true });
    await expect(sendPasswordReset(request())).rejects.toThrow("error=limited");
    expect(m.generate).not.toHaveBeenCalled();
  });

  it("offers a browser-based retry on delivery rejection without issuing two links at once", async () => {
    m.send.mockResolvedValue({ ok: false });
    await expect(sendPasswordReset(request())).rejects.toThrow("delivery=browser&error=retry");
    expect(m.reset).not.toHaveBeenCalled();
    const retry = request();
    retry.set("delivery", "browser");
    await expect(sendPasswordReset(retry)).rejects.toThrow("sent=1&delivery=browser");
    expect(m.reset).toHaveBeenCalledWith(user.email, {
      redirectTo: site + "/auth/confirm?next=%2Fupdate-password",
    });
    expect(m.generate).toHaveBeenCalledTimes(1);
  });

  it("never ties a staff recipient's link to the sender's browser", async () => {
    const client = await createClient();
    expect(await requestPasswordReset(client, user.email, null, "staff")).toBe("sent");
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await requestPasswordReset(client, user.email, null, "staff")).toBe("unavailable");
    expect(m.reset).not.toHaveBeenCalled();
  });
});

describe("reset links and password changes", () => {
  it.each(["recovery", "invite"])(
    "keeps a %s token server-side until the form is submitted",
    async (type) => {
      const result = await confirm(
        new NextRequest(site + "/auth/confirm?type=" + type + "&token_hash=one-time-token"),
      );
      const url = new URL(result.headers.get("location")!);
      expect(url.pathname).toBe("/update-password");
      expect(url.href).not.toContain("one-time-token");
      expect(result.cookies.get("allens-reset-" + url.searchParams.get("reset"))).toMatchObject({
        value: type + ":one-time-token",
        path: "/update-password",
        httpOnly: true,
        secure: true,
      });
      expect(m.verify).not.toHaveBeenCalled();
      m.getCookie.mockReturnValue({ value: type + ":one-time-token" });
      await expect(updatePassword(change())).rejects.toThrow("/account");
      expect(m.verify).toHaveBeenCalledWith({ type, token_hash: "one-time-token" });
      expect(m.update).toHaveBeenCalledWith({ password });
      expect(m.setCookie).toHaveBeenCalledWith(
        "allens-reset-" + flow,
        "",
        expect.objectContaining({ maxAge: 0 }),
      );
    },
  );

  it("supports native recovery codes and reports an expired code", async () => {
    const url = site + "/auth/confirm?code=sample&next=%2Fupdate-password";
    const success = await confirm(new NextRequest(url));
    expect(success.headers.get("location")).toBe(site + "/update-password");
    expect(m.exchange).toHaveBeenCalledWith("sample");
    m.exchange.mockResolvedValue({ error: { code: "bad_code_verifier" } });
    expect((await confirm(new NextRequest(url))).headers.get("location")).toBe(
      site + "/forgot-password?error=expired",
    );
  });
  it("preserves the one-time link on mismatched passwords", async () => {
    const form = change();
    form.set("confirmPassword", "different");
    await expect(updatePassword(form)).rejects.toThrow("reset=" + flow + "&error=mismatch");
    expect(m.verify).not.toHaveBeenCalled();
    expect(m.setCookie).not.toHaveBeenCalled();
  });
  it("does not change another signed-in user's password when a link is missing, expired or reused", async () => {
    m.getCookie.mockReturnValueOnce(undefined);
    await expect(updatePassword(change())).rejects.toThrow("error=expired");
    m.verify.mockResolvedValue({ data: { session: null, user: null }, error: { code: "otp_expired" } });
    await expect(updatePassword(change())).rejects.toThrow("error=expired");
    expect(m.update).not.toHaveBeenCalled();
    expect(m.getUser).not.toHaveBeenCalled();
  });
  it("rechecks the signed-in identity for an exchanged code and sends staff to their dashboard", async () => {
    const form = fields({ account: "stale", password, confirmPassword: password });
    await expect(updatePassword(form)).rejects.toThrow("error=expired");
    expect(m.update).not.toHaveBeenCalled();
    form.set("account", user.id);
    m.destination.mockResolvedValue("/admin");
    await expect(updatePassword(form)).rejects.toThrow("/admin");
    expect(m.destination).toHaveBeenCalledWith(expect.anything(), user.id);
  });
  it("lets someone retry with a different password after successful token verification", async () => {
    m.update.mockResolvedValue({ error: { code: "same_password" } });
    await expect(updatePassword(change())).rejects.toThrow("/update-password?error=same");
  });
});
