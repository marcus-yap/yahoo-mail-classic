/*
 * Yahoo Mail Classic Look — Content Script
 *
 * Mirrors settings onto <html> as data-ymc-* attributes, marks the parts of the
 * page listed in parts.js, and tags each message row as unread or read from
 * semantic attributes and computed styles — never obfuscated class names.
 * classic-ui.css does all the styling.
 */
(function () {
  "use strict";

  const PARTS = YMC_PARTS;
  const ROW = `:is(${PARTS.row.selectors.join(", ")})`;
  const PART = "data-ymc-part";
  const STATE = "data-ymc-state";
  const PROBE = "data-ymc-probe";
  const DAY = "data-ymc-day";
  const MAX_ONE_LINE_PX = 60; // Yahoo's one-line rows are 44px, its others 84px.
  const THEME_INTERVAL_MS = 400;

  // Kept in step with the selectors in classic-ui.css by scripts/validate.mjs.
  // The [id^="email-"] guard keeps both from ever matching a row's own text.
  const AVATAR =
    ':is([data-test-id="avatar-search-by-sender"], div:has(> [role="checkbox"]) + div:has(img, svg)):not(:has([id^="email-"]))';
  const HEADER_PIECES = "#ybar-logo, #ybar-inserted-content";

  const root = document.documentElement;
  const darkScheme = window.matchMedia("(prefers-color-scheme: dark)");

  let settings = YMC.DEFAULTS;
  let observer = null;

  function setAttr(el, name, value) {
    if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }

  const kebab = (key) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

  /** Everything classic-ui.css needs to know, as attributes on <html>. */
  function applyRootAttributes() {
    const { enabled } = settings;
    const styled = { ...settings, ...YMC.resolveLook(settings) };
    for (const key of Object.keys(YMC.DEFAULTS)) {
      if (key === "enabled" || key === "look" || key in YMC.RANGES) continue;
      const name = `data-ymc-${kebab(key)}`;
      if (enabled) setAttr(root, name, String(styled[key]));
      else root.removeAttribute(name);
    }
    setAttr(root, "data-ymc-enabled", String(enabled));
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
      document.querySelector('[data-test-id="mail-app-component"]') ||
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

  const wantsLight = () =>
    settings.enabled && settings.lightLooks && YMC.resolveLook(settings).colors !== "yahoo";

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
     Multi-signal unread/read classification (no hashed CSS classes)
     ------------------------------------------------------------------------ */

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
        (el.localName === "svg" ||
          parseOpaqueRgb(getComputedStyle(el).backgroundColor) !== null)
    );
  }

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

  /** State from Yahoo's explicit signals, or null if the row offers none. */
  function readExplicitState(row) {
    const readAttr = row.getAttribute("data-test-read");
    if (readAttr === "false") return "unread";
    if (readAttr === "true") return "read";

    // Screen-reader status that Yahoo renders on unread rows only.
    if (row.querySelector('[id^="unread-message-status"]')) return "unread";

    const indicator = row.querySelector('[data-test-id="unread-indicator"]');
    if (indicator) return hasVisibleUnreadDot(indicator) ? "unread" : "read";

    return readAriaState(row);
  }

  function readWeightState(row) {
    const sample =
      row.querySelector('[id^="email-subject-"]:not([id*="snippet"])') ||
      row.querySelector('[id^="email-sender-"]');
    if (!sample) return null;
    return Number(getComputedStyle(sample).fontWeight) >= 600 ? "unread" : "read";
  }

  function classifyRows(rows) {
    const states = new Map();
    const unsure = [];

    // All reads happen before any write so a scan costs one style pass.
    for (const row of rows) {
      // Hidden rows look "read" because nothing in them is visible; they are
      // rescanned when the attribute change that reveals them is observed.
      if (row.getClientRects().length === 0) continue;
      const state = readExplicitState(row);
      if (state) states.set(row, state);
      else unsure.push(row);
    }

    // Last resort: Yahoo's own font weight. The probe attribute suspends our
    // font-weight override (and nothing else) while it is measured.
    if (unsure.length) {
      for (const row of unsure) row.setAttribute(PROBE, "");
      for (const row of unsure) {
        const state = readWeightState(row);
        if (state) states.set(row, state);
      }
      for (const row of unsure) row.removeAttribute(PROBE);
    }

    for (const [row, state] of states) setAttr(row, STATE, state);
    markDayBreaks(rows);
  }

  /* ------------------------------------------------------------------------
     List shape: one-line rows, and where today's messages end
     ------------------------------------------------------------------------ */

  // Yahoo shows a clock time for today and a date for anything older.
  const isToday = (row) =>
    /\d[:.]\d\d(?![.\d])/.test(row?.querySelector('[id^="email-date-"]')?.textContent ?? "");

  function markDayBreaks(rows) {
    for (const row of rows) {
      const above = row.closest("li")?.previousElementSibling?.querySelector(ROW);
      const isBreak = Boolean(above) && isToday(above) && !isToday(row);
      if (isBreak) setAttr(row, DAY, "earlier");
      else if (row.hasAttribute(DAY)) row.removeAttribute(DAY);
    }
  }

  function markListShape(rows) {
    const row = rows[0];
    if (!row?.offsetHeight) return;
    setAttr(root, "data-ymc-rows", row.offsetHeight <= MAX_ONE_LINE_PX ? "one-line" : "tall");
  }

  /* ------------------------------------------------------------------------
     Page parts: find each one by its main selector, else by a backup
     ------------------------------------------------------------------------ */

  const found = new Map();

  function markParts() {
    for (const [name, { selectors, many }] of Object.entries(PARTS)) {
      if (many || found.get(name)?.isConnected) continue;
      found.delete(name);
      for (const selector of selectors) {
        const el = document.querySelector(selector);
        if (!el) continue;
        found.set(name, el);
        setAttr(el, PART, name);
        break;
      }
    }
  }

  function trackRows(rows) {
    for (const row of rows) setAttr(row, PART, "row");
    scheduleScan(rows);
  }

  const needsRowStates = () =>
    settings.unreadStyle !== "off" ||
    settings.dayDivider ||
    YMC.resolveLook(settings).colors !== "yahoo";

  /* ------------------------------------------------------------------------
     Health check: which parts the features in use can still find
     ------------------------------------------------------------------------ */

  function partStatus(name) {
    const index = PARTS[name].selectors.findIndex((s) => document.querySelector(s));
    return index === -1 ? "missing" : index === 0 ? "ok" : "backup";
  }

  function checkHealth() {
    const look = YMC.resolveLook(settings);
    const checks = [];
    const check = (label, status) => checks.push({ label, status });
    const checkPart = (name) => check(PARTS[name].label, partStatus(name));

    if (settings.hideRightRail) checkPart("right-rail");
    if (look.squarePanels) checkPart("panel");
    if (look.colors !== "yahoo") {
      check(PARTS.header.label, document.querySelector(HEADER_PIECES) ? partStatus("header") : "missing");
    }
    if (wantsLight()) check("Light theme", detectTheme() === "light" ? "ok" : "missing");
    if (look.classicFont || settings.clearSidebar) checkPart("left-rail");
    if (look.colors === "basic") checkPart("toolbar");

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
        const explicit = rows.some((row) => readExplicitState(row));
        check("Unread status", explicit ? "ok" : rows.some(readWeightState) ? "backup" : "missing");
      }
      if (rows.length && look.hideAvatars) {
        check("Sender avatars", rows.some((row) => row.querySelector(AVATAR)) ? "ok" : "missing");
      }
    }
    return {
      onMailPage: Boolean(rows.length || ["reader", "panel", "left-rail"].some((n) => partStatus(n) !== "missing")),
      checks,
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if (message?.type === "ymc-health") respond(checkHealth());
  });

  /* ------------------------------------------------------------------------
     Change tracking: only rows touched by a mutation are re-examined
     ------------------------------------------------------------------------ */

  const dirtyRows = new Set();
  let scanScheduled = false;

  function scheduleScan(rows) {
    for (const row of rows) dirtyRows.add(row);
    if (scanScheduled || dirtyRows.size === 0) return;
    scanScheduled = true;
    requestAnimationFrame(() => {
      scanScheduled = false;
      const rows = [...dirtyRows].filter((row) => row.isConnected);
      dirtyRows.clear();
      if (!observer) return;
      markListShape(rows);
      if (needsRowStates()) classifyRows(rows);
    });
  }

  function onMutations(mutations) {
    const containers = new Set();

    for (const { type, target, addedNodes } of mutations) {
      const el = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
      const row = el?.closest(ROW);
      if (row) {
        trackRows([row]);
      } else if (type === "attributes") {
        containers.add(el);
      } else if (el === document.head) {
        scheduleThemeSync();
      } else {
        for (const node of addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) containers.add(node);
        }
      }
    }

    if (containers.size) {
      markParts();
      syncLightTheme();
    }

    // Changes around rows (list mounted, revealed, or re-themed).
    for (const el of containers) {
      if (el.matches(ROW)) {
        trackRows([el]);
        continue;
      }
      const rows = el.querySelectorAll(ROW);
      if (rows.length || el.contains(document.body)) scheduleThemeSync();
      trackRows(rows);
    }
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
        "style",
        "hidden",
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

  function clearRowStates() {
    for (const row of document.querySelectorAll(`[${STATE}], [${DAY}]`)) {
      row.removeAttribute(STATE);
      row.removeAttribute(DAY);
    }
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
    if (!settings.enabled || !needsRowStates()) clearRowStates();
    syncLightTheme();
    if (!settings.enabled) return stopObserver();
    startObserver();
    scheduleThemeSync();
    markParts();
    trackRows(document.querySelectorAll(ROW));
  }

  async function sync() {
    settings = await YMC.load();
    apply();
  }

  sync();
  chrome.storage.onChanged.addListener((_changes, areaName) => {
    if (areaName === "local") sync();
  });
  darkScheme.addEventListener("change", scheduleThemeSync);
  document.addEventListener("mousedown", onMiddleClick, true);
  document.addEventListener("auxclick", onMiddleClick, true);
})();
