export const PAYMENT_OPTIONS = [
  { value: "cash", label: "Cash" },
  { value: "check", label: "Check" },
  { value: "card_other", label: "External card reader" },
  { value: "stripe", label: "Stripe Checkout" },
  { value: "comp", label: "Complimentary" },
] as const;

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function posMoney(cents: number) {
  return dollars.format(cents / 100);
}
