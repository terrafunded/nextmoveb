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

/** "7:33 pm" for a moment in a time zone. */
export function timeIn(moment: Date | string, timeZone: string): string {
  const date = typeof moment === "string" ? new Date(moment) : moment;
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" })
    .format(date)
    .toLowerCase();
}

/** "Pacific Time" for "America/Los_Angeles". Falls back to the zone's own name. */
export function zoneLabel(timeZone: string): string {
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longGeneric" })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName");
    if (part?.value) return part.value;
  } catch {
    // An unknown zone name falls through to the plain one.
  }
  return timeZone.split("/").pop()?.replace(/_/g, " ") ?? timeZone;
}
