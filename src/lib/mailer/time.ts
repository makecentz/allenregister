const ZONE = "America/New_York";

function zoneOffsetMinutes(utcMillis: number) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: ZONE,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(new Date(utcMillis))
      .map((part) => [part.type, part.value]),
  );
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return (asUtc - utcMillis) / 60000;
}

/** "2026-12-05T09:30" typed in Philadelphia time → ISO timestamp, or null. */
export function easternLocalToIso(local: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match.map(Number);
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const first = guess - zoneOffsetMinutes(guess) * 60000;
  const result = guess - zoneOffsetMinutes(first) * 60000;
  return new Date(result).toISOString();
}

/** ISO timestamp → "2026-12-05T09:30" in Philadelphia time (for inputs). */
export function isoToEasternLocal(iso: string) {
  const millis = new Date(iso).getTime();
  return new Date(millis + zoneOffsetMinutes(millis) * 60000).toISOString().slice(0, 16);
}

export const easternDateTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: ZONE,
});
