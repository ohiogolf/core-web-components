export const styles = `
  :host {
    --_control: var(--events-control-line, #cdd2d6);
    --_ink: var(--events-ink, #1f2326);
    --_text: var(--events-text, #4a5056);
    --_muted: var(--events-muted, #6b7278);
    --_line: var(--events-line, #e6e8ea);
    --_accent: var(--events-accent, #1a6ad3);
    --_accent-hover: var(--events-accent-hover, #104987);
    --_heading: var(--events-heading, #16365f);
    --_panel: var(--events-panel, #f3eee4);
    --_surface: var(--events-surface, #fff);
    --_fill: var(--events-fill, var(--_heading));
    --_button: var(--events-button, var(--_accent));
    --_button-hover: var(--events-button-hover, var(--_accent-hover));
    --_radius: var(--events-radius, 12px);
    display: block;
    font-family: var(--events-font-family, inherit);
    color: var(--_text);
    font-size: 15px;
    line-height: 1.5;
  }
  *, *::before, *::after { box-sizing: border-box; }
  h3, h4, p, ol, ul { margin: 0; padding: 0; }
  ol, ul { list-style: none; }
  a { color: var(--_accent); text-decoration: none; }
  a:hover { text-decoration: underline; }
  button, input, select { font: inherit; }
  :focus-visible { outline: 3px solid var(--_accent); outline-offset: 2px; }

  /* Filters */
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .tools { display: grid; gap: 14px; padding-bottom: 20px; border-bottom: 1px solid var(--_line); }
  .bar { display: grid; grid-template-columns: minmax(0, 480px) auto; justify-content: start; gap: 12px; }
  .search input {
    width: 100%;
    height: 44px;
    padding: 0 14px;
    border: 1px solid var(--_control);
    border-radius: var(--_radius);
    background: var(--_surface);
    color: var(--_ink);
    font-size: 15px;
  }
  .more-toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 44px;
    padding: 0 16px;
    border: 0;
    border-radius: var(--_radius);
    background: var(--_surface);
    color: var(--_ink);
    font-weight: 600;
    box-shadow: inset 0 0 0 1px var(--_control);
    cursor: pointer;
  }
  .more-toggle:hover { box-shadow: inset 0 0 0 1px var(--_muted); }
  .more-toggle[aria-expanded="true"] { box-shadow: inset 0 0 0 1.5px var(--_heading); }
  .badge {
    min-width: 20px;
    padding: 0 6px;
    border-radius: 999px;
    background: var(--_fill);
    color: #fff;
    font-size: 12px;
    line-height: 20px;
    text-align: center;
  }
  .badge[hidden] { display: none; }
  .chips { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .chips button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    padding: 0 16px;
    border: 0;
    border-radius: 999px;
    background: var(--_surface);
    color: var(--_ink);
    font-size: 15px;
    font-weight: 600;
    box-shadow: inset 0 0 0 1px var(--_control);
    cursor: pointer;
    transition: background-color 160ms ease, box-shadow 160ms ease;
  }
  .chips button img { width: 24px; height: 24px; margin-left: -8px; border-radius: 50%; background: #fff; }
  .chips button:hover { box-shadow: inset 0 0 0 1px var(--_muted); }
  .chips button[aria-pressed="true"] { background: var(--_fill); color: #fff; box-shadow: none; }
  .sep { width: 1px; height: 24px; margin: 0 4px; background: var(--_line); }
  .more { display: grid; gap: 8px; padding: 16px; border-radius: var(--_radius); background: var(--_panel); }
  .more[hidden] { display: none; }
  .fields { display: grid; grid-template-columns: repeat(auto-fill, minmax(164px, 1fr)); gap: 12px; }
  .fields label { display: grid; gap: 4px; color: var(--_text); font-size: 13px; font-weight: 600; }
  .fields select, .fields input {
    width: 100%;
    height: 40px;
    padding: 0 12px;
    border: 1px solid var(--_control);
    border-radius: 8px;
    background: var(--_surface);
    color: var(--_ink);
    font-size: 15px;
  }
  .fields select {
    appearance: none;
    padding-right: 30px;
    background: var(--_surface) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8'%3E%3Cpath d='M1 1.5l5 5 5-5' fill='none' stroke='%236b7278' stroke-width='1.6'/%3E%3C/svg%3E") no-repeat right 12px center;
  }
  .hint { color: var(--_text); font-size: 13px; }
  [aria-invalid] { border-color: #b3261e !important; }
  .hint:empty { display: none; }
  .count { padding: 16px 0 4px; color: var(--_muted); font-size: 13px; }
  .loading {
    display: grid;
    justify-items: center;
    gap: 16px;
    padding: 72px 0;
    color: var(--_muted);
    font-size: 15px;
  }
  .spinner {
    width: 48px;
    height: 48px;
    border: 4px solid var(--_line);
    border-top-color: var(--_heading);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spinner { animation-duration: 2.4s; } }
  .note { padding: 48px 0; text-align: center; color: var(--_muted); }
  .note b { color: var(--_ink); }
  .note .btn { margin-top: 16px; }

  /* Buttons */
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 112px;
    min-height: 44px;
    padding: 8px 20px;
    border: 0;
    border-radius: var(--_radius);
    background: var(--_button);
    color: #fff;
    font-size: 15px;
    font-weight: 700;
    white-space: nowrap;
    cursor: pointer;
  }
  a.btn:hover { background: var(--_button-hover); text-decoration: none; }
  .btn.secondary { background: var(--_surface); color: var(--_heading); box-shadow: inset 0 0 0 1.5px var(--_heading); }
  a.btn.secondary:hover, a.btn.secondary:focus-visible { background: var(--_panel); color: var(--_heading); }

  /* Shared row: date block, details, action */
  .month { padding-top: 32px; }
  .month h2 {
    padding-bottom: 12px;
    color: var(--_heading);
    font-size: 22px;
    font-weight: 700;
    line-height: 1.3;
  }
  /* Each event is a card; its footer says where it stands, tinted by state,
     with the one button that acts on it. */
  /* Two across once there's room, so a card's button stays near its
     details instead of at the far edge of a wide list. */
  .body { container-type: inline-size; }
  .rows { display: grid; gap: 16px; }
  @container (min-width: 860px) {
    .rows { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  .row {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: 14px;
    background: var(--_surface);
    box-shadow: 0 0 0 1px var(--_line);
  }
  /* Side by side, footers line up even when one card runs longer. */
  .row .top { flex: 1; }
  .top {
    display: grid;
    grid-template-columns: 56px 1fr;
    gap: 20px;
    align-items: start;
    padding: 18px 20px;
  }
  .foot {
    --_tint: var(--events-tint, #faf8f3);
    --_mark: #9aa1a7;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px 12px;
    /* A footer with its 44px button; ones without match, so side-by-side
       footers start at the same height. */
    min-height: 61px;
    padding: 8px 12px 8px 20px;
    border-top: 1px solid var(--_line);
    background: var(--_tint);
    font-size: 14px;
  }
  .foot.is-soon { --_tint: var(--events-tint-soon, #f7f1e3); --_mark: #c9a44c; }
  .foot.is-open, .foot.is-live { --_tint: var(--events-tint-open, #eaf2fc); --_mark: var(--_accent); }
  .foot.is-done { --_tint: var(--events-tint-done, #edf1f7); --_mark: var(--_heading); }
  .foot.is-cancelled { --_mark: #a1251b; }
  .st { display: grid; gap: 2px; }
  .st > p:first-child { display: flex; align-items: center; gap: 8px; color: var(--_ink); }
  .st b { font-weight: 600; }
  .st small { margin-left: 4px; color: var(--_text); font-size: 13px; }
  .st .dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--_mark); }
  /* A flag on its own reads like an "F", so finished events get it in a
     small filled circle. */
  .st .badge-icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--_mark);
  }
  /* The flag's box is centered, but its pennant pulls the eye up and left;
     this nudge centers it by eye. */
  .st .badge-icon .icon { width: 12px; height: 12px; margin: 0; color: white; transform: translate(0.5px, 0.5px); }
  .links { display: flex; flex-wrap: wrap; gap: 2px 14px; padding-left: 16px; font-size: 13px; font-weight: 600; }
  .date {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 8px 0;
    border-radius: var(--_radius);
    background: var(--_surface);
    color: var(--_heading);
    box-shadow: 0 0 0 1px var(--events-date-line, #e6dcc6);
    line-height: 1.1;
  }
  .date span { font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; }
  .date b { font-size: 22px; }
  .main { display: grid; gap: 2px; }
  .kicker {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 2px;
    color: var(--_muted);
    font-size: 13px;
    font-weight: 700;
  }
  .logos { display: inline-flex; }
  .logos img { width: 24px; height: 24px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1px var(--_line); }
  .logos img + img { margin-left: -6px; }
  .name { color: var(--_ink); font-size: 17px; font-weight: 700; line-height: 1.35; }
  .name a { color: inherit; }
  .name a::after { content: " ›"; color: var(--_accent); }
  .name a:hover { color: var(--_accent); text-decoration: none; }
  .facts { display: flex; flex-wrap: wrap; gap: 2px 18px; padding-top: 2px; }
  .facts li, .notice { display: flex; align-items: flex-start; gap: 6px; }
  .icon { flex: none; margin-top: 3px; color: var(--_muted); }
  .facts.tags { color: var(--_muted); font-size: 13px; }
  .facts.tags .icon { width: 14px; height: 14px; margin-top: 2px; }
  .notice { margin-top: 6px; color: var(--_ink); font-size: 13px; }
  .notice span { white-space: pre-line; }
  .notice .icon { width: 14px; height: 14px; margin-top: 2px; color: #a8661a; }
  @media (max-width: 700px) {
    .rows { gap: 20px; }
    .top { grid-template-columns: 48px 1fr; gap: 14px; padding: 16px; }
    .foot { padding: 8px 8px 8px 16px; }
    .fields { grid-template-columns: 1fr 1fr; }
    /* One swipeable row of chips, faded at the edge while more sit past it. */
    .chips {
      flex-wrap: nowrap;
      overflow-x: auto;
      margin: -4px -20px -4px -4px;
      padding: 4px 20px 4px 4px;
      scroll-padding-inline: 4px 32px;
      scrollbar-width: none;
    }
    .chips.has-more { mask-image: linear-gradient(to right, #000 calc(100% - 32px), transparent); }
    .chips::-webkit-scrollbar { display: none; }
    .chips button { flex: none; }
    .bar { grid-template-columns: 1fr auto; justify-content: stretch; }
  }
  @media (max-width: 360px) {
    .fields { grid-template-columns: 1fr; }
  }
  @media (prefers-reduced-motion: reduce) {
    * { transition: none !important; }
  }
`;
