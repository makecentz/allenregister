// Shared lists for the Allens Lane Mailer screens. The database checks the
// same values (see the drift test in src/lib/__tests__/database-values.test.ts).

export const CONTACT_STATUSES = [
  { value: "subscribed", label: "Subscribed" },
  { value: "pending", label: "Waiting to confirm" },
  { value: "unsubscribed", label: "Unsubscribed" },
  { value: "cleaned", label: "Cleaned (bounced)" },
] as const;

export const CONTACT_SOURCES: Record<string, string> = {
  account: "Allens Lane account",
  import: "Imported",
  signup_form: "Sign-up form",
  manual: "Added by staff",
};

export const AUTOMATION_TRIGGERS = [
  {
    value: "welcome",
    label: "Welcome new subscribers",
    delayLabel: "Days after they subscribe",
    help: "Sent to people who join through the sign-up form, an import or staff. Families with accounts are not included. Add several with different delays for a welcome series.",
  },
  {
    value: "class_reminder",
    label: "Class or camp reminder",
    delayLabel: "Days before the start date",
    help: "Sent to each confirmed family before their class or camp begins.",
  },
  {
    value: "class_followup",
    label: "After a class or camp",
    delayLabel: "Days after the end date",
    help: "A thank-you or a nudge toward the next session.",
  },
  {
    value: "membership_renewal",
    label: "Membership renewal reminder",
    delayLabel: "Days before the membership expires",
    help: "Sent to active members before their membership ends.",
  },
  {
    value: "donor_thank_you",
    label: "Donor thank-you",
    delayLabel: "Days after the gift",
    help: "A personal thank-you after each donation, separate from the receipt.",
  },
  {
    value: "registration_unfinished",
    label: "Unfinished registration",
    delayLabel: "Days after they stopped",
    help: "A friendly nudge when someone starts a registration but does not pay.",
  },
] as const;

export type SegmentFieldInput = "none" | "text" | "date" | "item" | "age" | "choice";

export const SEGMENT_FIELDS: {
  value: string;
  label: string;
  ops: { value: string; label: string; input: SegmentFieldInput }[];
  choices?: { value: string; label: string }[];
}[] = [
  { value: "tag", label: "Tag", ops: [{ value: "has", label: "has tag", input: "text" }, { value: "not_has", label: "does not have tag", input: "text" }] },
  { value: "program_type", label: "Took a class or camp", ops: [{ value: "is", label: "ever", input: "choice" }, { value: "since", label: "since", input: "date" }], choices: [{ value: "class", label: "Class" }, { value: "camp", label: "Camp" }] },
  { value: "enrolled_in", label: "Enrolled in", ops: [{ value: "in", label: "is enrolled in", input: "item" }, { value: "not_in", label: "is not enrolled in", input: "item" }] },
  { value: "child_age", label: "Has a child aged", ops: [{ value: "between", label: "between", input: "age" }] },
  { value: "member", label: "Membership", ops: [{ value: "is", label: "is", input: "choice" }], choices: [{ value: "active", label: "Active member" }, { value: "expired", label: "Lapsed member" }, { value: "never", label: "Never a member" }] },
  { value: "donor", label: "Donor", ops: [{ value: "ever", label: "has ever given", input: "none" }, { value: "since", label: "has given since", input: "date" }, { value: "never", label: "has never given", input: "none" }] },
  { value: "ticket_buyer", label: "Event tickets", ops: [{ value: "ever", label: "has ever bought", input: "none" }, { value: "since", label: "has bought since", input: "date" }, { value: "never", label: "has never bought", input: "none" }] },
  { value: "shop_customer", label: "Shop purchases", ops: [{ value: "ever", label: "has ever bought", input: "none" }, { value: "since", label: "has bought since", input: "date" }, { value: "never", label: "has never bought", input: "none" }] },
  { value: "opened", label: "Opened an email", ops: [{ value: "since", label: "since", input: "date" }, { value: "not_since", label: "not since", input: "date" }] },
  { value: "clicked", label: "Clicked an email", ops: [{ value: "since", label: "since", input: "date" }, { value: "not_since", label: "not since", input: "date" }] },
  { value: "subscribed_since", label: "Subscribed", ops: [{ value: "since", label: "since", input: "date" }] },
  { value: "source", label: "Came from", ops: [{ value: "is", label: "is", input: "choice" }], choices: Object.entries({ account: "Allens Lane account", import: "Imported", signup_form: "Sign-up form", manual: "Added by staff" }).map(([value, label]) => ({ value, label })) },
];

export const MERGE_TAGS = [
  { tag: "{{first_name}}", label: "First name" },
  { tag: "{{first_name|friend}}", label: "First name, or “friend”" },
  { tag: "{{last_name}}", label: "Last name" },
  { tag: "{{email}}", label: "Email address" },
  { tag: "{{class_name}}", label: "Class or camp (automations)" },
  { tag: "{{participant_name}}", label: "Student's first name (automations)" },
  { tag: "{{start_date}}", label: "Start date (class reminders)" },
  { tag: "{{membership_name}}", label: "Membership (renewals)" },
  { tag: "{{expires_on}}", label: "Expiry date (renewals)" },
  { tag: "{{donation_amount}}", label: "Gift amount (thank-yous)" },
  { tag: "{{unsubscribe_url}}", label: "Unsubscribe link" },
  { tag: "{{preferences_url}}", label: "Email preferences link" },
] as const;
