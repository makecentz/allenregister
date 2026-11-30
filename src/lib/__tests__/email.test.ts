import { describe, expect, it, vi } from "vitest";
import { escapeEmailHtml, sendTransactionalEmail } from "@/lib/email";

const message = { to: "family@example.test", subject: "Hi", html: "<p>Hi</p>", text: "Hi" };

describe("email", () => {
  it("escapes anything a customer typed before it goes into HTML", () => {
    expect(escapeEmailHtml(`<script>alert("x")</script> & 'y'`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;",
    );
  });

  it("does nothing when email is not set up", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(sendTransactionalEmail(message)).resolves.toEqual({
      delivered: false,
      reason: "not_configured",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("skips messages with no recipient", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await sendTransactionalEmail({ ...message, to: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends through Resend when configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(sendTransactionalEmail(message)).resolves.toEqual({
      delivered: true,
      reason: undefined,
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(JSON.parse(init.body)).toMatchObject({ to: ["family@example.test"], subject: "Hi" });
  });

  it("never throws when Resend is down, so a paid order is never undone", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network")));
    await expect(sendTransactionalEmail(message)).resolves.toEqual({
      delivered: false,
      reason: "unavailable",
    });
  });
});
