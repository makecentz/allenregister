import {
  CAMP_AGE_GROUPS,
  camperDetailsFromRow,
  EMPTY_CAMPER_DETAILS,
  GENDERS,
  GRADES_COMPLETED,
  missingCamperDocuments,
  type CamperDetails,
  type CamperProfileRow,
} from "@/lib/camp";
import type { CamperDocument } from "@/lib/camper-documents";
import { saveCamperDetails } from "./actions";

export type HouseholdMember = {
  id: string;
  first_name: string;
  last_name: string;
  birth_date: string | null;
  gender: string | null;
  is_account_holder: boolean;
};
type Guardian = { name: string; phone: string; email: string };
type Field = {
  key: keyof CamperDetails;
  label: string;
  type?: "tel" | "email" | "area" | "check";
  max?: number;
  options?: { value: string; label: string }[];
};

const same = (values: string[]) => values.map((value) => ({ value, label: value }));
const YES_NO = [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }];

// The camp registration form's questions, in the same order and sections.
const SECTIONS: { title: string; fields: Field[] }[] = [
  {
    title: "Camper",
    fields: [
      { key: "ageGroup", label: "Age group", options: CAMP_AGE_GROUPS.map((value) => ({ value, label: `Ages ${value}` })) },
      { key: "gender", label: "Gender", options: same(GENDERS) },
      { key: "gradeCompleted", label: "Grade completed", options: same(GRADES_COMPLETED) },
      { key: "completedSchoolYear", label: "Completed a full school year", options: YES_NO },
      { key: "pottyTrained", label: "Fully potty trained", options: YES_NO },
    ],
  },
  {
    title: "Health",
    fields: [
      { key: "allergies", label: "Allergies", type: "area", max: 2000 },
      { key: "requiresMedication", label: "Needs medication during camp", options: YES_NO },
      { key: "medicationName", label: "Medication name(s)", max: 200 },
      { key: "medicationDosage", label: "Dosage", max: 200 },
      { key: "medicationFrequency", label: "Frequency / time", max: 200 },
      { key: "medicationInstructions", label: "Administration instructions", type: "area", max: 2000 },
      { key: "physicianName", label: "Doctor's name", max: 200 },
      { key: "physicianPhone", label: "Doctor's phone", type: "tel", max: 40 },
      { key: "medicalNotes", label: "Medical conditions or health concerns", type: "area", max: 4000 },
    ],
  },
  {
    title: "Contacts and pickup",
    fields: [
      { key: "guardianName", label: "Primary guardian name", max: 200 },
      { key: "guardianPhone", label: "Primary guardian mobile phone", type: "tel", max: 40 },
      { key: "guardianEmail", label: "Primary guardian email", type: "email", max: 254 },
      { key: "emergencyName", label: "Emergency contact name", max: 200 },
      { key: "emergencyPhone", label: "Emergency contact phone", type: "tel", max: 40 },
      { key: "emergencyRelationship", label: "Emergency contact relationship", max: 100 },
      { key: "authorizedPickups", label: "Authorized pick-up list", type: "area", max: 2000 },
      { key: "photoPermission", label: "Photo waiver", type: "check" },
    ],
  },
  {
    title: "About the camper",
    fields: [
      { key: "friendRequests", label: "Friend requests", max: 500 },
      { key: "behavioralNotes", label: "Behavioral notes", type: "area", max: 2000 },
    ],
  },
];

// The old system says Female and Male; the camp form says Girl and Boy.
const formGender = (value: string | null) => ({ Female: "Girl", Male: "Boy" })[value ?? ""] ?? value ?? "";
// A checkbox is yes when checked and no otherwise, answered or not.
const shown = (field: Field, value: string) =>
  field.type === "check" ? (value === "yes" ? "Yes" : "No") : field.options?.find((option) => option.value === value)?.label ?? (value || "—");

