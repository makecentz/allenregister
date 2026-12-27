"use client";

import Link from "next/link";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  beginProductCheckout,
  beginRegistrationCheckout,
} from "@/app/checkout/actions";
import {
  PaymentOptionField,
  PromoCodeField,
  AccountCreditField,
} from "@/components/checkout-fields";

export type CartItem = {
  id: string;
  title: string;
  itemType: "class" | "camp" | "product" | "membership";
  priceCents: number;
  quantity: number;
};
type CartContextValue = {
  items: CartItem[];
  addItem: (item: Omit<CartItem, "quantity">) => "added" | "existing";
  removeItem: (id: string) => void;
  count: number;
  total: number;
};
const CartContext = createContext<CartContextValue | null>(null);
const storageKey = "allens-lane-cart";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const rawCart = useSyncExternalStore(
    (notify) => {
      window.addEventListener("storage", notify);
      window.addEventListener("allens-lane-cart-change", notify);
      return () => {
        window.removeEventListener("storage", notify);
        window.removeEventListener("allens-lane-cart-change", notify);
      };
    },
    () => window.localStorage.getItem(storageKey) ?? "[]",
    () => "[]",
  );
  const items = useMemo<CartItem[]>(() => {
    try {
      return JSON.parse(rawCart);
    } catch {
      return [];
    }
  }, [rawCart]);
  const writeItems = (next: CartItem[]) => {
    window.localStorage.setItem(storageKey, JSON.stringify(next));
    window.dispatchEvent(new Event("allens-lane-cart-change"));
  };
  const value = useMemo<CartContextValue>(
    () => ({
      items,
      addItem: (item) => {
        const existing = items.find((entry) => entry.id === item.id);
        if (!existing) {
          writeItems([...items, { ...item, quantity: 1 }]);
          return "added";
        }
        if (item.itemType === "product") {
          writeItems(
            items.map((entry) =>
              entry.id === item.id
                ? { ...entry, quantity: entry.quantity + 1 }
                : entry,
            ),
          );
          return "added";
        }
        return "existing";
      },
      removeItem: (id) => writeItems(items.filter((item) => item.id !== id)),
      count: items.reduce((sum, item) => sum + item.quantity, 0),
      total: items.reduce(
        (sum, item) => sum + item.priceCents * item.quantity,
        0,
      ),
    }),
    [items],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

function useCart() {
  const cart = useContext(CartContext);
  if (!cart) throw new Error("CartProvider is missing");
  return cart;
}

export function CartLink() {
  const { count } = useCart();
  return (
    <Link aria-label={count ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : "Cart"} className="cart-link" href="/cart">
      <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 3h2l2.5 11.5a2 2 0 0 0 2 1.5h9.7a2 2 0 0 0 2-1.6L22 7H5" />
        <circle cx="9" cy="20" r="1.25" />
        <circle cx="18" cy="20" r="1.25" />
      </svg>
      {count > 0 && <span aria-hidden="true" className="cart-count">{count}</span>}
    </Link>
  );
}

export function CartAddButton({
  item,
  label = "Add to cart",
  unavailableLabel = "Unavailable",
}: {
  item: Omit<CartItem, "quantity"> | null;
  label?: string;
  unavailableLabel?: string;
}) {
  const { addItem } = useCart();
  const [result, setResult] = useState<"added" | "existing" | null>(null);
  if (!item)
    return (
      <button className="button button-primary" disabled>
        {unavailableLabel}
      </button>
    );
  return (
    <div className="cart-add-action">
      <button
        className="button button-primary"
        onClick={() => setResult(addItem(item))}
        type="button"
      >
        {result === "added" ? "Added to cart" : label}
      </button>
      {result ? (
        <p aria-live="polite" className="cart-add-confirmation">
          {result === "added"
            ? `${item.title} is in your cart.`
            : `${item.title} is already in your cart.`}{" "}
          <Link href="/cart">View cart</Link>
        </p>
      ) : null}
    </div>
  );
}

type CartRegistration = {
  id: string;
  catalogItemId: string;
  status: "draft" | "confirmed" | "cancelled";
  /** What a draft costs today, when the member price or a saved price differs. */
  priceCents?: number;
  memberPrice?: boolean;
};

export function CartContents({
  signedIn,
  registrations = [],
  scholarshipPercent,
  creditCents,
  returnTo,
}: {
  signedIn?: boolean;
  registrations?: CartRegistration[];
  scholarshipPercent?: number | null;
  creditCents?: number | null;
  returnTo?: "checkout";
}) {
  const { items, removeItem } = useCart();
  const draftFor = (itemId: string) =>
    registrations.find((entry) => entry.catalogItemId === itemId && entry.status === "draft");
  const priceOf = (item: { id: string; priceCents: number }) => draftFor(item.id)?.priceCents ?? item.priceCents;
  const money = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  });
  const purchasableItems = items.filter(
    (item) => item.itemType === "product" || item.itemType === "membership",
  );
  const experienceItems = items.filter(
    (item) => item.itemType === "class" || item.itemType === "camp",
  );
  const commerceTotal = purchasableItems.reduce(
    (sum, item) => sum + item.priceCents * item.quantity,
    0,
  );
  const experienceTotal = experienceItems.reduce(
    (sum, item) => sum + priceOf(item) * item.quantity,
    0,
  );
  if (!items.length)
    return (
      <section className="cart-empty">
        <h1>Your cart is ready when you are.</h1>
        <p>
          Browse classes, camp, and the shop—nothing requires an account until
          checkout.
        </p>
        <Link className="button button-primary" href="/classes">
          Browse experiences
        </Link>
      </section>
    );
  return (
    <section className="cart-panel">
      <div className="cart-items">
        {items.map((item) => (
          <article key={item.id}>
            <div>
              <p className="eyebrow">{item.itemType}</p>
              <h2>{item.title}</h2>
              <p>
                {item.quantity} × {money.format(priceOf(item) / 100)}
                {draftFor(item.id)?.memberPrice ? " (member price)" : null}
              </p>
            </div>
            <button onClick={() => removeItem(item.id)}>Remove</button>
          </article>
        ))}
      </div>
      <aside>
        <p className="eyebrow">Order summary</p>
        <strong>{money.format((commerceTotal + experienceTotal) / 100)}</strong>
        {purchasableItems.length ? (
          <p>
            <b>Shop & membership checkout:</b>{" "}
            {money.format(commerceTotal / 100)}
          </p>
        ) : null}
        {experienceItems.length ? (
          <div className="experience-checkout">
            <p>
              <b>Class & camp registration:</b>{" "}
              {money.format(experienceTotal / 100)}
            </p>
            <p>
              Choose a participant for each class or camp. Each experience is
              paid separately after its registration is saved.
            </p>
            {signedIn && scholarshipPercent ? (
              <p className="scholarship-note">
                Your {scholarshipPercent}% scholarship is applied automatically
                to class and camp registrations at checkout.
              </p>
            ) : null}
            {signedIn
              ? experienceItems.map((item) => {
                  const registration = registrations.find(
                    (entry) => entry.catalogItemId === item.id,
                  );
                  if (registration?.status === "confirmed")
                    return (
                      <p className="registration-status" key={item.id}>
                        Confirmed: {item.title}
                      </p>
                    );
                  if (registration?.status === "draft")
                    return (
                      <form action={beginRegistrationCheckout} key={item.id}>
                        <input
                          name="registrationId"
                          type="hidden"
                          value={registration.id}
                        />
                        {returnTo ? (
                          <input name="returnTo" type="hidden" value={returnTo} />
                        ) : null}
                        <PromoCodeField />
                        <label className="gift-code-field">
                          Gift certificate code <span>(optional)</span>
                          <input
                            autoCapitalize="characters"
                            name="giftCertificateCode"
                            placeholder="ALAC-XXXX"
                          />
                        </label>
                        <AccountCreditField availableCents={creditCents} />
                        <PaymentOptionField priceCents={priceOf(item)} />
                        <button className="button">
                          Pay registration: {item.title}
                        </button>
                      </form>
                    );
                  return (
                    <Link
                      className="button"
                      href={`/register/${item.id}?next=/checkout`}
                      key={item.id}
                    >
                      Choose participant: {item.title}
                    </Link>
                  );
                })
              : null}
          </div>
        ) : null}
        <p>
          {signedIn
            ? "Shop items and memberships are completed through Stripe’s secure checkout."
            : "Sign in only when you’re ready to complete checkout."}
        </p>
        {signedIn && purchasableItems.length ? (
          <form action={beginProductCheckout}>
            <input
              name="cart"
              type="hidden"
              value={JSON.stringify(purchasableItems)}
            />
            <PromoCodeField />
            <label className="gift-code-field">
              Gift certificate code <span>(optional)</span>
              <input
                autoCapitalize="characters"
                name="giftCertificateCode"
                placeholder="ALAC-XXXX"
              />
            </label>
            <AccountCreditField availableCents={creditCents} />
            <button className="button button-primary">Pay securely</button>
          </form>
        ) : signedIn && !experienceItems.length ? (
          <Link className="button button-primary" href="/classes">
            Choose an experience
          </Link>
        ) : !signedIn ? (
          <Link className="button button-primary" href="/checkout">
            Checkout
          </Link>
        ) : null}
      </aside>
    </section>
  );
}
