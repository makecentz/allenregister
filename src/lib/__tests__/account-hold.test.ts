import { describe, expect, it } from "vitest";
import { isOpenToHeldAccounts } from "@/lib/account-hold";

describe("isOpenToHeldAccounts", () => {
  it("keeps the call-the-office page, sign-out, webhooks and unsubscribe open", () => {
    for (const path of ["/call-the-office", "/auth/logout", "/api/stripe/webhook", "/mailer/unsubscribe"])
      expect(isOpenToHeldAccounts(path)).toBe(true);
  });
  it("closes the rest of the site", () => {
    for (const path of ["/", "/account", "/classes", "/checkout", "/admin", "/call-the-office/x", "/authors"])
      expect(isOpenToHeldAccounts(path)).toBe(false);
  });
});
