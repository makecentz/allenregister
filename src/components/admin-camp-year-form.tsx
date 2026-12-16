import type { CampYear } from "@/lib/camp";

// Details for a whole camp summer. These appear at the top of the public
// camp page while this is the current camp year.
export function AdminCampYearForm({
  action,
  year,
}: {
  action: (formData: FormData) => void | Promise<void>;
  year?: CampYear;
}) {
  return (
    <form action={action} className="admin-form">
      {year ? <input name="seasonId" type="hidden" value={year.id} /> : null}
      <div className="admin-form-grid">
        <label>
          Camp year
          <input defaultValue={year?.year ?? new Date().getFullYear() + 1} max="2100" min="2000" name="year" required type="number" />
        </label>
        <label>
          Publication status
          <select defaultValue={year?.status ?? "draft"} name="status">
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>
        </label>
      </div>
      <label>
        Camp name
        <input defaultValue={year?.title ?? ""} name="title" placeholder="Summer Camp 2027" required />
      </label>
      <div className="admin-form-grid">
        <label>
          Location
          <input defaultValue={year?.location ?? "Allens Lane Art Center"} name="location" />
        </label>
        <label>
          Camp day
          <input defaultValue={year?.camp_day_text ?? "9:30 AM – 3:30 PM"} name="campDay" />
        </label>
        <label>
          Before care
          <input defaultValue={year?.beforecare_text ?? "8:30 – 9:30 AM included"} name="beforeCare" />
        </label>
        <label>
          Aftercare
          <input defaultValue={year?.aftercare_text ?? "3:30 – 5:30 PM · weekly option"} name="afterCare" />
        </label>
      </div>
      <label>
        Image URL <span>(optional; the camp artwork is used if blank)</span>
        <input defaultValue={year?.image_path ?? ""} name="imagePath" type="url" />
      </label>
      <label>
        Short customer summary
        <textarea defaultValue={year?.short_description ?? ""} name="summary" rows={3} />
      </label>
      <label>
        Full description
        <textarea defaultValue={year?.description ?? ""} name="description" rows={8} />
      </label>
      <button className="button button-primary">{year ? "Save camp year" : "Create camp year"}</button>
    </form>
  );
}
