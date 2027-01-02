/*
 * Classic Look for Yahoo Mail — Content Script
 *
 * Mirrors settings onto <html> as data-ymc-* attributes, labels the parts of the
 * page listed in parts.js and the pieces of each message row, and tells unread
 * rows from read ones. classic-ui.css does all the styling from those labels.
 *
 * Speed matters here, because Yahoo redraws rows while scrolling. Each row is
 * labeled once, as it is added and before it is drawn, using only its structure.
 * That keeps the stylesheet to simple lookups (no :has()) and avoids asking the
 * browser for computed styles or sizes, which would force extra layout work.
 */
(function () {
  "use strict";

  const PARTS = YMC_PARTS;
  const ROW = `:is(${PARTS.row.selectors.join(", ")})`;
  const PART = "data-ymc-part";
  const STATE = "data-ymc-state";
  const DAY = "data-ymc-day";
  const CHECKED = "data-ymc-checked";
  const PROBE = "data-ymc-probe";

  const MAX_ONE_LINE_PX = 60; // Yahoo's one-line rows are 44px, its others 84px.
  const THEME_INTERVAL_MS = 400;
  const SEARCH_INTERVAL_MS = 300;

  const root = document.documentElement;
  const darkScheme = window.matchMedia("(prefers-color-scheme: dark)");

  let settings = YMC.normalize({});
  let look = YMC.resolveLook(settings);
  let observer = null;

  function setAttr(el, name, value) {
    if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }

  function toggleAttr(el, name, on) {
    if (on) setAttr(el, name, "true");
    else if (el.hasAttribute(name)) el.removeAttribute(name);
  }

  const kebab = (key) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

  /** Everything classic-ui.css needs to know, as attributes on <html>. */
  function applyRootAttributes() {
    const { enabled } = settings;
    const styled = { ...settings, ...look };
    for (const key of Object.keys(YMC.DEFAULTS)) {
      if (key === "enabled" || key === "look" || key in YMC.RANGES) continue;
      const name = `data-ymc-${kebab(key)}`;
      if (enabled) setAttr(root, name, String(styled[key]));
      else root.removeAttribute(name);
    }
    setAttr(root, "data-ymc-enabled", String(enabled));
    // At 100%, leave the email alone instead of applying a zoom that does nothing.
    toggleAttr(root, "data-ymc-email-zoom", enabled && settings.emailTextPct !== 100);
    root.style.setProperty("--ymc-right-margin", `${settings.rightMarginPx}px`);
    root.style.setProperty("--ymc-email-zoom", String(settings.emailTextPct / 100));
  }

  /* ------------------------------------------------------------------------
     Theme detection (light / dark) from the rendered surface luminance
     ------------------------------------------------------------------------ */

  /** Parse a computed color into 0–255 RGB, or null if it is see-through. */
  function parseOpaqueRgb(color) {
    const match = /^(rgba?|color)\((?:srgb )?([^)]+)\)$/.exec(color);
    if (!match) return null;
    const [r, g, b, alpha = 1] = match[2].split(/[\s,/]+/).map(Number);
    if (![r, g, b].every(Number.isFinite) || alpha < 0.2) return null;
    const scale = match[1] === "color" ? 255 : 1;
    return { r: r * scale, g: g * scale, b: b * scale };
  }

  function detectTheme() {
    let el =
      document.querySelector('[data-test-id="virtual-list-container"]') ||
      document.querySelector('[role="main"]') ||
      document.body;

    for (; el; el = el.parentElement) {
      const rgb = parseOpaqueRgb(getComputedStyle(el).backgroundColor);
      if (rgb) {
        const luma = 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b;
        return luma < 120 ? "dark" : "light";
      }
    }
    return darkScheme.matches ? "dark" : "light";
  }

  let themeTimer = 0;

  function syncTheme() {
    if (observer && document.body) setAttr(root, "data-ymc-theme", detectTheme());
  }

  /** Detect now, then once more after the page (or a color fade) has settled. */
  function scheduleThemeSync() {
    if (themeTimer || !document.body) return;
    syncTheme();
    themeTimer = setTimeout(() => {
      themeTimer = 0;
      syncTheme();
    }, THEME_INTERVAL_MS);
  }

  /* ------------------------------------------------------------------------
     Light looks: switch to the light theme Yahoo already ships in the page
     ------------------------------------------------------------------------ */

  const MAX_LIGHT_SWITCHES = 10;
  let darkBody = null; // What Yahoo had on <body>, to put back later.
  let lightSwitches = 0;

  const wantsLight = () => settings.enabled && settings.lightLooks && look.colors !== "yahoo";

  function syncLightTheme() {
    const { body } = document;
    if (!body) return;

    if (!wantsLight()) {
      if (!darkBody) return;
      body.classList.remove("uds-color-mode-light");
      body.classList.add(...darkBody.classes);
      if (darkBody.scheme) setAttr(body, "data-color-scheme", darkBody.scheme);
      darkBody = null;
      return;
    }

    const classes = ["dark", "uds-color-mode-dark"].filter((name) => body.classList.contains(name));
    const scheme = body.getAttribute("data-color-scheme");
    if (classes.length === 0 && scheme !== "dark") return;

    // If Yahoo keeps switching back, let it win rather than flicker forever.
    if (lightSwitches >= MAX_LIGHT_SWITCHES) return;
    if (lightSwitches++ === 0) setTimeout(() => (lightSwitches = 0), 5000);

    darkBody = { classes: classes.length ? classes : (darkBody?.classes ?? []), scheme };
    body.classList.remove(...classes);
    if (classes.includes("uds-color-mode-dark")) body.classList.add("uds-color-mode-light");
    if (scheme === "dark") body.setAttribute("data-color-scheme", "light");
  }

  /* ------------------------------------------------------------------------
     Page parts: find each one by its main selector, else by a backup
     ------------------------------------------------------------------------ */

  const found = new Map();
  let searchTimer = 0;
  let nextSearch = 0;

  /** Look for parts that aren't on the page yet; often nothing is missing. */
  function findMissingParts() {
    const missing = Object.entries(PARTS).filter(
      ([name, { many }]) => !many && !found.get(name)?.isConnected
    );
    if (missing.length === 0) return;

    // Some pages lack some parts for good, so don't search on every change.
    const wait = nextSearch - performance.now();
    if (wait > 0) {
      searchTimer ||= setTimeout(() => {
        searchTimer = 0;
        markParts();
      }, wait);
      return;
    }
    nextSearch = performance.now() + SEARCH_INTERVAL_MS;

    for (const [name, { selectors }] of missing) {
      found.delete(name);
      for (const selector of selectors) {
        const el = document.querySelector(selector);
        if (!el) continue;
        found.set(name, el);
        setAttr(el, PART, name);
        if (name === "list") measureRows();
        if (name === "reader" || name === "panel") scheduleThemeSync();
        break;
      }
    }
  }

  const headerIsComplete = (header) =>
    Boolean(header?.querySelector("#ybar-logo") && header.querySelector("#ybar-inserted-content"));

  function markParts() {
    if (!observer) return;
    findMissingParts();

    // Recolor the top bar and tab bar only when they hold what we expect.
    const header = found.get("header");
    if (header) toggleAttr(header, "data-ymc-complete", headerIsComplete(header));
    const toolbar = found.get("toolbar");
    const hasTabs = Boolean(toolbar?.isConnected && toolbar.querySelector('[role="tab"]'));
    if (toolbar) toggleAttr(toolbar, "data-ymc-complete", hasTabs);
    toggleAttr(root, "data-ymc-tabs", hasTabs);

    for (const badge of found.get("left-rail")?.querySelectorAll('[data-test-id="badge"]') ?? []) {
      const filled = badge.hasChildNodes();
      toggleAttr(badge, "data-ymc-filled", filled);
      const item = badge.closest('[data-test-id="menu-list-item"]');
      if (item) toggleAttr(item, "data-ymc-filled", filled);
    }
  }

  /** One-line or tall rows: only worth measuring once for each list. */
  function measureRows() {
    requestAnimationFrame(() => {
      const row = found.get("list")?.querySelector(ROW);
      if (!row?.offsetHeight) return;
      setAttr(root, "data-ymc-rows", row.offsetHeight <= MAX_ONE_LINE_PX ? "one-line" : "tall");
    });
  }

  /* ------------------------------------------------------------------------
     Rows: label the pieces that classic-ui.css styles
     ------------------------------------------------------------------------ */

  const PIECES = { sender: "sender", subject: "subject", snippet: "snippet", date: "date" };
  const holdsText = (el) => el.querySelector('[id^="email-"]') !== null;

  function labelPieces(row) {
    const pieces = {};
    for (const el of row.querySelectorAll('[id^="email-"]')) {
      if (el.id.startsWith("email-subject-snippet-")) {
        pieces.spoken = el; // Screen-reader text in front of the subject.
        continue;
      }
      const name = PIECES[el.id.split("-", 2)[1]];
      if (!name) continue;
      pieces[name] = el;
      setAttr(el, PART, name);
    }

    const senderBox = pieces.sender?.parentElement;
    if (senderBox && senderBox !== row) setAttr(senderBox, PART, "sender-box");

    // The category label: before the subject in one-line rows, after the sender in tall ones.
    const before = pieces.spoken?.parentElement?.previousElementSibling;
    const after = senderBox?.nextElementSibling;
    const label =
      before && !holdsText(before) ? before : after?.getAttribute("aria-hidden") === "false" ? after : null;
    if (label && !holdsText(label)) setAttr(label, PART, "category");

    // The sender's picture. In tall rows it shares its place with the checkbox.
    const checkbox = row.querySelector('[role="checkbox"]');
    const checkboxBox = checkbox?.parentElement;
    const beside = checkboxBox?.nextElementSibling;
    const shared = beside && !holdsText(checkboxBox) && !holdsText(beside) && beside.querySelector("img, svg");
    const picture = row.querySelector('[data-test-id="avatar-search-by-sender"]') ?? (shared ? beside : null);
    if (picture && !holdsText(picture)) {
      setAttr(picture, PART, "picture");
      if (shared) setAttr(checkboxBox, PART, "checkbox-box");
    }
    toggleAttr(row, CHECKED, checkbox?.getAttribute("aria-checked") === "true");
    return Boolean(picture);
  }

  /* ------------------------------------------------------------------------
     Unread or read, from the cheapest reliable signal
     ------------------------------------------------------------------------ */

  let statusSeen = false;

  function readAriaState(row) {
    for (const id of (row.getAttribute("aria-labelledby") ?? "").split(/\s+/)) {
      if (!/unread|status/i.test(id)) continue;
      const text = document.getElementById(id)?.textContent ?? "";
      if (/\bunread\b/i.test(text)) return "unread";
      if (/\bread\b/i.test(text)) return "read";
    }
    // Row labels include the subject, so only trust a leading status word.
    return /^\s*unread\b/i.test(row.getAttribute("aria-label") ?? "") ? "unread" : null;
  }

  /** State from structure alone, or null if that isn't conclusive. */
  function readQuickState(row) {
    const readAttr = row.getAttribute("data-test-read");
    if (readAttr === "false") return "unread";
    if (readAttr === "true") return "read";

    // Yahoo adds this screen-reader status to unread rows only. Once one has been
    // seen, its absence is just as telling.
    if (row.querySelector('[id^="unread-message-status"]')) {
      statusSeen = true;
      return "unread";
    }
    if (statusSeen) return "read";
    return readAriaState(row);
  }

  function isVisible(el) {
    const cs = getComputedStyle(el);
    if (cs.visibility !== "visible" || parseFloat(cs.opacity) === 0) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  /**
   * Hovering a read row makes Yahoo insert a visible but colorless "mark as
   * unread" button here, so a dot only counts if something is painted.
   */
  function hasVisibleUnreadDot(indicator) {
    return [indicator, ...indicator.querySelectorAll("*")].some(
      (el) =>
        isVisible(el) &&
        (el.localName === "svg" || parseOpaqueRgb(getComputedStyle(el).backgroundColor) !== null)
    );
  }

  function readWeightState(row) {
    const sample =
      row.querySelector('[id^="email-subject-"]:not([id*="snippet"])') ||
      row.querySelector('[id^="email-sender-"]');
    if (!sample) return null;
    return Number(getComputedStyle(sample).fontWeight) >= 600 ? "unread" : "read";
  }

  const needsRowStates = () => settings.unreadStyle !== "off";
  const unsureRows = new Set();
  let scanScheduled = false;

  /** Rows that need computed styles: read them all together, then write. */
  function scanUnsureRows() {
    scanScheduled = false;
    const rows = [...unsureRows].filter((row) => row.isConnected);
    unsureRows.clear();
    if (!observer || !needsRowStates()) return;

    const states = new Map();
    const byWeight = [];
    for (const row of rows) {
      // Hidden rows look "read" because nothing in them is visible; they are
      // checked again when the attribute change that reveals them is observed.
      if (row.getClientRects().length === 0) continue;
      const quick = readQuickState(row);
      const indicator = quick ? null : row.querySelector('[data-test-id="unread-indicator"]');
      if (quick) states.set(row, quick);
      else if (indicator) states.set(row, hasVisibleUnreadDot(indicator) ? "unread" : "read");
      else byWeight.push(row);
    }

    // Last resort: Yahoo's own font weight. The probe attribute suspends our
    // font-weight override (and nothing else) while it is measured.
    for (const row of byWeight) row.setAttribute(PROBE, "");
    for (const row of byWeight) {
      const state = readWeightState(row);
      if (state) states.set(row, state);
    }
    for (const row of byWeight) row.removeAttribute(PROBE);

    for (const [row, state] of states) setAttr(row, STATE, state);
  }

  function classify(row) {
    const state = readQuickState(row);
    if (state) {
      setAttr(row, STATE, state);
      return;
    }
    unsureRows.add(row);
    if (scanScheduled) return;
    scanScheduled = true;
    requestAnimationFrame(scanUnsureRows);
  }

  // Yahoo shows a clock time for today and a date for anything older.
  const isToday = (row) =>
    /\d[:.]\d\d(?![.\d])/.test(row?.querySelector('[id^="email-date-"]')?.textContent ?? "");

  function markDayBreak(row) {
    const above = row.closest("li")?.previousElementSibling?.querySelector(ROW);
    const isBreak = Boolean(above) && isToday(above) && !isToday(row);
    if (isBreak) setAttr(row, DAY, "earlier");
    else if (row.hasAttribute(DAY)) row.removeAttribute(DAY);
  }

  function trackRows(rows) {
    for (const row of rows) {
      setAttr(row, PART, "row");
      labelPieces(row);
      if (needsRowStates()) classify(row);
      if (settings.dayDivider) markDayBreak(row);
    }
  }

  function clearRowStates() {
    for (const row of document.querySelectorAll(`[${STATE}], [${DAY}]`)) {
      row.removeAttribute(STATE);
      row.removeAttribute(DAY);
    }
  }

  /* ------------------------------------------------------------------------
     Health check: which parts the features in use can still find
     ------------------------------------------------------------------------ */

  function partStatus(name) {
    const index = PARTS[name].selectors.findIndex((s) => document.querySelector(s));
    return index === -1 ? "missing" : index === 0 ? "ok" : "backup";
  }

  function checkHealth() {
    const checks = [];
    const check = (label, status) => checks.push({ label, status });
    const checkPart = (name) => check(PARTS[name].label, partStatus(name));

    if (settings.hideRightRail) checkPart("right-rail");
    if (look.squarePanels) checkPart("panel");
    if (look.colors !== "yahoo") {
      const header = PARTS.header.selectors.map((s) => document.querySelector(s)).find(Boolean);
      check(PARTS.header.label, headerIsComplete(header) ? partStatus("header") : "missing");
    }
    if (wantsLight()) check("Light theme", detectTheme() === "light" ? "ok" : "missing");
    if (look.classicFont || settings.clearSidebar) checkPart("left-rail");

    // An empty folder has no rows to check; unlabeled subjects mean they moved.
    const rows = Array.from(document.querySelectorAll(ROW));
    const listHasItems = document.querySelector(
      '[id^="email-subject-"], [data-test-id="virtual-list"] li'
    );
    if (rows.length || listHasItems) {
      checkPart("row");
      if (settings.rowSize !== "yahoo" && root.getAttribute("data-ymc-rows") === "one-line") {
        checkPart("list");
      }
      if (rows.length && needsRowStates()) {
        const explicit = rows.some(
          (row) => readQuickState(row) || row.querySelector('[data-test-id="unread-indicator"]')
        );
        check("Unread status", explicit ? "ok" : rows.some(readWeightState) ? "backup" : "missing");
      }
      if (rows.length && look.hideAvatars) {
        check("Sender pictures", rows.some(labelPieces) ? "ok" : "missing");
      }
    }
    return {
      onMailPage: Boolean(
        rows.length || ["reader", "panel", "left-rail"].some((name) => partStatus(name) !== "missing")
      ),
      checks,
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if (message?.type === "ymc-health") respond(checkHealth());
  });

  /* ------------------------------------------------------------------------
     Change tracking: only what a change touches is looked at again
     ------------------------------------------------------------------------ */

  function onMutations(mutations) {
    const rows = new Set();
    const containers = new Set();
    let partsChanged = false;

    for (const { type, target, addedNodes } of mutations) {
      const el = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
      if (!el) continue;
      const row = el.closest(ROW);
      if (row) {
        rows.add(row);
      } else if (type === "attributes") {
        containers.add(el);
      } else if (el === document.head) {
        scheduleThemeSync();
      } else if (type === "childList") {
        partsChanged = true;
        for (const node of addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) containers.add(node);
        }
      }
    }

    // Changes around rows: the list was mounted, filled, revealed, or re-themed.
    for (const el of containers) {
      if (!el.isConnected) continue;
      if (el.contains(document.body)) scheduleThemeSync();
      if (el.matches(ROW)) rows.add(el);
      else if (el.firstElementChild) for (const row of el.querySelectorAll(ROW)) rows.add(row);
    }

    // A new list just arrived: size its rows before they are seen.
    if (rows.size && !found.get("list")?.isConnected) nextSearch = 0;
    if (partsChanged || containers.has(document.body)) {
      markParts();
      syncLightTheme();
    }
    trackRows(rows);
  }

  function startObserver() {
    if (observer) return;
    observer = new MutationObserver(onMutations);
    observer.observe(root, {
      childList: true,
      characterData: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        "class",
        "hidden",
        "aria-checked",
        "aria-label",
        "aria-labelledby",
        "data-test-read",
        "data-color-scheme",
      ],
    });
    syncTheme();
    // Yahoo may apply its theme through means we cannot observe while hydrating.
    setTimeout(scheduleThemeSync, 800);
  }

  function stopObserver() {
    observer?.disconnect();
    observer = null;
  }

  /* ------------------------------------------------------------------------
     Middle-click opens a message in a new tab, as links normally do
     ------------------------------------------------------------------------ */

  function messageUrl(row) {
    const id = row
      .querySelector('[id^="email-subject-"]:not([id*="snippet"])')
      ?.id.replace("email-subject-", "");
    if (!/^[\w-]+$/.test(id ?? "")) return null;
    // The only addresses Yahoo opens directly to a message; other pages have none.
    const list = location.pathname.startsWith("/n/inbox")
      ? "/n/list/listFilter=ALL_INBOX"
      : /^\/n\/list\/[^/]+/.exec(location.pathname)?.[0];
    return list ? `${location.origin}${list}/messages/${id}` : null;
  }

  function onMiddleClick(event) {
    if (event.button !== 1 || !settings.enabled || !event.isTrusted) return;
    const row = event.target.closest?.(ROW);
    const url = row && !event.target.closest("a, button") && messageUrl(row);
    if (!url) return;
    event.preventDefault(); // On mousedown, this stops autoscroll.
    if (event.type !== "auxclick") return;
    event.stopPropagation();
    const link = document.createElement("a");
    link.href = url;
    link.rel = "noopener";
    // A modified click opens a background tab, like middle-clicking a link.
    link.dispatchEvent(new MouseEvent("click", { ctrlKey: true, metaKey: true, cancelable: true }));
  }

  /* ------------------------------------------------------------------------
     Bootstrap & live storage sync
     ------------------------------------------------------------------------ */

  function apply() {
    applyRootAttributes();
    if (!settings.enabled || !needsRowStates() || !settings.dayDivider) clearRowStates();
    syncLightTheme();
    if (!settings.enabled) return stopObserver();
    startObserver();
    scheduleThemeSync();
    nextSearch = 0;
    markParts();
    trackRows(document.querySelectorAll(ROW));
  }

  async function sync() {
    settings = await YMC.load();
    look = YMC.resolveLook(settings);
    apply();
  }

  sync();
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && Object.keys(changes).some((key) => key in YMC.DEFAULTS)) sync();
  });
  darkScheme.addEventListener("change", scheduleThemeSync);
  document.addEventListener("mousedown", onMiddleClick, true);
  document.addEventListener("auxclick", onMiddleClick, true);
})();
