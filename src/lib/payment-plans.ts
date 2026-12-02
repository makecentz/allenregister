// Payment plans let families split a class or camp registration into equal
// monthly payments. The first payment is charged at checkout.
export const PAYMENT_PLAN_MIN_CENTS = 10000;
export const PAYMENT_PLAN_OPTIONS = [2, 3] as const;

export type PaymentPlanOption = (typeof PAYMENT_PLAN_OPTIONS)[number];

export function isPaymentPlanOption(value: number): value is PaymentPlanOption {
  return (PAYMENT_PLAN_OPTIONS as readonly number[]).includes(value);
}

export function paymentPlanAvailable(totalCents: number) {
  return totalCents >= PAYMENT_PLAN_MIN_CENTS;
}

// Splits a total into equal monthly installments. Any leftover cents are
// added to the first payment so the plan always adds up to the total.
export function splitInstallments(totalCents: number, count: number) {
  if (!Number.isInteger(totalCents) || totalCents <= 0)
    throw new Error("A payment plan needs a positive total.");
  if (!Number.isInteger(count) || count < 2)
    throw new Error("A payment plan needs at least two payments.");
  const installmentCents = Math.floor(totalCents / count);
  const remainderCents = totalCents - installmentCents * count;
  return {
    installmentCents,
    remainderCents,
    firstPaymentCents: installmentCents + remainderCents,
  };
}
