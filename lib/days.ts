/** The calendar day of a moment in a time zone, as YYYY-MM-DD. */
export function dayIn(moment: Date | string, timeZone: string): string {
  const date = typeof moment === "string" ? new Date(moment) : moment;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** "Fri, Dec 12" for a YYYY-MM-DD day. */
export function dayLabel(day: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(`${day}T12:00:00Z`));
}
