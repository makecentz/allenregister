import { describe, expect, it } from "vitest";
import {
  PAYMENT_PLAN_MIN_CENTS,
  isPaymentPlanOption,
  paymentPlanAvailable,
  splitInstallments,
} from "@/lib/payment-plans";

describe("payment plans", () => {
  it("are offered from $100", () => {
    expect(PAYMENT_PLAN_MIN_CENTS).toBe(10000);
    expect(paymentPlanAvailable(9999)).toBe(false);
    expect(paymentPlanAvailable(10000)).toBe(true);
  });

  it("allow two or three payments only", () => {
    expect(isPaymentPlanOption(2)).toBe(true);
    expect(isPaymentPlanOption(3)).toBe(true);
    expect(isPaymentPlanOption(1)).toBe(false);
    expect(isPaymentPlanOption(4)).toBe(false);
  });

  it("put leftover cents on the first payment", () => {
    expect(splitInstallments(10000, 3)).toEqual({
      installmentCents: 3333,
      remainderCents: 1,
      firstPaymentCents: 3334,
    });
  });

  it("always add up to the total", () => {
    for (const total of [10000, 12345, 29999, 45001, 100000]) {
      for (const count of [2, 3]) {
        const plan = splitInstallments(total, count);
        expect(plan.firstPaymentCents + plan.installmentCents * (count - 1)).toBe(total);
        expect(plan.firstPaymentCents - plan.installmentCents).toBeLessThan(count);
      }
    }
  });

  it("reject impossible plans", () => {
    expect(() => splitInstallments(0, 2)).toThrow();
    expect(() => splitInstallments(100.5, 2)).toThrow();
    expect(() => splitInstallments(10000, 1)).toThrow();
  });
});
