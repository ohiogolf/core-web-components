import {
  fetchZipCentroids,
  searchEvents,
  type CoreEvent,
  type EventOrganization,
  type ZipCentroids,
} from "../../lib/api-client";
import {
  dateBlock,
  dateRange,
  defaultFilters,
  eligibility,
  isQualifier,
  matches,
  monthKey,
  monthTitle,
  ohioToday,
  pairings,
  safeUrl,
  status,
  venue,
  weekdays,
  type Filters,
} from "./event-schedule";
import { styles } from "./event-list.styles";

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Line icons standing in for Core's Font Awesome ones, drawn in the text color.
const ICON_PATHS = {
  date: '<rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3"/>',
  venue: '<path d="M8 14s4.5-4.2 4.5-7.5a4.5 4.5 0 0 0-9 0C3.5 9.8 8 14 8 14z"/><circle cx="8" cy="6.5" r="1.6"/>',
  division: '<circle cx="8" cy="3.8" r="1.8"/><path d="M5 14V9.5L4 9l1-3.2h6L12 9l-1 .5V14M8 9.5V14"/>',
  age: '<path d="M3 13.5h10M4 13.5V8.5h8v5M8 8.5V6M8 2.5c.8 1 .8 1.8 0 2.4-.8-.6-.8-1.4 0-2.4z"/>',
  handicap: '<path d="M2.5 13.5h11M4 11l3-3.5 2.5 2L13 4.5M10.5 4.5H13V7"/>',
  notice: '<path d="M3 6.5h2.5L11 3.5v9l-5.5-3H3zM5.5 9.5l1 3.5M13 6.5v3"/>',
  flag: '<path d="M4 14V2.5M4 3h7.5l-1.8 2.7L11.5 8.5H4"/>',
};
const icon = (name: keyof typeof ICON_PATHS) =>
  `<svg class="icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[name]}</svg>`;

const DISTANCES = [150, 100, 50, 25, 10, 5];

/**
 * A season of events from Core, one row per event, with the filters Core's
 * event search supports. Attributes set the starting filters:
 * `organization` (comma-separated short names), `usga` ("true" for only USGA
 * qualifiers, "false" to hide them) and `year`.
 */
// Sized like the cards it stands in for, so the page doesn't look empty
// while a season loads.
const LOADING = `<div class="loading" role="status"><span class="spinner" aria-hidden="true"></span><p>Loading events…</p></div>`;

export class EventList extends HTMLElement {
  static observedAttributes = ["now"];

  private eventLinks: Record<number, string> = {};

  /**
   * Event pages on the host site, by Core event ID. An event with a page
   * sends every action there: its name, and the card's one button ("View",
   * or "Register" while entries are open). The page leads on to the entry
   * form or the results.
   */
  get links() {
    return this.eventLinks;
  }
  set links(value: Record<number, string>) {
    this.eventLinks = value ?? {};
    if (this.loaded) this.renderBody();
  }

  private events: CoreEvent[] = [];
  private organizations: EventOrganization[] = [];
  private years: number[] = [];
  private filters: Filters = defaultFilters();
  private zip = "";
  private zips?: Promise<ZipCentroids>;
  private loaded = false;
  // Bumped by every load, so a slow response for an older season is dropped.
  private request = 0;
  private clock?: ReturnType<typeof setInterval>;
  private stages = "";
  private wired = false;

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  connectedCallback() {
    this.setAttribute("data-state", "loading");
    this.shadowRoot!.innerHTML = `
      <style>${styles}</style>
      <div class="tools" part="tools"></div>
      <p class="count" aria-live="polite"></p>
      <div class="body">${LOADING}</div>
    `;
    // Reconnecting starts over, so the filters are drawn again.
    this.loaded = false;
    this.zip = "";
    this.filters = this.startingFilters();
    this.wireTools();
    this.load();
    // Buttons follow the visitor's clock: when an event's stage changes while
    // the page is open (entries open, play starts), the list redraws. Only
    // then, so focus inside the list isn't reset every minute.
    this.clock = setInterval(() => {
      if (this.loaded && this.stage(this.now) !== this.stages) this.renderBody();
    }, 60_000);
  }

  disconnectedCallback() {
    this.request++;
    clearInterval(this.clock);
  }

