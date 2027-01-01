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

describe("event-list results button", () => {
  it("opens the host's event page when it has one, and Core's link otherwise", async () => {
    const finished = (id: number) => ({
      ...event(id, "2027-06-01"),
      pairings_results_url: `https://www.golfgenius.com/pages/${id}`,
    });
    vi.mocked(searchEvents).mockResolvedValue({
      ...season("2027", 0),
      events: [finished(1), finished(2)],
    });
    const el = await mount();
    el.setAttribute("now", "2027-07-01T12:00:00Z");
    el.links = { 1: "/events/2027/ohio-amateur-championship" };
    const buttons = [...root(el).querySelectorAll<HTMLAnchorElement>(".act a.btn")];
    expect(buttons.map((b) => [b.textContent, b.getAttribute("href")])).toEqual([
      ["Results", "/events/2027/ohio-amateur-championship#results"],
      ["Results", "https://www.golfgenius.com/pages/2"],
    ]);
  });
});

describe("event-list register button", () => {
  it("opens the host's event page while entries are open, and the entry form otherwise", async () => {
    const open = (id: number) => ({
      ...event(id, "2027-06-01"),
      registration_starts_at: "2027-03-15T13:00:00Z",
      registration_ends_at: "2027-05-24T03:59:00Z",
      registration_url: `https://register.example/${id}`,
    });
    const playing = {
      ...event(3, "2027-04-01"),
      ends_on: "2027-04-03",
      pairings_results_url: "https://www.golfgenius.com/pages/3",
    };
    vi.mocked(searchEvents).mockResolvedValue({
      ...season("2027", 0),
      events: [playing, open(1), open(2)],
    });
    const el = await mount();
    el.setAttribute("now", "2027-04-02T12:00:00Z");
    el.links = { 1: "/events/2027/ohio-amateur-qualifier", 3: "/events/2027/live-event" };
    const buttons = [...root(el).querySelectorAll<HTMLAnchorElement>(".act a.btn")];
    expect(buttons.map((b) => [b.textContent, b.getAttribute("href")])).toEqual([
      // A page doesn't take over pairings and live scoring.
      ["Pairings & results", "https://www.golfgenius.com/pages/3"],
      ["Register", "/events/2027/ohio-amateur-qualifier"],
      ["Register", "https://register.example/2"],
    ]);
  });
});
