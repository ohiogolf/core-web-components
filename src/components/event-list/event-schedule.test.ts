import { describe, it, expect } from "vitest";
import type { CoreEvent } from "../../lib/api-client";
import {
  ageOn,
  dateRange,
  defaultFilters,
  eligibility,
  matches,
  pairings,
  safeUrl,
  status,
} from "./event-schedule";

const event = (overrides: Partial<CoreEvent> = {}): CoreEvent => ({
  id: 1,
  name: "Ohio Amateur Championship",
  organization_name: "OGA",
  starts_on: "2027-07-13",
  ends_on: "2027-07-16",
  usga: false,
  mens: true,
  womens: true,
  min_age: null,
  max_age: null,
  min_handicap: null,
  max_handicap: 5.4,
  // 9:00 AM Eastern on Mar 15; 11:59 PM Eastern on May 23.
  registration_starts_at: "2027-03-15T13:00:00Z",
  registration_ends_at: "2027-05-24T03:59:00Z",
  registration_url: "",
  entry_form_url: "",
  pairings_results_url: "",
  cancelled: false,
  notice: null,
  clubs: [],
  logos: [],
  ...overrides,
});

describe("status", () => {
  it("counts down to the opening instant, then opens", () => {
    expect(status(event(), new Date("2027-03-15T12:59:00Z"))).toMatchObject({
      kind: "opens",
      label: "Opens Mar 15",
      detail: "at 9:00 AM ET",
    });
    expect(status(event(), new Date("2027-03-15T13:00:00Z")).kind).toBe("open");
  });

  it("stays open through the last minute of the closing day in Ohio", () => {
    // 11:30 PM Eastern on May 23 is already May 24 in UTC.
    const lateNight = new Date("2027-05-24T03:30:00Z");
    expect(status(event({ registration_url: "https://example.com/r" }), lateNight)).toMatchObject({
      kind: "open",
      href: "https://example.com/r",
      detail: "Closes May 23",
    });
    expect(status(event(), new Date("2027-05-24T04:00:00Z")).kind).toBe("closed");
  });

  it("links results only once the event has them", () => {
    const after = new Date("2027-07-20T12:00:00Z");
    expect(status(event(), after).kind).toBe("finished");
    expect(status(event({ pairings_results_url: "https://example.com/x" }), after)).toMatchObject({
      kind: "results",
      href: "https://example.com/x",
    });
  });

  it("reports a cancelled event before anything else", () => {
    expect(status(event({ cancelled: true }), new Date("2027-04-01T12:00:00Z")).kind).toBe(
      "cancelled",
    );
  });
});

describe("dateRange", () => {
  it("names the month once inside a month and twice across one", () => {
    expect(dateRange(event())).toBe("Jul 13–16");
    expect(dateRange(event({ starts_on: "2027-06-30", ends_on: "2027-07-02" }))).toBe(
      "Jun 30 – Jul 2",
    );
    expect(dateRange(event({ starts_on: "2027-06-01", ends_on: "2027-06-01" }))).toBe("Jun 1");
  });
});

describe("ageOn", () => {
  it("counts a birthday on the first day but not the day after", () => {
    expect(ageOn("1972-07-13", "2027-07-13")).toBe(55);
    expect(ageOn("1972-07-14", "2027-07-13")).toBe(54);
    expect(ageOn("1972-08-01", "2027-07-13")).toBe(54);
  });
});

describe("matches", () => {
  const now = new Date("2027-01-01T12:00:00Z");
  const base = defaultFilters();

  it("checks age limits on the event's first day, not today", () => {
    // Turns 55 on Jul 1: too young today, old enough by the Jul 13 start.
    const senior = event({ min_age: 55 });
    expect(matches(senior, { ...base, birthdate: "1972-07-01" }, now)).toBe(true);
    expect(matches(senior, { ...base, birthdate: "1972-07-14" }, now)).toBe(false);
    const junior = event({ max_age: 18 });
    expect(matches(junior, { ...base, birthdate: "2008-07-14" }, now)).toBe(true);
    expect(matches(junior, { ...base, birthdate: "2008-07-13" }, now)).toBe(false);
  });

  it("hides events a golfer's handicap index rules out", () => {
    const capped = event({ max_handicap: 6.4 });
    expect(matches(capped, { ...base, handicap: 6.5 }, now)).toBe(false);
    expect(matches(capped, { ...base, handicap: 6.4 }, now)).toBe(true);
  });

  it("filters by division", () => {
    const mensOnly = event({ womens: false });
    expect(matches(mensOnly, { ...base, gender: "women" }, now)).toBe(false);
    expect(matches(mensOnly, { ...base, gender: "men" }, now)).toBe(true);
  });

  it("keeps only the chosen organizations, or all when none are chosen", () => {
    const cdga = event({ organization_name: "CDGA" });
    expect(matches(cdga, { ...base, organizations: ["oga"] }, now)).toBe(false);
    expect(matches(cdga, { ...base, organizations: ["oga", "cdga"] }, now)).toBe(true);
    expect(matches(cdga, base, now)).toBe(true);
  });

  it("lists as open only events someone can enter now", () => {
    const april = new Date("2027-04-01T12:00:00Z");
    const open = { ...base, openOnly: true };
    const withLink = event({ registration_url: "https://example.com/r" });
    // Core's dates say open, but the card says "opens soon" without a link.
    expect([withLink, event()].map((e) => matches(e, open, april))).toEqual([true, false]);
    expect(matches(withLink, open, new Date("2027-03-01T12:00:00Z"))).toBe(false);
  });

  it("includes, isolates or hides USGA qualifiers", () => {
    const usga = event({ usga: true });
    const oga = event();
    expect([usga, oga].map((e) => matches(e, { ...base, usga: "only" }, now))).toEqual([true, false]);
    expect([usga, oga].map((e) => matches(e, { ...base, usga: "exclude" }, now))).toEqual([false, true]);
    expect([usga, oga].map((e) => matches(e, base, now))).toEqual([true, true]);
  });

  it("keeps events with any club inside the distance", () => {
    // Columbus to Dayton is about 66 miles; Columbus to Cleveland about 126.
    const club = (lat: number, lng: number) => ({
      id: 1, name: "Club", short_name: null, city: null, state: "OH", latitude: lat, longitude: lng,
    });
    const columbus = { lat: 39.96, lng: -83.0 };
    const dayton = event({ clubs: [club(41.5, -81.69), club(39.76, -84.19)] });
    expect(matches(dayton, { ...base, near: columbus, distance: 100 }, now)).toBe(true);
    expect(matches(dayton, { ...base, near: columbus, distance: 50 }, now)).toBe(false);
    expect(matches(event({ clubs: [] }), { ...base, near: columbus, distance: 150 }, now)).toBe(false);
  });

  it("matches every typed word against the start of a word in the name, club or city", () => {
    const fairlawn = event({
      name: "Ohio Amateur Qualifier",
      clubs: [{ id: 1, name: "Fairlawn Country Club", short_name: null, city: "Akron", state: "OH", latitude: null, longitude: null }],
    });
    expect(matches(fairlawn, { ...base, search: "fair qual" }, now)).toBe(true);
    expect(matches(fairlawn, { ...base, search: "akron" }, now)).toBe(true);
    expect(matches(fairlawn, { ...base, search: "lawn" }, now)).toBe(false);
  });

  it("limits the list to the chosen season", () => {
    expect(matches(event(), { ...base, year: "2026" }, now)).toBe(false);
    expect(matches(event(), { ...base, year: "2027" }, now)).toBe(true);
  });
});

