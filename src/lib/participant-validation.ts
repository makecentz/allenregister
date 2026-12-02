// Every household member needs a first name, last name and date of birth.
// Used by the account page and by registration when someone new is added.
export function participantProblem(
  { firstName, lastName, birthDate }: { firstName: string; lastName: string; birthDate: string },
  today = new Date(),
) {
  if (!firstName.trim() || !lastName.trim() || !birthDate.trim())
    return "Enter a first name, last name and date of birth for each household member.";
  if (firstName.length > 100 || lastName.length > 100) return "Names must be 100 characters or fewer.";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  const date = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null;
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== birthDate)
    return "Enter a valid date of birth.";
  if (birthDate < "1900-01-01" || birthDate > todayIso(today)) return "Enter a real date of birth (not in the future).";
  return null;
}

export function todayIso(today = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(today);
}
