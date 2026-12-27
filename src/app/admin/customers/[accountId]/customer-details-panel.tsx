import { saveCustomerDetails } from "./actions";

export type CustomerDetails = {
  salutation: string | null;
  gender: string | null;
  birth_date: string | null;
  phone: string | null;
  other_phone: string | null;
  other_email: string | null;
  street: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  emergency_contact: string | null;
  other_adults: string | null;
  company: string | null;
  job_title: string | null;
  do_not_contact: boolean;
  customer_since: string | null;
  balance_cents: number | null;
  credit_hold: boolean;
};

// Order, labels and longest allowed values, matching the customer_details table.
const FIELDS: [Exclude<keyof CustomerDetails, "do_not_contact" | "balance_cents" | "credit_hold">, string, number | "date"][] = [
  ["phone", "Phone", 40],
  ["other_phone", "Other phone", 60],
  ["other_email", "Other email", 254],
  ["street", "Street address", 250],
  ["city", "City", 100],
  ["state", "State", 50],
  ["zip", "ZIP code", 25],
  ["emergency_contact", "Emergency contact", 1100],
  ["other_adults", "Other adults in the household", 1000],
  ["salutation", "Salutation", 40],
  ["gender", "Gender", 40],
  ["birth_date", "Birth date", "date"],
  ["company", "Company", 200],
  ["job_title", "Job title", 100],
  ["customer_since", "Customer since", "date"],
];
export const DETAIL_COLUMNS = [...FIELDS.map(([field]) => field), "do_not_contact", "balance_cents", "credit_hold"].join(",");

const money = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

// Contact and personal details staff keep on a customer, with a form to edit them.
export function CustomerDetailsPanel({ accountId, details }: { accountId: string; details: CustomerDetails | null }) {
  return (
    <article className="customer-camper">
      <dl>
        {FIELDS.map(([field, label]) => (
          <div key={field}>
            <dt>{label}</dt>
            <dd>{details?.[field] || "—"}</dd>
          </div>
        ))}
        <div>
          <dt>Do not contact</dt>
          <dd>{details?.do_not_contact ? "Yes" : "No"}</dd>
        </div>
        <div>
          <dt>Account balance</dt>
          <dd>{details?.balance_cents == null ? "—" : money(details.balance_cents)}</dd>
        </div>
        <div>
          <dt>Credit hold</dt>
          <dd>{details?.credit_hold ? "Yes" : "No"}</dd>
        </div>
      </dl>
      <details className="customer-details-edit">
        <summary>Edit details</summary>
        <form action={saveCustomerDetails}>
          <input name="accountId" type="hidden" value={accountId} />
          {FIELDS.map(([field, label, limit]) => (
            <label key={field}>
              {label}
              <input
                defaultValue={details?.[field] ?? ""}
                maxLength={limit === "date" ? undefined : limit}
                name={field}
                type={limit === "date" ? "date" : "text"}
              />
            </label>
          ))}
          <label>
            Account balance (USD)
            <input
              defaultValue={details?.balance_cents == null ? "" : (details.balance_cents / 100).toFixed(2)}
              inputMode="decimal"
              name="balance"
            />
          </label>
          <label className="customer-details-check">
            <input defaultChecked={details?.credit_hold ?? false} name="credit_hold" type="checkbox" value="yes" />
            Credit hold
          </label>
          <label className="customer-details-check">
            <input defaultChecked={details?.do_not_contact ?? false} name="do_not_contact" type="checkbox" value="yes" />
            Do not contact
          </label>
          <button className="button button-primary">Save details</button>
        </form>
      </details>
    </article>
  );
}
