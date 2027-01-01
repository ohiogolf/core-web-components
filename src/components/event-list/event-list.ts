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
export class EventList extends HTMLElement {
  static observedAttributes = ["now"];

  private eventLinks: Record<number, string> = {};

  /**
   * Event pages on the host site, by Core event ID. Names link there, and so
   * do the Register button while entries are open and a finished event's
   * Results button (to the page's `#results`).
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
      <div class="body"><p class="note">Loading events…</p></div>
    `;
    // Reconnecting starts over, so the filters are drawn again.
    this.loaded = false;
    this.zip = "";
    this.filters = this.startingFilters();
    this.wireTools();
    this.load();
  }

  disconnectedCallback() {
    this.request++;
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
    body.innerHTML = `<p class="note">Loading events…</p>`;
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
    body.innerHTML = this.list(shown, now);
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
      <li class="row">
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
        <div class="act">${this.action(event, now)}</div>
      </li>`;
  }

  private name(event: CoreEvent) {
    const href = safeUrl(this.links[event.id]);
    const text = escape(event.name);
    // Four qualifiers share a name, so each link also says where and when.
    const label = escape(`${event.name}, ${venue(event)}, ${dateRange(event)}`);
    return `<h3 class="name">${href ? `<a href="${escape(href)}" aria-label="${label}">${text}</a>` : text}</h3>`;
  }

  private action(event: CoreEvent, now: Date) {
    const s = status(event, now);
    const detail = "detail" in s && s.detail ? `<small>${escape(s.detail)}</small>` : "";
    const soon = pairings(event, now);
    let main = "";
    if (s.kind === "closed" && soon) {
      // Once entries close, the week's pairings are what golfers come for.
      main = `<a class="btn secondary" href="${escape(soon.href)}">${soon.label}</a>`;
    } else if ((s.kind === "open" || s.kind === "results" || s.kind === "playing") && s.href) {
      const kind = s.kind === "open" ? "btn" : "btn secondary";
      // When the host has a page for the event, Register and Results open it:
      // the page shows eligibility and deadlines before the entry form, and
      // the results with a link on to Golf Genius or the scanned sheet.
      // Pairings and live scoring still go straight to Golf Genius.
      const page = s.kind === "playing" ? undefined : safeUrl(this.links[event.id]);
      const href = page ? (s.kind === "results" ? `${page}#results` : page) : s.href;
      main = `<a class="${kind}" href="${escape(href)}">${escape(s.label)}</a>${detail}`;
    } else if (s.kind !== "none") {
      const label = s.kind === "open" ? "Entries open" : s.label;
      main = `<span class="btn off">${escape(label)}</span>${detail}`;
    }
    const links: string[] = [];
    const entry = safeUrl(event.entry_form_url);
    if (soon && s.kind !== "closed") links.push(`<a href="${escape(soon.href)}">${soon.label}</a>`);
    if (entry) links.push(`<a href="${escape(entry)}">Entry information</a>`);
    return main + (links.length ? `<p class="links">${links.join("")}</p>` : "");
  }
}
