"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { submitCampRegistration, type CampFormState } from "@/app/camp/actions";
import {
  EMPTY_CAMPER_DETAILS,
  SCHOOL_GRADES,
  TSHIRT_SIZES,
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
};

export type HouseholdCamper = {
  id: string;
  firstName: string;
  lastName: string;
  birthDate: string | null;
  details: CamperDetails | null;
};

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const formatCents = (cents: number) => money.format(cents / 100);

export function CampRegistrationForm({
  weeks,
  campers,
  guardianDefaults,
  preselectedWeekId,
}: {
  weeks: CampWeekOption[];
  campers: HouseholdCamper[];
  guardianDefaults: { name: string; phone: string };
  preselectedWeekId?: string;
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
  };
  const [details, setDetails] = useState<CamperDetails>(blankDetails);
  const [selectedWeeks, setSelectedWeeks] = useState<Set<string>>(
    () =>
      new Set(
        weeks.some((week) => week.id === preselectedWeekId && !week.waitlistOnly)
          ? [preselectedWeekId as string]
          : [],
      ),
  );
  const [aftercareWeeks, setAftercareWeeks] = useState<Set<string>>(new Set());

  const chooseCamper = (id: string) => {
    setCamperId(id);
    const camper = campers.find((entry) => entry.id === id);
    setDetails(camper?.details ?? blankDetails);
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

  const total = weeks.reduce(
    (sum, week) =>
      selectedWeeks.has(week.id)
        ? sum + week.priceCents + (aftercareWeeks.has(week.id) ? week.aftercareCents : 0)
        : sum,
    0,
  );
  const selectedCamper = campers.find((entry) => entry.id === camperId);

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
            Grade this fall <span>(optional)</span>
            <select name="schoolGrade" onChange={update("schoolGrade")} value={details.schoolGrade}>
              <option value="">Choose a grade</option>
              {SCHOOL_GRADES.map((grade) => (
                <option key={grade}>{grade}</option>
              ))}
            </select>
          </label>
          <label>
            T-shirt size <span>(optional)</span>
            <select name="tshirtSize" onChange={update("tshirtSize")} value={details.tshirtSize}>
              <option value="">Choose a size</option>
              {TSHIRT_SIZES.map((size) => (
                <option key={size}>{size}</option>
              ))}
            </select>
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>
          <span className="camp-step">2</span> Camp weeks
        </legend>
        <p className="small-note">Choose every week your camper will attend. Aftercare runs 3:30–5:30 PM.</p>
        <div className="camp-weeks">
          {weeks.map((week) => {
            const checked = selectedWeeks.has(week.id);
            return (
              <div className={`camp-week${checked ? " is-selected" : ""}`} key={week.id}>
                <label className="camp-week-main">
                  <input
                    checked={checked}
                    disabled={week.waitlistOnly}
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
                      {[week.schedule, week.ageRange].filter(Boolean).join(" · ")}
                    </small>
                  </span>
                  <b>{week.waitlistOnly ? "Full" : formatCents(week.priceCents)}</b>
                </label>
                {week.waitlistOnly ? (
                  <Link className="camp-week-extra" href={`/camp/${week.slug}`}>
                    This week is full. Join the waitlist →
                  </Link>
                ) : week.aftercareCents > 0 && checked ? (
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
          <span className="camp-step">3</span> Health
        </legend>
        <label>
          Allergies <span>(food, medicine, insects, materials — leave blank if none)</span>
          <textarea maxLength={2000} name="allergies" onChange={update("allergies")} rows={2} value={details.allergies} />
        </label>
        <label>
          Medications <span>(including anything taken during the camp day)</span>
          <textarea maxLength={2000} name="medications" onChange={update("medications")} rows={2} value={details.medications} />
        </label>
        <label>
          Medical, learning or behavioral notes <span>(anything that helps our staff support your camper)</span>
          <textarea maxLength={4000} name="medicalNotes" onChange={update("medicalNotes")} rows={3} value={details.medicalNotes} />
        </label>
      </fieldset>

      <fieldset>
        <legend>
          <span className="camp-step">4</span> Contacts &amp; pickup
        </legend>
        <div className="camp-grid">
          <label>
            Parent or guardian name
            <input autoComplete="name" maxLength={200} name="guardianName" onChange={update("guardianName")} required value={details.guardianName} />
          </label>
          <label>
            Parent or guardian phone
            <input autoComplete="tel" maxLength={40} name="guardianPhone" onChange={update("guardianPhone")} required type="tel" value={details.guardianPhone} />
          </label>
          <label>
            Emergency contact name
            <input autoComplete="off" maxLength={200} name="emergencyName" onChange={update("emergencyName")} required value={details.emergencyName} />
          </label>
          <label>
            Emergency contact phone
            <input autoComplete="off" maxLength={40} name="emergencyPhone" onChange={update("emergencyPhone")} required type="tel" value={details.emergencyPhone} />
          </label>
          <label>
            Relationship to camper <span>(optional)</span>
            <input maxLength={100} name="emergencyRelationship" onChange={update("emergencyRelationship")} placeholder="Grandparent, neighbor…" value={details.emergencyRelationship} />
          </label>
        </div>
        <label>
          Who else may pick up your camper? <span>(names and relationships; staff will check ID)</span>
          <textarea maxLength={2000} name="authorizedPickups" onChange={update("authorizedPickups")} rows={2} value={details.authorizedPickups} />
        </label>
        <label className="check-label">
          <input
            checked={details.photoPermission}
            name="photoPermission"
            onChange={(event) => setDetails({ ...details, photoPermission: event.target.checked })}
            type="checkbox"
            value="yes"
          />
          Allens Lane may share photos of my camper&apos;s artwork and camp activities.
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
            {selectedWeeks.size} week{selectedWeeks.size === 1 ? "" : "s"} selected
          </span>
          <strong>{formatCents(total)}</strong>
        </div>
        <p className="small-note">
          Next you&apos;ll pay for each week through secure checkout. Scholarships, promo codes, gift
          certificates, account credit and payment plans are applied there.
        </p>
        <button className="button button-primary" disabled={pending || !selectedWeeks.size}>
          {pending ? "Saving…" : "Continue to payment"}
        </button>
      </div>
    </form>
  );
}