  /** Every event's stage at this moment, to tell when a redraw is due. */
  private stage(now: Date) {
    return this.events.map((event) => `${status(event, now).kind}${pairings(event, now) ? "+" : ""}`).join();
  }

  attributeChangedCallback() {
    if (this.getAttribute("data-state") === "results") this.renderBody();
  }

  private get baseUrl() {
    return this.getAttribute("api-base-url") ?? "https://core.ohiogolf.org";
  }

  private get now() {
    // A review override such as ?now=2027-06-01T13:00:00Z; nonsense falls back to the clock.
    const value = this.getAttribute("now");
    const date = value ? new Date(value) : new Date();
    return Number.isNaN(+date) ? new Date() : date;
  }

  private startingFilters(): Filters {
    const usga = this.getAttribute("usga");
    return {
      ...defaultFilters(),
      organizations: (this.getAttribute("organization") ?? "")
        .split(",")
        .map((name) => name.trim().toLowerCase())
        .filter(Boolean),
      usga: usga === "true" ? "only" : usga === "false" ? "exclude" : "include",
      year: this.getAttribute("year") ?? this.filters.year,
    };
  }

  private async load() {
    const id = ++this.request;
    this.setAttribute("data-state", "loading");
    this.shadowRoot!.querySelector(".count")!.textContent = "";
    const body = this.shadowRoot!.querySelector<HTMLElement>(".body")!;
    body.setAttribute("aria-busy", "true");
    body.innerHTML = LOADING;
    try {
      const response = await searchEvents(this.baseUrl, { year: this.filters.year });
      if (id !== this.request) return;
      this.events = response.events;
      this.organizations = response.meta.organizations;
      this.years = response.meta.years;
      // Core shows the latest season unless told otherwise.
      if (!this.filters.year && this.years.length) this.filters.year = String(this.years[0]);
      if (!this.loaded) this.renderTools();
      this.loaded = true;
      body.removeAttribute("aria-busy");
      this.setAttribute("data-state", "results");
      this.renderBody();
    } catch {
      if (id !== this.request) return;
      body.removeAttribute("aria-busy");
      this.setAttribute("data-state", "error");
      body.innerHTML = `<div class="note" role="alert"><p>The schedule didn't load.</p><button type="button" class="btn secondary" data-retry>Try again</button></div>`;
    }
  }

  private renderTools() {
    const tools = this.shadowRoot!.querySelector(".tools")!;
    const f = this.filters;
    const option = (value: string, label: string, current: string) =>
      `<option value="${escape(value)}"${value === current ? " selected" : ""}>${escape(label)}</option>`;
    const panelOpen = tools.querySelector(".more:not([hidden])") != null;
    tools.innerHTML = `
      <div class="bar">
        <label class="search">
          <span class="sr">Search events</span>
          <input name="search" type="search" placeholder="Event, club or city" autocomplete="off" value="${escape(f.search)}">
        </label>
        <button type="button" class="more-toggle" aria-expanded="${panelOpen}" aria-controls="more">
          Filters <span class="badge" hidden></span>
        </button>
      </div>
      <div class="more" id="more"${panelOpen ? "" : " hidden"}>
        <div class="fields">
          <label>Season
            <select name="year">${this.years.map((y) => option(String(y), String(y), f.year)).join("")}</select>
          </label>
          <label>Division
            <select name="gender">
              ${option("", "Any", f.gender)}${option("men", "Men", f.gender)}${option("women", "Women", f.gender)}
            </select>
          </label>
          <label>Birthdate
            <input name="birthdate" type="date" max="${ohioToday(this.now)}" value="${escape(f.birthdate ?? "")}" aria-describedby="age-hint">
          </label>
          <label>Handicap index
            <input name="handicap" type="number" inputmode="decimal" step="0.1" min="-10" max="54" placeholder="Any" value="${f.handicap ?? ""}">
          </label>
          <label>ZIP code
            <input name="zip" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" placeholder="Any" autocomplete="postal-code" value="${escape(this.zip)}" aria-describedby="zip-hint">
          </label>
          <label>Within
            <select name="distance">${DISTANCES.map((d) =>
              option(String(d), `${d} miles`, String(f.distance ?? 50)),
            ).join("")}</select>
          </label>
          <label>USGA qualifiers
            <select name="usga">
              ${option("include", "Include", f.usga)}${option("only", "Only USGA", f.usga)}${option("exclude", "Hide", f.usga)}
            </select>
          </label>
        </div>
        <p class="hint" id="zip-hint" aria-live="polite"></p>
        <p class="hint" id="age-hint">Your birthdate checks each event's age limits on its first day.</p>
      </div>
      <div class="chips" role="group" aria-label="Organizations">
        <button type="button" data-open aria-pressed="${f.openOnly}">Registration open</button>
        <span class="sep" aria-hidden="true"></span>
        ${this.organizations
          .map((org) => {
            const key = org.short_name.toLowerCase();
            const logo = safeUrl(org.logo_url);
            return `<button type="button" data-org="${escape(key)}" aria-pressed="${f.organizations.includes(key)}" title="${escape(org.name)}">${
              logo ? `<img src="${escape(logo)}" alt="" width="24" height="24">` : ""
            }${escape(org.short_name)}</button>`;
          })
          .join("")}
      </div>
    `;
    this.fadeChips();
  }

