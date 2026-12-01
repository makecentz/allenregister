"use client";

import { useActionState } from "react";
import {
  submitScholarshipApplication,
  type ScholarshipFormState,
} from "@/app/scholarships/actions";
import {
  MAX_SCHOLARSHIP_STUDENTS,
  PROOF_OF_INCOME_OPTIONS,
  SCHOLARSHIP_PROGRAMS,
  SCHOLARSHIP_TYPES,
} from "@/lib/scholarships";

type Student = { firstName: string; lastName: string; birthDate: string };

export function ScholarshipForm({
  email,
  guardianName,
  students,
  today,
}: {
  email: string;
  guardianName: string;
  students: Student[];
  today: string;
}) {
  const [state, formAction, pending] = useActionState<ScholarshipFormState, FormData>(
    submitScholarshipApplication,
    { error: null, values: {} },
  );
  const submitted = Object.keys(state.values).length > 0;
  const value = (name: string, fallback = "") =>
    submitted ? (state.values[name] ?? "") : fallback;
  const slots = Array.from({ length: MAX_SCHOLARSHIP_STUDENTS }, (_, index) => index);

  return (
    // The key resets the uncontrolled fields to what was sent after an error.
    <form action={formAction} className="account-form scholarship-form" key={JSON.stringify(state.values)}>
      {state.error ? (
        <p className="form-error" role="alert">
          {state.error}
        </p>
      ) : null}

      <fieldset>
        <legend>Student information</legend>
        <p className="field-help">
          Each student is added to the household members on your account. Add
          up to {MAX_SCHOLARSHIP_STUDENTS} children from your household.
        </p>
        {slots.map((index) => {
          const student = students[index];
          const body = (
            <div className="account-form-grid">
              <label>
                Student first name
                <input
                  autoComplete="off"
                  defaultValue={value(`studentFirstName${index}`, student?.firstName)}
                  maxLength={100}
                  name={`studentFirstName${index}`}
                  required={index === 0}
                />
              </label>
              <label>
                Student last name
                <input
                  autoComplete="off"
                  defaultValue={value(`studentLastName${index}`, student?.lastName)}
                  maxLength={100}
                  name={`studentLastName${index}`}
                  required={index === 0}
                />
              </label>
              <label>
                Date of birth
                <input
                  defaultValue={value(`studentBirthDate${index}`, student?.birthDate)}
                  max={today}
                  min="1900-01-01"
                  name={`studentBirthDate${index}`}
                  required={index === 0}
                  type="date"
                />
              </label>
            </div>
          );
          if (index === 0) return <div key={index}>{body}</div>;
          const open = Boolean(
            value(`studentFirstName${index}`, student?.firstName) ||
              value(`studentLastName${index}`, student?.lastName),
          );
          return (
            <details key={index} open={open}>
              <summary>Add another student</summary>
              {body}
            </details>
          );
        })}
      </fieldset>

      <fieldset>
        <legend>Parent or guardian</legend>
        <div className="account-form-grid">
          <label>
            Parent/guardian name(s)
            <input
              autoComplete="name"
              defaultValue={value("guardianNames", guardianName)}
              maxLength={200}
              name="guardianNames"
              required
            />
          </label>
          <label>
            Phone number
            <input
              autoComplete="tel"
              defaultValue={value("guardianPhone")}
              maxLength={40}
              name="guardianPhone"
              required
              type="tel"
            />
          </label>
          <label>
            Email
            <input
              autoComplete="email"
              defaultValue={value("contactEmail", email)}
              maxLength={320}
              name="contactEmail"
              required
              type="email"
            />
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Household</legend>
        <div className="account-form-grid">
          <label>
            Number of people in your household
            <input
              defaultValue={value("householdSize")}
              max={20}
              min={1}
              name="householdSize"
              required
              type="number"
            />
          </label>
          <label>
            Annual household income (before taxes)
            <input
              defaultValue={value("annualIncome")}
              inputMode="decimal"
              maxLength={20}
              name="annualIncome"
              placeholder="$"
              required
            />
            <small>Use your most recent tax return or pay stub if you are not sure.</small>
          </label>
        </div>
        <div className="scholarship-choice" role="radiogroup" aria-label="Proof of income">
          <p>
            <strong>Proof of income.</strong> How will you get us your most
            recent tax return or end-of-year pay stub, and any benefits
            paperwork? Please don&rsquo;t send anything until we ask for it.
          </p>
          {PROOF_OF_INCOME_OPTIONS.map((option) => (
            <label key={option.value}>
              <input
                defaultChecked={value("proofOfIncome") === option.value}
                name="proofOfIncome"
                required
                type="radio"
                value={option.value}
              />{" "}
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>Scholarship</legend>
        <div className="account-form-grid">
          <label>
            Program
            <select
              defaultValue={value("programInterest", SCHOLARSHIP_PROGRAMS[0])}
              name="programInterest"
              required
            >
              {SCHOLARSHIP_PROGRAMS.map((program) => (
                <option key={program} value={program}>
                  {program}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="scholarship-choice" role="radiogroup" aria-label="Scholarship type">
          <p>
            <strong>Which scholarship are you applying for?</strong>
          </p>
          {SCHOLARSHIP_TYPES.map((type) => (
            <label key={type.percent}>
              <input
                defaultChecked={value("requestedPercent") === String(type.percent)}
                name="requestedPercent"
                required
                type="radio"
                value={type.percent}
              />{" "}
              {type.label}
            </label>
          ))}
        </div>
        <label>
          Art interest statement
          <small>
            A short paragraph on why the student is interested in the arts and
            would like to attend Allens Lane Art Center.
          </small>
          <textarea
            defaultValue={value("artStatement")}
            maxLength={2000}
            minLength={20}
            name="artStatement"
            required
            rows={5}
          />
        </label>
        <label>
          Is there anything else you&rsquo;d like to share about your financial
          need or special circumstances? (optional)
          <textarea
            defaultValue={value("circumstances")}
            maxLength={2000}
            name="circumstances"
            rows={3}
          />
        </label>
        <label>
          Additional notes (optional)
          <textarea
            defaultValue={value("additionalNotes")}
            maxLength={2000}
            name="additionalNotes"
            rows={3}
          />
        </label>
      </fieldset>

      <button className="button button-primary" disabled={pending}>
        {pending ? "Submitting…" : "Submit application"}
      </button>
    </form>
  );
}
