// @vitest-environment happy-dom

import { describe, it, expect, vi, afterEach } from "vitest";
import type { CoreEvent, EventSearchResponse } from "../../lib/api-client";
import { searchEvents } from "../../lib/api-client";
import { EventList } from "./event-list";

vi.mock("../../lib/api-client", () => ({
  searchEvents: vi.fn(),
  fetchZipCentroids: vi.fn(),
}));

if (!customElements.get("event-list")) customElements.define("event-list", EventList);

const event = (id: number, starts_on: string): CoreEvent => ({
  id,
  name: `Event ${id}`,
  organization_name: "OGA",
  starts_on,
  ends_on: starts_on,
  usga: false,
  mens: true,
  womens: true,
  min_age: null,
  max_age: null,
  min_handicap: null,
  max_handicap: null,
  registration_starts_at: null,
  registration_ends_at: null,
  registration_url: null,
  entry_form_url: null,
  pairings_results_url: null,
  cancelled: false,
  notice: null,
  clubs: [],
  logos: [],
});

// Like Core: only the requested season comes back.
const season = (year: string, count: number): EventSearchResponse => ({
  events: Array.from({ length: count }, (_, i) => event(i + 1, `${year}-06-0${i + 1}`)),
  meta: {
    total_count: count,
    years: [2027, 2026],
    organizations: [{ short_name: "OGA", name: "Ohio Golf Association", logo_url: "/oga.webp" }],
  },
});

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function mount() {
  const el = document.createElement("event-list") as EventList;
  el.setAttribute("year", "2027");
  el.setAttribute("now", "2027-01-01T12:00:00Z");
  document.body.append(el);
  await settle();
  return el;
}

const root = (el: EventList) => el.shadowRoot!;
const count = (el: EventList) => root(el).querySelector(".count")!.textContent;
const pick = (el: EventList, year: string) => {
  const select = root(el).querySelector<HTMLSelectElement>('[name="year"]')!;
  select.value = year;
  select.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
};

afterEach(() => {
  document.body.innerHTML = "";
  vi.mocked(searchEvents).mockReset();
});

describe("event-list season loading", () => {
  it("keeps the latest season when an earlier request answers last", async () => {
    vi.mocked(searchEvents).mockResolvedValueOnce(season("2027", 3));
    const el = await mount();
    expect(count(el)).toBe("3 events in 2027");

    const slow2026 = deferred<EventSearchResponse>();
    vi.mocked(searchEvents)
      .mockReturnValueOnce(slow2026.promise)
      .mockResolvedValueOnce(season("2027", 3));
    pick(el, "2026");
    pick(el, "2027");
    await settle();
    slow2026.resolve(season("2026", 5));
    await settle();

    expect(count(el)).toBe("3 events in 2027");
    expect(root(el).querySelectorAll("li.row")).toHaveLength(3);
  });

  it("shows only the error after a failed season, and its retry loads that season", async () => {
    vi.mocked(searchEvents).mockResolvedValueOnce(season("2027", 3));
    const el = await mount();

    vi.mocked(searchEvents).mockRejectedValueOnce(new Error("503"));
    pick(el, "2026");
    await settle();
    expect(el.getAttribute("data-state")).toBe("error");
    expect(count(el)).toBe("");

    // Filtering while the season is missing must not bring back the old rows.
    root(el).querySelector<HTMLButtonElement>("[data-open]")!.click();
    expect(root(el).querySelector("[data-retry]")).not.toBeNull();
    expect(root(el).querySelectorAll("li.row")).toHaveLength(0);

    vi.mocked(searchEvents).mockResolvedValueOnce(season("2026", 5));
    root(el).querySelector<HTMLButtonElement>("[data-retry]")!.click();
    await settle();
    expect(vi.mocked(searchEvents).mock.lastCall![1]).toEqual({ year: "2026" });
    expect(el.getAttribute("data-state")).toBe("results");
  });

  it("clears every filter from the empty state but stays on the season", async () => {
    vi.mocked(searchEvents).mockResolvedValueOnce(season("2027", 3));
    const el = await mount();
    const search = root(el).querySelector<HTMLInputElement>('[name="search"]')!;
    search.value = "nothing like this";
    search.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    expect(count(el)).toBe("0 events in 2027");

    root(el).querySelector<HTMLButtonElement>("[data-clear]")!.click();
    expect(count(el)).toBe("3 events in 2027");
    expect(root(el).querySelector<HTMLInputElement>('[name="search"]')!.value).toBe("");
  });
});