  /** Listens once on the shadow root, so redrawn controls need no new listeners. */
  private wireTools() {
    if (this.wired) return;
    this.wired = true;
    const root = this.shadowRoot!;

    root.addEventListener("click", (e) => {
      const button = (e.target as HTMLElement).closest("button");
      if (!button) return;
      if (button.hasAttribute("data-retry")) {
        this.load();
      } else if (button.hasAttribute("data-clear")) {
        this.zip = "";
        this.filters = { ...this.startingFilters(), year: this.filters.year };
        this.renderTools();
        this.renderBody();
      } else if (button.classList.contains("more-toggle")) {
        const more = root.querySelector<HTMLElement>(".more")!;
        more.hidden = !more.hidden;
        button.setAttribute("aria-expanded", String(!more.hidden));
      } else if (button.closest(".chips")) {
        const pressed = button.getAttribute("aria-pressed") !== "true";
        button.setAttribute("aria-pressed", String(pressed));
        if (button.hasAttribute("data-open")) this.filters.openOnly = pressed;
        else {
          const key = button.dataset.org!;
          const rest = this.filters.organizations.filter((org) => org !== key);
          this.filters.organizations = pressed ? [...rest, key] : rest;
        }
        this.renderBody();
      }
    });

    // On phones the chips scroll sideways; keep a focused chip fully in view.
    root.addEventListener("focusin", (e) => {
      const chip = (e.target as HTMLElement).closest(".chips button");
      chip?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    root.addEventListener("scroll", () => this.fadeChips(), { capture: true });

    root.addEventListener("input", (e) => {
      const field = e.target as HTMLInputElement | HTMLSelectElement;
      if (!field.closest(".tools")) return;
      const value = field.value;
      switch (field.name) {
        case "search":
          this.filters.search = value;
          break;
        case "year":
          this.filters.year = value;
          this.load();
          return;
        case "gender":
          this.filters.gender = value as Filters["gender"];
          break;
        case "birthdate": {
          // Only a real past date limits the list; a half-typed or future one is flagged.
          const ok = value === "" || (field.validity.valid && value <= ohioToday(this.now));
          field.toggleAttribute("aria-invalid", !ok);
          this.filters.birthdate = ok && value ? value : undefined;
          break;
        }
        case "handicap": {
          const number = Number(value);
          const ok = value === "" || (field.validity.valid && Number.isFinite(number));
          field.toggleAttribute("aria-invalid", !ok);
          this.filters.handicap = ok && value !== "" ? number : undefined;
          break;
        }
        case "usga":
          this.filters.usga = value as Filters["usga"];
          break;
        case "zip":
          this.zip = value.replace(/\D/g, "");
          this.locate();
          return;
        case "distance":
          this.filters.distance = this.filters.near ? Number(value) : undefined;
          break;
      }
      this.renderBody();
    });
  }

  /** Fades the chip row's edge only while more chips sit past it. */
  private fadeChips() {
    const chips = this.shadowRoot!.querySelector<HTMLElement>(".chips");
    if (!chips) return;
    const more = chips.scrollLeft + chips.clientWidth < chips.scrollWidth - 1;
    chips.classList.toggle("has-more", more);
  }

  /** Turns the typed ZIP into a point, once it has five digits. */
  private async locate() {
    const root = this.shadowRoot!;
    const hint = root.querySelector<HTMLElement>("#zip-hint")!;
    const field = root.querySelector<HTMLInputElement>('[name="zip"]')!;
    const zip = this.zip;
    this.filters.near = undefined;
    this.filters.distance = undefined;
    hint.textContent = "";
    field.removeAttribute("aria-invalid");
    this.renderBody();
    if (zip.length !== 5) return;
    try {
      this.zips ??= fetchZipCentroids(this.baseUrl);
      const point = (await this.zips)[zip];
      if (zip !== this.zip) return;
      if (point) {
        const distance = root.querySelector<HTMLSelectElement>('[name="distance"]')!;
        this.filters.near = { lat: point[0], lng: point[1] };
        this.filters.distance = Number(distance.value);
      } else {
        field.setAttribute("aria-invalid", "true");
        hint.textContent = `${zip} isn't a ZIP code in Ohio or a neighboring state.`;
      }
    } catch {
      this.zips = undefined;
      if (zip !== this.zip) return;
      hint.textContent = "Distance search didn't load. Change the ZIP code to try again.";
    }
    this.renderBody();
  }

  /** Filters in the panel that differ from where the list started. */
  private panelChanges() {
    const start = this.startingFilters();
    const f = this.filters;
    return [
      f.gender !== "",
      !!f.birthdate,
      f.handicap != null,
      f.usga !== start.usga,
      !!f.near,
    ].filter(Boolean).length;
  }

  private renderBody() {
    if (this.getAttribute("data-state") !== "results") return;
    const now = this.now;
    this.stages = this.stage(now);
    const names = Object.fromEntries(this.organizations.map((org) => [org.short_name, org.name]));
    const shown = this.events.filter((event) => matches(event, this.filters, now, names));
    const plural = shown.length === 1 ? "event" : "events";
    this.shadowRoot!.querySelector(".count")!.textContent = `${shown.length} ${plural} in ${this.filters.year}`;
    const badge = this.shadowRoot!.querySelector<HTMLElement>(".badge");
    if (badge) {
      const changes = this.panelChanges();
      badge.hidden = !changes;
      badge.textContent = String(changes);
    }
    const body = this.shadowRoot!.querySelector(".body")!;
    if (!shown.length) {
      body.innerHTML = `<div class="note"><p><b>No events match.</b> Try more organizations, or clear the filters.</p><button type="button" class="btn secondary" data-clear>Clear filters</button></div>`;
      return;
    }
    // A redraw replaces every card; put keyboard focus back on the same
    // link so a stage change elsewhere doesn't drop the visitor's place.
    const focused = this.shadowRoot!.activeElement?.closest<HTMLElement>(".body a");
    const card = focused?.closest<HTMLElement>("[data-event]")?.dataset.event;
    const which = focused?.classList.contains("btn") ? "a.btn" : ".name a";
    body.innerHTML = this.list(shown, now);
    if (card) body.querySelector<HTMLElement>(`[data-event="${card}"] ${which}`)?.focus({ preventScroll: true });
  }

  // The season by month, every event on its own row.
  private list(events: CoreEvent[], now: Date) {
    const months = new Map<string, CoreEvent[]>();
    for (const event of events) {
      const key = monthKey(event);
      months.set(key, [...(months.get(key) ?? []), event]);
    }
    return [...months]
      .map(
        ([key, rows]) => `
          <section class="month">
            <h2>${monthTitle(key)}</h2>
            <ol class="rows">${rows.map((event) => this.row(event, now)).join("")}</ol>
          </section>`,
      )
      .join("");
  }

  private row(event: CoreEvent, now: Date) {
    const { month, day } = dateBlock(event);
    const tags = eligibility(event);
    const kind = event.usga ? "USGA qualifier" : isQualifier(event) ? "Qualifier" : "";
    const kicker = [event.organization_name, kind]
      .filter(Boolean)
      .join(" · ");
    const notice = event.notice?.trim();
    return `
      <li class="row" data-event="${event.id}">
        <div class="top">
        <time class="date" datetime="${escape(event.starts_on)}"><span>${month}</span><b>${day}</b></time>
        <div class="main">
          <p class="kicker">
            <span class="logos">${(event.logos ?? [])
              .map(safeUrl)
              .filter(Boolean)
              .map((src) => `<img src="${escape(src!)}" alt="" width="24" height="24" loading="lazy">`)
              .join("")}</span>
            ${escape(kicker)}
          </p>
          ${this.name(event)}
          <ul class="facts">
            <li>${icon("date")}<span>${dateRange(event)} · ${weekdays(event)}</span></li>
            <li>${icon("venue")}<span>${escape(venue(event))}</span></li>
          </ul>
          ${
            tags.length
              ? `<ul class="facts tags">${tags
                  .map((tag) => `<li>${icon(tag.kind)}<span>${escape(tag.text)}</span></li>`)
                  .join("")}</ul>`
              : ""
          }
          ${notice ? `<p class="notice">${icon("notice")}<span>${escape(notice)}</span></p>` : ""}
        </div>
        </div>
        ${this.foot(event, now)}
      </li>`;
  }

  private name(event: CoreEvent) {
    const href = safeUrl(this.links[event.id]);
    const text = escape(event.name);
    // Four qualifiers share a name, so each link also says where and when.
    const label = escape(`${event.name}, ${venue(event)}, ${dateRange(event)}`);
    return `<h3 class="name">${href ? `<a href="${escape(href)}" aria-label="${label}">${text}</a>` : text}</h3>`;
  }

  /**
   * The card's footer: where the event stands, tinted by state, and at most
   * one button. With a host page the button always opens it; without one it
   * goes to Core's registration or Golf Genius link, when there is one.
   */
  private foot(event: CoreEvent, now: Date) {
    const s = status(event, now);
    const soon = pairings(event, now);
    const page = safeUrl(this.links[event.id]);
    const [tone, text, note] = ((): [string, string, string?] => {
      switch (s.kind) {
        case "opens":
          return ["soon", `Registration ${s.label.replace(/^Opens/, "opens")}`, s.detail.replace(/^at /, "")];
        case "open":
          // Core's dates say open, but without its link nobody can enter
          // yet; the event page says the same.
          return s.href ? ["open", "Registration open", s.detail] : ["soon", "Registration opens soon"];
        case "closed":
          return ["closed", "Entries closed", soon ? "Pairings posted" : undefined];
        case "playing":
          return ["live", "In progress"];
        case "results":
          return ["done", "Results posted"];
        case "finished":
          return ["done", "Completed"];
        case "cancelled":
          return ["cancelled", "Cancelled"];
        default:
          return ["closed", "Upcoming"];
      }
    })();
    let button: { label: string; href: string; primary?: boolean } | undefined;
    const canEnter = s.kind === "open" && Boolean(s.href);
    if (page) button = { label: canEnter ? "Register" : "View", href: page, primary: canEnter };
    else if (s.kind === "open" && s.href) button = { label: "Register", href: s.href, primary: true };
    else if ((s.kind === "playing" || s.kind === "results") && s.href) button = { label: s.label, href: s.href };
    else if (s.kind === "closed" && soon) button = soon;
    // Pairings and live scoring stay one click away, as on Core's list and
    // the Rails event page, even when the button opens our page. The entry
    // form lives on our page; without one it stays a small link here.
    const links: string[] = [];
    const entry = safeUrl(event.entry_form_url);
    const golfGenius =
      soon && (page || s.kind !== "closed") ? soon : page && s.kind === "playing" && s.href ? s : undefined;
    if (golfGenius) links.push(`<a href="${escape(golfGenius.href!)}">${golfGenius.label}</a>`);
    if (!page && entry) links.push(`<a href="${escape(entry)}">Entry information</a>`);
    const mark = tone === "done" ? `<span class="badge-icon">${icon("flag")}</span>` : `<span class="dot"></span>`;
    return `<div class="foot is-${tone}">
          <div class="st">
            <p>${mark}<span><b>${escape(text)}</b>${note ? ` <small>${escape(note)}</small>` : ""}</span></p>
            ${links.length ? `<p class="links">${links.join("")}</p>` : ""}
          </div>
          ${
            button
              ? // "View" alone says little to a screen reader; name the event too.
                `<a class="btn${button.primary ? "" : " secondary"}" href="${escape(button.href)}" aria-label="${escape(`${button.label}: ${event.name}, ${venue(event)}, ${dateRange(event)}`)}">${escape(button.label)}</a>`
              : ""
          }
        </div>`;
  }
}
