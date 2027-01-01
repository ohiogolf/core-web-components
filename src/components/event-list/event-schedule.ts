import type { CoreEvent } from "../../lib/api-client";

// Event dates are calendar days in Ohio, so they're formatted in UTC to
// keep "2027-06-01" on June 1 wherever the reader is.
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const fmt = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options });
const monthShort = fmt({ month: "short" });
const monthLong = fmt({ month: "long", year: "numeric" });
const weekday = fmt({ weekday: "short" });
// Registration times are instants; show them in Ohio's time zone.
const opensAt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "numeric",
  minute: "2-digit",
});
const closesOn = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "short",
  day: "numeric",
});

/**
 * A link from Core data that is safe to put in an href: http(s) or a path on
 * the host site. Anything else, such as a javascript: URL, is dropped.
 */
export function safeUrl(value: string | null | undefined): string | undefined {
  const url = value?.trim();
  if (!url) return undefined;
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  return /^https?:\/\//i.test(url) ? url : undefined;
}

const ohioDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });

/** Today's calendar date in Ohio as "2027-06-01", whatever the reader's zone. */
export const ohioToday = (now: Date) => ohioDate.format(now);

const addDays = (iso: string, days: number) => {
  const date = day(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

export function dateBlock(event: CoreEvent) {
  const start = day(event.starts_on);
  return { month: monthShort.format(start), day: String(start.getUTCDate()) };
}

/** "Jun 1", "Jun 28–30", "Jun 30 – Jul 2" */
export function dateRange(event: CoreEvent): string {
  const start = day(event.starts_on);
  const end = event.ends_on ? day(event.ends_on) : start;
  const startText = `${monthShort.format(start)} ${start.getUTCDate()}`;
  if (+end === +start) return startText;
  if (end.getUTCMonth() === start.getUTCMonth()) return `${startText}–${end.getUTCDate()}`;
  return `${startText} – ${monthShort.format(end)} ${end.getUTCDate()}`;
}

/** "Tue" or "Mon–Wed" */
export function weekdays(event: CoreEvent): string {
  const start = day(event.starts_on);
  const end = event.ends_on ? day(event.ends_on) : start;
  if (+end === +start) return weekday.format(start);
  return `${weekday.format(start)}–${weekday.format(end)}`;
}

export const monthKey = (event: CoreEvent) => event.starts_on.slice(0, 7);
export const monthTitle = (key: string) => monthLong.format(day(`${key}-01`));

export type Eligibility = { kind: "division" | "age" | "handicap"; text: string };

/** Who can play, in the order golfers check it. */
export function eligibility(event: CoreEvent): Eligibility[] {
  const tags: Eligibility[] = [];
  const division =
    event.mens && event.womens ? "Men & women" : event.mens ? "Men" : event.womens ? "Women" : "";
  if (division) tags.push({ kind: "division", text: division });
  const { min_age: min, max_age: max } = event;
  const age =
    min && max
      ? min === max
        ? `Age ${min}`
        : `Ages ${min}–${max}`
      : min
        ? `Ages ${min}+`
        : max
          ? `Ages ${max} and under`
          : "";
  if (age) tags.push({ kind: "age", text: age });
  const { min_handicap: low, max_handicap: high } = event;
  const index =
    low != null && high != null
      ? low === high
        ? `Handicap index ${low}`
        : `Handicap index ${low}–${high}`
      : low != null
        ? `Handicap index ${low} or higher`
        : high != null
          ? `Handicap index ${high} or lower`
          : "";
  if (index) tags.push({ kind: "handicap", text: index });
  return tags;
}

export function venue(event: CoreEvent): string {
  const clubs = event.clubs ?? [];
  if (!clubs.length) return "Venue to be announced";
  const city = clubs[0].city;
  return [clubs.map((club) => club.name).join(" & "), city].filter(Boolean).join(", ");
}

export type Status =
  | { kind: "cancelled"; label: string }
  | { kind: "opens"; label: string; detail: string }
  | { kind: "open"; label: string; detail?: string; href?: string }
  | { kind: "closed"; label: string }
  | { kind: "playing"; label: string; href?: string }
  | { kind: "results"; label: string; href: string }
  | { kind: "finished"; label: string }
  | { kind: "none"; label: string };

/** Where an event stands for a golfer looking at it at `now`. */
export function status(event: CoreEvent, now: Date): Status {
  if (event.cancelled) return { kind: "cancelled", label: "Cancelled" };
  const today = ohioToday(now);
  const last = event.ends_on ?? event.starts_on;
  const results = safeUrl(event.pairings_results_url);
  if (today > last) {
    return results
      ? { kind: "results", label: "Results", href: results }
      : { kind: "finished", label: "Completed" };
  }
  if (today >= event.starts_on) {
    return { kind: "playing", label: results ? "Pairings & results" : "In progress", href: results };
  }
  const opens = event.registration_starts_at ? new Date(event.registration_starts_at) : null;
  const closes = event.registration_ends_at ? new Date(event.registration_ends_at) : null;
  if (opens && now < opens) {
    return { kind: "opens", label: `Opens ${closesOn.format(opens)}`, detail: `at ${opensAt.format(opens)} ET` };
  }
  if (closes && now > closes) return { kind: "closed", label: "Entries closed" };
  if (opens || closes) {
    return {
      kind: "open",
      label: "Register",
      detail: closes ? `Closes ${closesOn.format(closes)}` : undefined,
      href: safeUrl(event.registration_url),
    };
  }
  return { kind: "none", label: "" };
}

/**
 * Core's pairings link in the week before play, whatever the state of
 * registration, as on Core's own event list. From the first day on, status()
 * links pairings and results.
 */
export function pairings(event: CoreEvent, now: Date): { label: string; href: string } | undefined {
  const href = safeUrl(event.pairings_results_url);
  if (!href || event.cancelled) return undefined;
  const today = ohioToday(now);
  // Core shows it once the day eight days before play has passed.
  if (today <= addDays(event.starts_on, -8) || today >= event.starts_on) return undefined;
  return { label: "Pairings", href };
}

export const isQualifier = (event: CoreEvent) => /\s(Qualifier|Qualifying)$/i.test(event.name);

/** Age on the event's first day, the way Core checks age limits. */
export function ageOn(birthdate: string, startsOn: string): number {
  const [by, bm, bd] = birthdate.split("-").map(Number);
  const [y, m, d] = startsOn.split("-").map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

export type Point = { lat: number; lng: number };

/** Great-circle distance in miles. */
export function miles(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

export type Filters = {
  /** Organization short names, lowercase. Empty means every organization. */
  organizations: string[];
  year: string;
  openOnly: boolean;
  gender: "" | "men" | "women";
  birthdate?: string;
  handicap?: number;
  usga: "include" | "only" | "exclude";
  search: string;
  near?: Point;
  distance?: number;
};

export const defaultFilters = (): Filters => ({
  organizations: [],
  year: "",
  openOnly: false,
  gender: "",
  usga: "include",
  search: "",
});

// "U.S. Open" reads as "us open" and "Women's" as "womens", as people type them.
const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/[.'’]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/**
 * `organizationNames` maps a short name such as "OGA" to its full name, which
 * Core's search also matches.
 */
export function matches(
  event: CoreEvent,
  filters: Filters,
  now: Date,
  organizationNames: Record<string, string> = {},
): boolean {
  const org = event.organization_name.toLowerCase();
  if (filters.organizations.length && !filters.organizations.includes(org)) return false;
  if (filters.year && !event.starts_on.startsWith(filters.year)) return false;
  if (filters.usga === "only" && !event.usga) return false;
  if (filters.usga === "exclude" && event.usga) return false;
  if (filters.openOnly) {
    // Open means someone can enter: without Core's link the card says
    // "Registration opens soon", so it doesn't belong here.
    const s = status(event, now);
    if (s.kind !== "open" || !s.href) return false;
  }
  if (filters.gender === "men" && !event.mens) return false;
  if (filters.gender === "women" && !event.womens) return false;
  if (filters.birthdate) {
    const age = ageOn(filters.birthdate, event.starts_on);
    if (event.min_age && age < event.min_age) return false;
    if (event.max_age && age > event.max_age) return false;
  }
  if (filters.handicap != null) {
    if (event.max_handicap != null && filters.handicap > event.max_handicap) return false;
    if (event.min_handicap != null && filters.handicap < event.min_handicap) return false;
  }
  if (filters.near && filters.distance) {
    const { near, distance } = filters;
    const close = (event.clubs ?? []).some(
      (club) =>
        club.latitude != null &&
        club.longitude != null &&
        miles(near, { lat: club.latitude, lng: club.longitude }) <= distance,
    );
    if (!close) return false;
  }
  if (filters.search.trim()) {
    const haystack = words(
      [
        event.name,
        event.organization_name,
        organizationNames[event.organization_name] ?? "",
        ...(event.clubs ?? []).flatMap((c) => [c.name, c.city ?? ""]),
      ].join(" "),
    );
    // Every word typed must start a word in the event, so "fair" finds Fairlawn.
    if (!words(filters.search).every((w) => haystack.some((h) => h.startsWith(w)))) return false;
  }
  return true;
}
