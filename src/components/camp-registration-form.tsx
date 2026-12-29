"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { submitCampRegistration, type CampFormState } from "@/app/camp/actions";
import { CamperDocumentUploads } from "@/components/camper-document-uploads";
import {
  CAMP_MAX_AGE,
  CAMP_AGE_GROUPS,
  CAMP_GROUP_CAPACITY,
  CAMP_MIN_AGE,
  EMPTY_CAMPER_DETAILS,
  GENDERS,
  GRADES_COMPLETED,
  type CamperDetails,
} from "@/lib/camp";
import { todayIso } from "@/lib/participant-validation";

export type CampWeekOption = {
  id: string;
  slug: string;
  title: string;
  schedule: string;
  ageRange: string | null;
  priceCents: number;
  aftercareCents: number;
  waitlistOnly: boolean;
  fullAgeGroups: string[];
};

export type HouseholdCamper = {
  id: string;
  firstName: string;
  lastName: string;
  birthDate: string | null;
  details: CamperDetails | null;
  documentKinds: string[];
  offeredWeekIds: string[];
};

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const formatCents = (cents: number) => money.format(cents / 100);

export function CampRegistrationForm({
  weeks,
  campers,
  guardianDefaults,
  preselectedWeekId,
  accountId,
}: {
  weeks: CampWeekOption[];
  campers: HouseholdCamper[];
  guardianDefaults: { name: string; phone: string; email: string };
  preselectedWeekId?: string;
  accountId: string;
}) {
  const [state, formAction, pending] = useActionState<CampFormState, FormData>(
    submitCampRegistration,
    {},
  );
  const [camperId, setCamperId] = useState("");
  const [newCamper, setNewCamper] = useState({ firstName: "", lastName: "", birthDate: "" });
  const blankDetails = {
    ...EMPTY_CAMPER_DETAILS,
    guardianName: guardianDefaults.name,
    guardianPhone: guardianDefaults.phone,
    guardianEmail: guardianDefaults.email,
  };
  const [details, setDetails] = useState<CamperDetails>(blankDetails);
  const [selectedWeeks, setSelectedWeeks] = useState<Set<string>>(
    () =>
      new Set(
        weeks.some((week) => week.id === preselectedWeekId)
          ? [preselectedWeekId as string]
          : [],
      ),
  );
  const [aftercareWeeks, setAftercareWeeks] = useState<Set<string>>(new Set());

  const chooseCamper = (id: string) => {
    setCamperId(id);
    const camper = campers.find((entry) => entry.id === id);
    setDetails(
      camper?.details
        ? {
            ...camper.details,
            guardianName: camper.details.guardianName || guardianDefaults.name,
            guardianPhone: camper.details.guardianPhone || guardianDefaults.phone,
            guardianEmail: camper.details.guardianEmail || guardianDefaults.email,
          }
        : blankDetails,
    );
  };
  const toggle = (set: Set<string>, id: string, on: boolean) => {
    const next = new Set(set);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  };
  const update =
    (key: keyof CamperDetails) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setDetails((current) => ({ ...current, [key]: event.target.value }));

  const selectedCamper = campers.find((entry) => entry.id === camperId);
  // Full for this camper: the week is waitlist only or their age group has no
  // space, unless staff have offered them one. The server checks again.
  const isFull = (week: CampWeekOption) =>
    !selectedCamper?.offeredWeekIds.includes(week.id) &&
    (week.waitlistOnly || week.fullAgeGroups.includes(details.ageGroup));
  const waitlistCount = weeks.filter((week) => selectedWeeks.has(week.id) && isFull(week)).length;
  const payCount = selectedWeeks.size - waitlistCount;
  const total = weeks.reduce(
    (sum, week) =>
      selectedWeeks.has(week.id) && !isFull(week)
        ? sum + week.priceCents + (aftercareWeeks.has(week.id) ? week.aftercareCents : 0)
        : sum,
    0,
  );

  return (
    <form action={formAction} className="camp-form">
      <fieldset>
        <legend>
          <span className="camp-step">1</span> Camper
        </legend>
        {campers.length ? (
          <label>
            Who is coming to camp?
            <select
              name="participantId"
              onChange={(event) => chooseCamper(event.target.value)}
              value={camperId}
            >
              <option value="">Add a new child to my household</option>
              {campers.map((camper) => (
                <option key={camper.id} value={camper.id}>
                  {camper.firstName} {camper.lastName}
                  {camper.birthDate ? ` · born ${camper.birthDate}` : ""}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {selectedCamper ? (
          <p className="small-note">
            {selectedCamper.details
              ? `We filled in the details you gave last time for ${selectedCamper.firstName}. Please check they're still right.`
              : `Tell us a little more about ${selectedCamper.firstName} below.`}
          </p>
        ) : (
          <div className="camp-grid">
            <label>
              Child&apos;s first name
              <input
                autoComplete="off"
                maxLength={100}
                name="firstName"
                onChange={(event) => setNewCamper({ ...newCamper, firstName: event.target.value })}
                required
                value={newCamper.firstName}
              />
            </label>
            <label>
              Child&apos;s last name
              <input
                autoComplete="off"
                maxLength={100}
                name="lastName"
                onChange={(event) => setNewCamper({ ...newCamper, lastName: event.target.value })}
                required
                value={newCamper.lastName}
              />
            </label>
            <label>
              Date of birth
              <input
                max={todayIso()}
                min="2000-01-01"
                name="birthDate"
                onChange={(event) => setNewCamper({ ...newCamper, birthDate: event.target.value })}
                required
                type="date"
                value={newCamper.birthDate}
              />
            </label>
          </div>
        )}
        <div className="camp-grid">
          <label>
            Select the campers age group
            <select name="ageGroup" onChange={update("ageGroup")} required value={details.ageGroup}>
              <option value="">Choose an age group</option>
              {CAMP_AGE_GROUPS.map((group) => (
                <option key={group} value={group}>
                  Ages {group}
                </option>
              ))}
            </select>
          </label>
          <label>
            Gender
            <select name="gender" onChange={update("gender")} required value={details.gender}>
              <option value="">Choose one</option>
              {GENDERS.map((gender) => (
                <option key={gender}>{gender}</option>
              ))}
            </select>
          </label>
          <label>
            Grade completed
            <select name="gradeCompleted" onChange={update("gradeCompleted")} required value={details.gradeCompleted}>
              <option value="">Choose a grade</option>
              {GRADES_COMPLETED.map((grade) => (
                <option key={grade}>{grade}</option>
              ))}
            </select>
          </label>
        </div>
        <YesNoQuestion
          label="Has your child completed one full year of school?"
          name="completedSchoolYear"
          onChange={(answer) => setDetails((current) => ({ ...current, completedSchoolYear: answer }))}
          value={details.completedSchoolYear}
        />
        <YesNoQuestion
          label="Is your child fully potty trained?"
          name="pottyTrained"
          onChange={(answer) => setDetails((current) => ({ ...current, pottyTrained: answer }))}
          value={details.pottyTrained}
        />
        <p className="small-note">
          Campers must be {CAMP_MIN_AGE}–{CAMP_MAX_AGE} years old on the first day of camp, have
          completed at least one year of school and be fully potty trained.
        </p>
      </fieldset>

      <fieldset>
        <legend>
          <span className="camp-step">2</span> Camp weeks
        </legend>
        <p className="small-note">
          Choose every week your camper will attend. Each week can add aftercare (3:30–5:30 PM).
          Each age group has {CAMP_GROUP_CAPACITY} spaces a week. If a group is full, we&apos;ll add your camper to its waitlist.
        </p>
        <div className="camp-weeks">
          {weeks.map((week) => {
            const checked = selectedWeeks.has(week.id);
            const full = isFull(week);
            return (
              <div className={`camp-week${checked ? " is-selected" : ""}`} key={week.id}>
                <label className="camp-week-main">
                  <input
                    checked={checked}
                    name="weekIds"
                    onChange={(event) => {
                      setSelectedWeeks(toggle(selectedWeeks, week.id, event.target.checked));
                      if (!event.target.checked)
                        setAftercareWeeks(toggle(aftercareWeeks, week.id, false));
                    }}
                    type="checkbox"
                    value={week.id}
                  />
                  <span>
                    <strong>{week.title}</strong>
                    <small>
                      {week.schedule}
                    </small>
                  </span>
                  <b>{full ? "Full" : formatCents(week.priceCents)}</b>
                </label>
                {full ? (
                  <p className="camp-week-extra">
                    {week.waitlistOnly ? "This week is" : `Ages ${details.ageGroup} are`} full.{" "}
                    {checked ? "Your camper will join the waitlist. No payment is due." : "Choose it to join the waitlist."}
                  </p>
                ) : null}
                {week.aftercareCents > 0 && checked ? (
                  <label className="camp-week-extra check-label">
                    <input
                      checked={aftercareWeeks.has(week.id)}
                      name="aftercareWeekIds"
                      onChange={(event) =>
                        setAftercareWeeks(toggle(aftercareWeeks, week.id, event.target.checked))
                      }
                      type="checkbox"
                      value={week.id}
                    />
                    Add aftercare (+{formatCents(week.aftercareCents)})
                  </label>
                ) : null}
              </div>
            );
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend>
          <span className="camp-step">3</span> Health <small className="camp-mandatory">Mandatory</small>
        </legend>
        <label>
          Allergies <span>(food, environmental or medicine — required; write N/A if none)</span>
          <textarea maxLength={2000} name="allergies" onChange={update("allergies")} placeholder="N/A" required rows={2} value={details.allergies} />
        </label>
        <YesNoQuestion
          label="Will your child need medication given during camp?"
          name="requiresMedication"
          onChange={(answer) => setDetails((current) => ({ ...current, requiresMedication: answer }))}
          value={details.requiresMedication}
        />
        {details.requiresMedication === "yes" ? (
          <>
            <div className="camp-grid">
              <label>
                Medication name(s)
                <input maxLength={200} name="medicationName" onChange={update("medicationName")} required value={details.medicationName} />
              </label>
              <label>
                Dosage
                <input maxLength={200} name="medicationDosage" onChange={update("medicationDosage")} placeholder="5 mg, 1 tablet…" required value={details.medicationDosage} />
              </label>
              <label>
                Frequency / time
                <input maxLength={200} name="medicationFrequency" onChange={update("medicationFrequency")} placeholder="Once daily at 12:00 PM, as needed for asthma…" required value={details.medicationFrequency} />
              </label>
            </div>
            <label>
              Administration instructions <span>(storage or how to give it, e.g. &quot;with food&quot;)</span>
              <textarea maxLength={2000} name="medicationInstructions" onChange={update("medicationInstructions")} rows={2} value={details.medicationInstructions} />
            </label>
          </>
        ) : null}
        <div className="camp-grid">
          <label>
            Doctor&apos;s name
            <input maxLength={200} name="physicianName" onChange={update("physicianName")} required value={details.physicianName} />
          </label>
          <label>
            Doctor&apos;s phone
            <input maxLength={40} name="physicianPhone" onChange={update("physicianPhone")} required type="tel" value={details.physicianPhone} />
          </label>
        </div>
        <label>
          Medical conditions or health concerns <span>(required; write N/A if none)</span>
          <textarea maxLength={4000} name="medicalNotes" onChange={update("medicalNotes")} placeholder="N/A" required rows={2} value={details.medicalNotes} />
        </label>
      </fieldset>

      <fieldset>
        <legend>
          <span className="camp-step">4</span> Contacts &amp; pickup <small className="camp-mandatory">Mandatory</small>
        </legend>
        <div className="camp-grid">
          <label>
            Primary guardian name
            <input autoComplete="name" maxLength={200} name="guardianName" onChange={update("guardianName")} required value={details.guardianName} />
          </label>
          <label>
            Primary guardian mobile phone
            <input autoComplete="tel" maxLength={40} name="guardianPhone" onChange={update("guardianPhone")} required type="tel" value={details.guardianPhone} />
          </label>
          <label>
            Primary guardian email
            <input autoComplete="email" maxLength={254} name="guardianEmail" onChange={update("guardianEmail")} required type="email" value={details.guardianEmail} />
          </label>
          <label>
            Emergency contact name <span>(not the primary guardian)</span>
            <input autoComplete="off" maxLength={200} name="emergencyName" onChange={update("emergencyName")} required value={details.emergencyName} />
          </label>
          <label>
            Emergency contact phone
            <input autoComplete="off" maxLength={40} name="emergencyPhone" onChange={update("emergencyPhone")} required type="tel" value={details.emergencyPhone} />
          </label>
          <label>
            Emergency contact relationship to camper
            <input maxLength={100} name="emergencyRelationship" onChange={update("emergencyRelationship")} placeholder="Grandparent, neighbor…" required value={details.emergencyRelationship} />
          </label>
        </div>
        <label>
          Authorized pick-up list <span>(everyone allowed to collect your camper, with relationships; staff will check ID)</span>
          <textarea maxLength={2000} name="authorizedPickups" onChange={update("authorizedPickups")} required rows={2} value={details.authorizedPickups} />
        </label>
        <YesNoQuestion
          label="May Allens Lane share photos of your camper's artwork and camp activities?"
          labels={{ yes: "Allow", no: "Do not allow" }}
          name="photoPermission"
          onChange={(answer) => setDetails((current) => ({ ...current, photoPermission: answer }))}
          value={details.photoPermission}
        />
      </fieldset>

      <fieldset>
        <legend>
          <span className="camp-step">5</span> Documents
        </legend>
        <CamperDocumentUploads
          accountId={accountId}
          key={camperId || "new"}
          kindsOnFile={selectedCamper?.documentKinds ?? []}
        />
      </fieldset>

      <fieldset>
        <legend>
          <span className="camp-step">6</span> About your camper
        </legend>
        <label>
          Friend requests <span>(optional — friends you&apos;d like your camper grouped with)</span>
          <input maxLength={500} name="friendRequests" onChange={update("friendRequests")} value={details.friendRequests} />
        </label>
        <label>
          Behavioral notes <span>(optional — triggers, or soothing techniques that work best)</span>
          <textarea maxLength={2000} name="behavioralNotes" onChange={update("behavioralNotes")} rows={3} value={details.behavioralNotes} />
        </label>
      </fieldset>

      <div className="camp-form-footer">
        <label className="check-label">
          <input name="campWaiverAccepted" required type="checkbox" value="yes" />
          <span>
            I am the parent or legal guardian and agree to the{" "}
            <Link href="/camp-waiver" target="_blank">
              Camp Participation Waiver
            </Link>
            .
          </span>
        </label>
        {state.error ? (
          <p className="form-error" role="alert">
            {state.error}
          </p>
        ) : null}
        <div className="camp-total">
          <span>
            {payCount} week{payCount === 1 ? "" : "s"} selected
            {waitlistCount ? ` · ${waitlistCount} on the waitlist` : ""}
          </span>
          <strong>{formatCents(total)}</strong>
        </div>
        <p className="small-note">
          {payCount || !waitlistCount
            ? "Next you'll pay for each week through secure checkout."
            : "You won't pay anything now. We'll contact you if a space opens."}
        </p>
        <button className="button button-primary" disabled={pending || !selectedWeeks.size}>
          {pending ? "Saving…" : payCount || !waitlistCount ? "Continue to payment" : "Join the waitlist"}
        </button>
      </div>
    </form>
  );
}

function YesNoQuestion({
  label,
  labels = { yes: "Yes", no: "No" },
  name,
  value,
  onChange,
}: {
  label: string;
  labels?: { yes: string; no: string };
  name: string;
  value: "" | "yes" | "no";
  onChange: (answer: "yes" | "no") => void;
}) {
  return (
    <div className="camp-yes-no" role="radiogroup" aria-label={label}>
      <span>{label}</span>
      {(["yes", "no"] as const).map((answer) => (
        <label className="check-label" key={answer}>
          <input
            checked={value === answer}
            name={name}
            onChange={() => onChange(answer)}
            required
            type="radio"
            value={answer}
          />
          {labels[answer]}
        </label>
      ))}
    </div>
  );
}