describe("event-list card footer", () => {
  const stage = (id: number, starts_on: string, extra: Partial<CoreEvent> = {}): CoreEvent => ({
    ...event(id, starts_on),
    registration_starts_at: "2027-03-15T13:00:00Z",
    registration_ends_at: "2027-05-24T03:59:00Z",
    registration_url: `https://register.example/${id}`,
    pairings_results_url: `https://www.golfgenius.com/pages/${id}`,
    ...extra,
  });
  const footers = (el: EventList) =>
    [...root(el).querySelectorAll<HTMLElement>(".foot")].map((foot) => {
      const button = foot.querySelector<HTMLAnchorElement>("a.btn");
      return [
        foot.className.replace("foot ", ""),
        foot.querySelector(".st p")!.textContent!.replace(/\s+/g, " ").trim(),
        button
          ? `${button.textContent}${button.classList.contains("secondary") ? " (outline)" : ""} → ${button.getAttribute("href")}`
          : "no button",
        ...[...foot.querySelectorAll<HTMLAnchorElement>(".links a")].map((a) => `${a.textContent} → ${a.getAttribute("href")}`),
      ];
    });

  it("sends every stage of an event with a page to that page, and states the stage", async () => {
    vi.mocked(searchEvents).mockResolvedValue({
      ...season("2027", 0),
      events: [stage(1, "2027-06-01"), stage(2, "2027-06-02"), stage(3, "2027-02-03")],
    });
    const el = await mount();
    el.links = { 1: "/events/2027/a", 2: "/events/2027/b", 3: "/events/2027/c" };
    el.setAttribute("now", "2027-03-01T12:00:00Z");
    // Upcoming events come first, finished ones after.
    expect(footers(el)).toEqual([
      ["is-soon", "Registration opens Mar 15 9:00 AM ET", "View (outline) → /events/2027/a"],
      ["is-soon", "Registration opens Mar 15 9:00 AM ET", "View (outline) → /events/2027/b"],
      ["is-done", "Results posted", "View (outline) → /events/2027/c"],
    ]);
    el.setAttribute("now", "2027-04-01T12:00:00Z");
    expect(footers(el).slice(0, 2)).toEqual([
      ["is-open", "Registration open Closes May 23", "Register → /events/2027/a"],
      ["is-open", "Registration open Closes May 23", "Register → /events/2027/b"],
    ]);
    el.setAttribute("now", "2027-06-01T12:00:00Z");
    expect(footers(el)[0]).toEqual([
      "is-live",
      "In progress",
      "View (outline) → /events/2027/a",
      "Pairings & results → https://www.golfgenius.com/pages/1",
    ]);
  });

  it("keeps pairings one click away with or without a page, and the entry form without one", async () => {
    const extra = { entry_form_url: "https://files.example/entry.pdf" };
    vi.mocked(searchEvents).mockResolvedValue({
      ...season("2027", 0),
      events: [
        stage(1, "2027-06-01", extra),
        stage(2, "2027-06-02", extra),
        stage(3, "2027-06-03", { cancelled: true }),
        stage(4, "2027-06-04", { registration_starts_at: null, registration_ends_at: null }),
      ],
    });
    const el = await mount();
    el.links = { 1: "/events/2027/a" };
    // Entries closed, the week before play: pairings are up.
    el.setAttribute("now", "2027-05-28T12:00:00Z");
    expect(footers(el)).toEqual([
      [
        "is-closed",
        "Entries closed Pairings posted",
        "View (outline) → /events/2027/a",
        "Pairings → https://www.golfgenius.com/pages/1",
      ],
      [
        "is-closed",
        "Entries closed Pairings posted",
        "Pairings (outline) → https://www.golfgenius.com/pages/2",
        "Entry information → https://files.example/entry.pdf",
      ],
      ["is-cancelled", "Cancelled", "no button"],
      ["is-closed", "Upcoming", "no button", "Pairings → https://www.golfgenius.com/pages/4"],
    ]);
    el.setAttribute("now", "2027-06-02T12:00:00Z");
    expect(footers(el)[1].slice(0, 3)).toEqual([
      "is-live",
      "In progress",
      "Pairings & results (outline) → https://www.golfgenius.com/pages/2",
    ]);
  });

  it("doesn't offer Register before Core has the entry form, as the event page doesn't", async () => {
    vi.mocked(searchEvents).mockResolvedValue({
      ...season("2027", 0),
      events: [stage(1, "2027-06-01", { registration_url: null }), stage(2, "2027-06-02", { registration_url: null })],
    });
    const el = await mount();
    el.links = { 1: "/events/2027/a" };
    el.setAttribute("now", "2027-04-01T12:00:00Z");
    expect(footers(el)).toEqual([
      ["is-soon", "Registration opens soon", "View (outline) → /events/2027/a"],
      ["is-soon", "Registration opens soon", "no button"],
    ]);
  });

  it("without a page, links out only when there is somewhere to go", async () => {
    vi.mocked(searchEvents).mockResolvedValue({
      ...season("2027", 0),
      events: [stage(1, "2027-06-01"), stage(2, "2027-02-02"), stage(3, "2027-02-03", { pairings_results_url: null })],
    });
    const el = await mount();
    el.setAttribute("now", "2027-03-01T12:00:00Z");
    expect(footers(el)).toEqual([
      ["is-soon", "Registration opens Mar 15 9:00 AM ET", "no button"],
      ["is-done", "Results posted", "Results (outline) → https://www.golfgenius.com/pages/2"],
      ["is-done", "Completed", "no button"],
    ]);
    el.setAttribute("now", "2027-04-01T12:00:00Z");
    expect(footers(el)[0]).toEqual([
      "is-open",
      "Registration open Closes May 23",
      "Register → https://register.example/1",
    ]);
  });

  it("redraws on its own when an event's stage changes while the page is open", async () => {
    vi.mocked(searchEvents).mockResolvedValue({ ...season("2027", 0), events: [stage(1, "2027-06-01")] });
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      vi.setSystemTime(new Date("2027-03-15T12:59:00Z"));
      const el = await mount();
      el.links = { 1: "/events/2027/a" };
      el.removeAttribute("now");
      expect(footers(el)[0][2]).toBe("View (outline) → /events/2027/a");
      vi.setSystemTime(new Date("2027-03-15T13:00:30Z"));
      vi.advanceTimersByTime(60_000);
      expect(footers(el)[0][2]).toBe("Register → /events/2027/a");
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves the cards alone while nothing changes, keeps focus through a redraw, and stops on removal", async () => {
    vi.mocked(searchEvents).mockResolvedValue({
      ...season("2027", 0),
      events: [stage(1, "2027-06-01"), stage(2, "2027-06-02")],
    });
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      vi.setSystemTime(new Date("2027-03-15T12:50:00Z"));
      const el = await mount();
      el.links = { 1: "/events/2027/a", 2: "/events/2027/b" };
      el.removeAttribute("now");
      const before = root(el).querySelector(".row");
      vi.advanceTimersByTime(60_000);
      expect(root(el).querySelector(".row")).toBe(before);

      root(el).querySelector<HTMLElement>('[data-event="2"] a.btn')!.focus();
      vi.setSystemTime(new Date("2027-03-15T13:00:30Z"));
      vi.advanceTimersByTime(60_000);
      expect(root(el).querySelector(".row")).not.toBe(before);
      expect(root(el).activeElement?.closest("[data-event]")?.getAttribute("data-event")).toBe("2");
      expect(root(el).activeElement?.textContent).toBe("Register");

      el.remove();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
