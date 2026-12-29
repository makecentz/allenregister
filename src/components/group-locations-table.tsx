import { CAMP_PERIODS, CAMP_WEEKDAYS, type CampTimes, type GroupLocations } from "@/lib/camp-locations";

export const CAMP_LOCATIONS_TITLE = "Location";

// One age group's locations for the week: AM and PM rows, Monday to Friday.
export function GroupLocationsTable({ locations, times }: { locations: GroupLocations; times: CampTimes }) {
  return (
    <table className="group-locations">
      <thead>
        <tr>
          <th scope="col">{CAMP_LOCATIONS_TITLE}</th>
          {CAMP_WEEKDAYS.map((day) => (
            <th key={day} scope="col">{day}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {CAMP_PERIODS.map((period) => (
          <tr key={period}>
            <th scope="row">
              {period.toUpperCase()} <small>{times[period]}</small>
            </th>
            {CAMP_WEEKDAYS.map((day, index) => (
              <td className={locations[period][index] ? undefined : "is-unset"} key={day}>
                {locations[period][index] ?? "Not set"}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