// One person in the household. Clicking the name opens everything the camp
// registration form asks, with a form for staff to edit it.
export function CamperPanel({
  accountId,
  kid,
  form,
  documents,
  guardian,
  open,
}: {
  accountId: string;
  kid: HouseholdMember;
  form: (CamperProfileRow & { medications?: string | null }) | null;
  documents: CamperDocument[];
  guardian: Guardian;
  open: boolean;
}) {
  const name = `${kid.first_name} ${kid.last_name}`;
  const details = form ? camperDetailsFromRow(form) : EMPTY_CAMPER_DETAILS;
  const view: CamperDetails = { ...details, gender: details.gender || (kid.gender ?? "") };
  const draft: CamperDetails = {
    ...details,
    gender: details.gender || formGender(kid.gender),
    guardianName: details.guardianName || guardian.name,
    guardianPhone: details.guardianPhone || guardian.phone,
    guardianEmail: details.guardianEmail || guardian.email,
  };
  const missing = missingCamperDocuments(documents.map((entry) => entry.kind));

  return (
    <details className="customer-camper camper-panel" id={`camper-${kid.id}`} open={open}>
      <summary>
        <h3>
          {name}
          {form ? <span>Camper</span> : null}
        </h3>
        <small>
          {kid.birth_date ? `Born ${kid.birth_date}` : "No birth date"}
          {kid.is_account_holder ? " · Account holder" : form ? "" : " · No camp form yet"}
        </small>
      </summary>
      {kid.is_account_holder ? (
        <p>The account holder&apos;s information is under Customer details.</p>
      ) : (
        <>
          {SECTIONS.map((section) => (
            <section key={section.title}>
              <h4>{section.title}</h4>
              <dl>
                {section.fields.map((field) => (
                  <div key={field.key}>
                    <dt>{field.label}</dt>
                    <dd>{shown(field, view[field.key])}</dd>
                  </div>
                ))}
                {section.title === "Health" && form?.medications ? (
                  <div>
                    <dt>Medications (earlier form)</dt>
                    <dd>{form.medications}</dd>
                  </div>
                ) : null}
              </dl>
            </section>
          ))}
          <section>
            <h4>Documents</h4>
            <dl>
              {documents.map((entry) => (
                <div key={entry.kind}>
                  <dt>{entry.label}</dt>
                  <dd>
                    {entry.url ? (
                      <a href={entry.url} rel="noreferrer" target="_blank">
                        {entry.name}
                      </a>
                    ) : (
                      entry.name
                    )}
                  </dd>
                </div>
              ))}
              {missing.map((entry) => (
                <div key={entry.kind}>
                  <dt>{entry.label}</dt>
                  <dd>Not uploaded</dd>
                </div>
              ))}
            </dl>
          </section>
          <details className="customer-details-edit">
            <summary>Edit details</summary>
            <form action={saveCamperDetails}>
              <input name="accountId" type="hidden" value={accountId} />
              <input name="participantId" type="hidden" value={kid.id} />
              <label>
                First name
                <input defaultValue={kid.first_name} maxLength={100} name="firstName" required />
              </label>
              <label>
                Last name
                <input defaultValue={kid.last_name} maxLength={100} name="lastName" required />
              </label>
              <label>
                Birth date
                <input defaultValue={kid.birth_date ?? ""} name="birthDate" type="date" />
              </label>
              {SECTIONS.flatMap((section) => section.fields).map((field) => {
                const value = draft[field.key];
                if (field.type === "check")
                  return (
                    <label className="customer-details-check" key={field.key}>
                      <input defaultChecked={value === "yes"} name={field.key} type="checkbox" value="yes" />
                      {field.label} (checked means yes)
                    </label>
                  );
                return (
                  <label key={field.key}>
                    {field.label}
                    {field.options ? (
                      <select defaultValue={value} name={field.key}>
                        <option value="">Not answered</option>
                        {field.options.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                        {value && !field.options.some((option) => option.value === value) ? <option>{value}</option> : null}
                      </select>
                    ) : field.type === "area" ? (
                      <textarea defaultValue={value} maxLength={field.max} name={field.key} rows={3} />
                    ) : (
                      <input defaultValue={value} maxLength={field.max} name={field.key} type={field.type ?? "text"} />
                    )}
                  </label>
                );
              })}
              <button className="button button-primary">Save details</button>
            </form>
          </details>
        </>
      )}
    </details>
  );
}
