/*
 * Yahoo Mail Classic Enhancer — Content Script
 *
 * Mirrors settings onto <html> as data-ymc-* attributes (classic-ui.css does
 * the styling) and tags each message row as unread or read using semantic
 * attributes and computed styles — never obfuscated class names.
 */
(function () {
  "use strict";

  const ROW = '[data-test-id^="message-list-item"]';
  const STATE = "data-ymc-state";
  const PROBE = "data-ymc-probe";
  const THEME_INTERVAL_MS = 400;

  const root = document.documentElement;
  const darkScheme = window.matchMedia("(prefers-color-scheme: dark)");

  let settings = YMC.DEFAULTS;
  let observer = null;

  function setAttr(el, name, value) {
    if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }

  function applyRootAttributes() {
    setAttr(root, "data-ymc-enabled", String(settings.enabled));
    setAttr(root, "data-ymc-hide-right-rail", String(settings.hideRightRail));
    setAttr(root, "data-ymc-unread-contrast", String(settings.unreadContrast));
    setAttr(root, "data-ymc-hide-clutter", String(settings.hideClutter));
    root.style.setProperty("--ymc-right-margin", `${settings.rightMarginPx}px`);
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
    if (observer) setAttr(root, "data-ymc-theme", detectTheme());
  }

  /** Detect now, then once more after the page (or a color fade) has settled. */
  function scheduleThemeSync() {
    if (themeTimer) return;
    syncTheme();
    themeTimer = setTimeout(() => {
      themeTimer = 0;
      syncTheme();
    }, THEME_INTERVAL_MS);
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

  function hasVisibleUnreadDot(indicator) {
    if (!isVisible(indicator)) return false;
    const parts = indicator.querySelectorAll("span, button, svg, i, div");
    if (parts.length === 0) return true;
    return Array.from(parts).some(
      (el) =>
        isVisible(el) &&
        (el.childElementCount === 0 ||
          el.localName === "svg" ||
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
      if (!row.isConnected || row.getClientRects().length === 0) continue;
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
  }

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
      if (observer) classifyRows(dirtyRows);
      dirtyRows.clear();
    });
  }

  function onMutations(mutations) {
    const containers = new Set();

    for (const { type, target, addedNodes } of mutations) {
      const el = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
      const row = el?.closest(ROW);
      if (row) {
        scheduleScan([row]);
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

    // Changes around rows (list mounted, revealed, or re-themed).
    for (const el of containers) {
      if (el.matches(ROW)) {
        scheduleScan([el]);
        continue;
      }
      const rows = el.querySelectorAll(ROW);
      if (rows.length || el.contains(document.body)) scheduleThemeSync();
      scheduleScan(rows);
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
        "data-theme",
      ],
    });
    syncTheme();
    scheduleScan(document.querySelectorAll(ROW));
    // Yahoo may apply its theme through means we cannot observe while hydrating.
    setTimeout(scheduleThemeSync, 800);
  }

  function stopObserver() {
    observer?.disconnect();
    observer = null;
    for (const row of document.querySelectorAll(`[${STATE}]`)) row.removeAttribute(STATE);
  }

  /* ------------------------------------------------------------------------
     Bootstrap & live storage sync
     ------------------------------------------------------------------------ */

  async function sync() {
    settings = await YMC.load();
    applyRootAttributes();
    if (settings.enabled && settings.unreadContrast) startObserver();
    else stopObserver();
  }

  sync();
  chrome.storage.onChanged.addListener((_changes, areaName) => {
    if (areaName === "local") sync();
  });
  darkScheme.addEventListener("change", scheduleThemeSync);
})();
