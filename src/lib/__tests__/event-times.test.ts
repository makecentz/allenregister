import { describe, expect, it } from "vitest";
import {
  eventFormValues,
  formatEventWhen,
  parseEventTimes,
} from "@/lib/event-times";

describe("parseEventTimes", () => {
  it("reads doors and show times as Philadelphia time", () => {
    const times = parseEventTimes({
      startDate: "2027-01-09",
      showTime: "19:00",
      doorsTime: "18:30",
      endDate: "",
    });
    expect(times).toEqual({
      startsAt: "2027-01-10T00:00:00.000Z",
      doorsOpenAt: "2027-01-09T23:30:00.000Z",
      endsAt: null,
      startsOn: "2027-01-09",
      endsOn: null,
    });
  });

  it("handles daylight saving time", () => {
    expect(
      parseEventTimes({ startDate: "2027-07-09", showTime: "19:00", doorsTime: "", endDate: "" })?.startsAt,
    ).toBe("2027-07-09T23:00:00.000Z");
  });

  it("stores a later end date as the end of that day", () => {
    const times = parseEventTimes({ startDate: "2027-01-09", showTime: "10:00", doorsTime: "", endDate: "2027-01-31" });
    expect(times?.endsAt).toBe("2027-02-01T04:59:00.000Z");
    expect(times?.endsOn).toBe("2027-01-31");
  });

  it("rejects doors after the show and an end date before the start", () => {
    expect(parseEventTimes({ startDate: "2027-01-09", showTime: "19:00", doorsTime: "19:30", endDate: "" })).toBeNull();
    expect(parseEventTimes({ startDate: "2027-01-09", showTime: "19:00", doorsTime: "", endDate: "2027-01-08" })).toBeNull();
    expect(parseEventTimes({ startDate: "", showTime: "19:00", doorsTime: "", endDate: "" })).toBeNull();
  });
});

describe("formatEventWhen", () => {
  it("shows doors and show times", () => {
    expect(
      formatEventWhen({ starts_at: "2027-01-10T00:00:00.000Z", doors_open_at: "2027-01-09T23:30:00.000Z" }),
    ).toBe("Sat, Jan 9, 2027 · Doors 6:30 PM · Show 7:00 PM");
  });

  it("shows only the start time for events without a doors time", () => {
    expect(
      formatEventWhen({ starts_at: "2027-01-10T00:00:00.000Z", ends_at: "2027-01-10T02:00:00.000Z" }),
    ).toBe("Sat, Jan 9, 2027 · 7:00 PM");
  });

  it("adds the end date for multi-day events", () => {
    expect(
      formatEventWhen({ starts_at: "2027-01-09T15:00:00.000Z", ends_at: "2027-02-01T04:59:00.000Z" }),
    ).toBe("Sat, Jan 9, 2027 – Jan 31, 2027 · 10:00 AM");
  });
});

describe("eventFormValues", () => {
  it("round-trips the form fields", () => {
    expect(
      eventFormValues({ starts_at: "2027-01-10T00:00:00.000Z", doors_open_at: "2027-01-09T23:30:00.000Z", ends_at: "2027-02-01T04:59:00.000Z" }),
    ).toEqual({ startDate: "2027-01-09", showTime: "19:00", doorsTime: "18:30", endDate: "2027-01-31" });
  });

  it("drops same-day end times from older events", () => {
    expect(eventFormValues({ starts_at: "2027-01-10T00:00:00.000Z", ends_at: "2027-01-10T02:00:00.000Z" }).endDate).toBe("");
  });
});
