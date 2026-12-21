// Server-side date helpers. Kept standalone (not buried in a store or DO) so they
// are unit-tested in isolation. UserDO calls them to compute the user's local
// calendar day.

// Building an Intl.DateTimeFormat loads ICU time zone data, which costs several
// ms of CPU, so each zone's formatter is built once per isolate. Keys are
// validated IANA zones, a bounded set.
const dayFormatters = new Map<string, Intl.DateTimeFormat>();

// The user's local calendar day as YYYY-MM-DD, for the given IANA timezone. en-CA
// formats a date as YYYY-MM-DD, and timeZone shifts it to the user's day. The
// authoritative server-side "today" for a timezone, independent of any device
// clock.
export function localDayInZone(now: Date, timezone: string): string {
  let formatter = dayFormatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    dayFormatters.set(timezone, formatter);
  }
  return formatter.format(now);
}
