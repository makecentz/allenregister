import {
  PAYMENT_PLAN_OPTIONS,
  paymentPlanAvailable,
  splitInstallments,
} from "@/lib/payment-plans";

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export function PromoCodeField() {
  return (
    <label className="gift-code-field">
      Promo code <span>(optional)</span>
      <input
        autoCapitalize="characters"
        autoComplete="off"
        name="promoCode"
        placeholder="SPRING25"
      />
    </label>
  );
}

// Offers monthly installments for class and camp registrations above the
// payment plan minimum.
export function PaymentOptionField({ priceCents }: { priceCents: number }) {
  if (!paymentPlanAvailable(priceCents)) return null;
  return (
    <fieldset className="payment-option-field">
      <legend>How would you like to pay?</legend>
      <label>
        <input defaultChecked name="paymentOption" type="radio" value="full" />
        Pay in full today
      </label>
      {PAYMENT_PLAN_OPTIONS.map((count) => {
        const { installmentCents } = splitInstallments(priceCents, count);
        return (
          <label key={count}>
            <input name="paymentOption" type="radio" value={String(count)} />
            {count} monthly payments of about{" "}
            {money.format(installmentCents / 100)}
          </label>
        );
      })}
      <small>
        The first payment is charged today and the rest are charged monthly to
        the same card. Discounts are applied before the balance is split.
      </small>
    </fieldset>
  );
}

// Lets a family spend household account credit. Credit covers what is left
// after promo codes, scholarships and gift certificates.
export function AccountCreditField({ availableCents }: { availableCents?: number | null }) {
  if (!availableCents || availableCents <= 0) return null;
  return (
    <label className="check-label account-credit-field">
      <input defaultChecked name="useCredit" type="checkbox" value="yes" /> Use my
      account credit ({money.format(availableCents / 100)} available)
    </label>
  );
}