describe("safeUrl", () => {
  it("keeps web links and site paths but drops script and protocol-relative links", () => {
    expect(safeUrl(" https://www.golfgenius.com/r ")).toBe("https://www.golfgenius.com/r");
    expect(safeUrl("/events/ohio-amateur")).toBe("/events/ohio-amateur");
    expect(safeUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeUrl(" JavaScript:alert(1)")).toBeUndefined();
    expect(safeUrl("//evil.example/x")).toBeUndefined();
    expect(safeUrl("data:text/html,hi")).toBeUndefined();
  });

  it("never offers a Register button for a script link", () => {
    const now = new Date("2027-04-01T12:00:00Z");
    expect(status(event({ registration_url: "javascript:alert(1)" }), now)).toMatchObject({
      kind: "open",
      href: undefined,
    });
  });
});

describe("Ohio calendar days", () => {
  it("starts and finishes an event on Ohio's midnight, not UTC's", () => {
    const qualifier = event({ starts_on: "2027-06-01", ends_on: "2027-06-01" });
    // 9 PM Eastern on May 31 is already June 1 in UTC.
    expect(status(qualifier, new Date("2027-06-01T01:00:00Z")).kind).not.toBe("playing");
    expect(status(qualifier, new Date("2027-06-01T13:00:00Z")).kind).toBe("playing");
    // 9 PM Eastern on June 1 is still the event day.
    expect(status(qualifier, new Date("2027-06-02T01:00:00Z")).kind).toBe("playing");
    expect(status(qualifier, new Date("2027-06-02T13:00:00Z")).kind).toBe("finished");
  });
});

describe("pairings", () => {
  const withLink = event({ pairings_results_url: "https://example.com/p" });

  it("appears seven days before play, as Core shows it, regardless of registration", () => {
    // Starts Jul 13: Jul 5 is eight days out, Jul 6 seven.
    expect(pairings(withLink, new Date("2027-07-05T16:00:00Z"))).toBeUndefined();
    expect(pairings(withLink, new Date("2027-07-06T16:00:00Z"))).toEqual({
      label: "Pairings",
      href: "https://example.com/p",
    });
    // Registration closed May 23, so this is also the closed state.
    expect(status(withLink, new Date("2027-07-06T16:00:00Z")).kind).toBe("closed");
  });

  it("is absent months out and once play starts, when status links results", () => {
    expect(pairings(withLink, new Date("2027-04-01T16:00:00Z"))).toBeUndefined();
    expect(pairings(withLink, new Date("2027-07-13T16:00:00Z"))).toBeUndefined();
  });
});

describe("eligibility", () => {
  const text = (overrides: Partial<CoreEvent>) =>
    eligibility(event({ max_handicap: null, ...overrides })).map((tag) => tag.text);

  it("states handicap ranges the way the filter applies them", () => {
    expect(text({ min_handicap: 5, max_handicap: 12.4 })).toContain("Handicap index 5–12.4");
    expect(text({ min_handicap: 5 })).toContain("Handicap index 5 or higher");
    expect(text({ max_handicap: 8.4 })).toContain("Handicap index 8.4 or lower");
  });

  it("names a single age once", () => {
    expect(text({ min_age: 18, max_age: 18 })).toContain("Age 18");
    expect(text({ max_age: 18 })).toContain("Ages 18 and under");
  });
});

describe("search", () => {
  const now = new Date("2027-01-01T12:00:00Z");
  const base = defaultFilters();

  it("reads periods and apostrophes the way people type them", () => {
    const open = event({ name: "U.S. Women's Open Qualifying" });
    expect(matches(open, { ...base, search: "us womens" }, now)).toBe(true);
  });

  it("matches the organization's full name", () => {
    const names = { OGA: "Ohio Golf Association" };
    expect(matches(event(), { ...base, search: "golf association" }, now, names)).toBe(true);
    expect(matches(event(), { ...base, search: "golf association" }, now)).toBe(false);
  });
});
