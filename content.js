/*
 * Yahoo Mail Classic Enhancer — Content Script
 *
 * Syncs toggle attributes onto <html> at document_start and classifies visible
 * message rows (unread vs. read) plus active light/dark theme using semantic
 * ARIA/data attributes and computed styles — never obfuscated class names.
 */
(function () {
  "use strict";

  const DEFAULTS = self.YMC_DEFAULTS;
  const ROW_SELECTOR = '[data-test-id^="message-list-item"]';

  let settings = { ...DEFAULTS };
  let observer = null;
  let rafScheduled = false;
  let lastThemeCheck = 0;

  function clampMargin(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return DEFAULTS.rightMarginPx;
    return Math.max(0, Math.min(48, Math.round(num)));
  }

  function setBoolAttr(root, attrName, value) {
    const str = value ? "true" : "false";
    if (root.getAttribute(attrName) !== str) {
      root.setAttribute(attrName, str);
    }
  }

  function applyRootAttributes() {
    const root = document.documentElement;
    if (!root) {
      document.addEventListener("DOMContentLoaded", applyRootAttributes, {
        once: true,
      });
      return;
    }

    setBoolAttr(root, "data-ymc-enabled", Boolean(settings.enabled));
    setBoolAttr(root, "data-ymc-hide-right-rail", Boolean(settings.hideRightRail));
    setBoolAttr(root, "data-ymc-unread-contrast", Boolean(settings.unreadContrast));
    setBoolAttr(root, "data-ymc-classic-flat-style", Boolean(settings.classicFlatStyle));
    setBoolAttr(root, "data-ymc-hide-avatars", Boolean(settings.hideAvatars));
    setBoolAttr(root, "data-ymc-hide-clutter", Boolean(settings.hideClutter));
    setBoolAttr(root, "data-ymc-compact-chrome", Boolean(settings.compactChrome));

    const marginValue = `${clampMargin(settings.rightMarginPx)}px`;
    if (root.style.getPropertyValue("--ymc-right-margin") !== marginValue) {
      root.style.setProperty("--ymc-right-margin", marginValue);
    }
  }

  /* ------------------------------------------------------------------------
     Theme detection (Light / Dark) from actual rendered surface luminance
     ------------------------------------------------------------------------ */

  function parseOpaqueRgb(colorStr) {
    if (!colorStr) return null;
    const match = colorStr.match(
      /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i
    );
    if (!match) return null;
    const alpha = match[4] === undefined ? 1 : parseFloat(match[4]);
    if (alpha < 0.2) return null;
    return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]) };
  }

  function findOpaqueBg(startEl) {
    let el = startEl;
    while (el && el !== document.documentElement) {
      const rgb = parseOpaqueRgb(getComputedStyle(el).backgroundColor);
      if (rgb) return rgb;
      el = el.parentElement;
    }
    return document.documentElement
      ? parseOpaqueRgb(getComputedStyle(document.documentElement).backgroundColor)
      : null;
  }

  function detectTheme() {
    const anchor =
      document.querySelector('[data-test-id="virtual-list-container"]') ||
      document.querySelector('[role="main"]') ||
      document.querySelector('[data-test-id="mail-app-component"]') ||
      document.body;

    if (anchor) {
      const rgb = findOpaqueBg(anchor);
      if (rgb) {
        const luma = 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b;
        return luma < 120 ? "dark" : "light";
      }
    }

    if (
      window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
    ) {
      return "dark";
    }
    return "light";
  }

  function syncTheme(force) {
    const root = document.documentElement;
    if (!root || !document.body) return;
    const now = performance.now();
    if (!force && now - lastThemeCheck < 400) return;
    lastThemeCheck = now;

    const theme = detectTheme();
    if (root.getAttribute("data-ymc-theme") !== theme) {
      root.setAttribute("data-ymc-theme", theme);
    }
  }

  /* ------------------------------------------------------------------------
     Multi-signal unread/read classification (no hashed CSS classes)
     ------------------------------------------------------------------------ */

  function isElementVisible(el) {
    if (!el) return false;
    const cs = getComputedStyle(el);
    if (
      cs.display === "none" ||
      cs.visibility === "hidden" ||
      cs.visibility === "collapse" ||
      parseFloat(cs.opacity) === 0
    ) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function hasVisibleUnreadDot(indicator) {
    if (!isElementVisible(indicator)) return false;

    const children = indicator.querySelectorAll("span, button, svg, i, div");
    if (children.length === 0) return true;

    for (const el of children) {
      if (!isElementVisible(el)) continue;
      const cs = getComputedStyle(el);
      const hasBg = parseOpaqueRgb(cs.backgroundColor) !== null;
      const isSvg = el.tagName.toLowerCase() === "svg";
      if (hasBg || isSvg || el.children.length === 0) {
        return true;
      }
    }
    return false;
  }

  function detectUnreadByAria(row) {
    const labelledBy = row.getAttribute("aria-labelledby");
    if (labelledBy) {
      for (const id of labelledBy.split(/\s+/)) {
        if (!id || !/unread|status/i.test(id)) continue;
        const ref = document.getElementById(id);
        if (ref) {
          const text = (ref.textContent || "").trim();
          if (/\bunread\b/i.test(text)) return "unread";
          if (/\bread\b/i.test(text)) return "read";
        }
      }
    }

    const ariaLabel = row.getAttribute("aria-label");
    if (ariaLabel) {
      if (/\bunread\b/i.test(ariaLabel)) return "unread";
    }
    return null;
  }

  function detectRowState(row) {
    // Signal 1: Explicit Yahoo data-test-read attribute (if present)
    const readAttr = row.getAttribute("data-test-read");
    if (readAttr === "false") return "unread";
    if (readAttr === "true") return "read";

    // Signal 2: Computed visibility of the semantic unread dot container
    const indicator = row.querySelector('[data-test-id="unread-indicator"]');
    if (indicator) {
      return hasVisibleUnreadDot(indicator) ? "unread" : "read";
    }

    // Signal 3: WAI-ARIA unread status text
    const ariaState = detectUnreadByAria(row);
    if (ariaState) return ariaState;

    // Signal 4 (last-resort fallback): Native computed font-weight of sender/subject.
    // Only inspect if our attribute is absent so we never read our own override.
    if (!row.hasAttribute("data-ymc-state")) {
      const sample =
        row.querySelector('[id^="email-subject-"]:not([id*="snippet"])') ||
        row.querySelector('[id^="email-sender-"]');
      if (sample) {
        const fw = getComputedStyle(sample).fontWeight;
        const weight = parseInt(fw, 10);
        return fw === "bold" || (!Number.isNaN(weight) && weight >= 600)
          ? "unread"
          : "read";
      }
    }

    return row.getAttribute("data-ymc-state") || null;
  }

  function scanVisibleRows() {
    if (!settings.enabled || !settings.unreadContrast) return;
    if (!document.body) return;

    syncTheme(false);

    const rows = document.querySelectorAll(ROW_SELECTOR);
    for (const row of rows) {
      const nextState = detectRowState(row);
      if (nextState && row.getAttribute("data-ymc-state") !== nextState) {
        row.setAttribute("data-ymc-state", nextState);
      }
    }
  }

  function clearRowStates() {
    const tagged = document.querySelectorAll("[data-ymc-state]");
    for (const el of tagged) {
      el.removeAttribute("data-ymc-state");
    }
  }

  function scheduleScan() {
    if (rafScheduled) return;
    rafScheduled = true;
    requestAnimationFrame(() => {
      rafScheduled = false;
      scanVisibleRows();
    });
  }

  function startObserver() {
    if (observer || !document.body) return;

    observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === "attributes" && m.attributeName?.startsWith("data-ymc-")) {
          continue;
        }
        scheduleScan();
        return;
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        "class",
        "style",
        "aria-labelledby",
        "aria-label",
        "data-test-read",
        "aria-checked",
      ],
    });
  }

  function stopObserver() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  function syncRuntimeBehavior() {
    applyRootAttributes();

    const runWhenBodyReady = (fn) => {
      if (document.body) {
        fn();
      } else {
        document.addEventListener("DOMContentLoaded", fn, { once: true });
      }
    };

    if (settings.enabled) {
      runWhenBodyReady(() => {
        syncTheme(true);
        // Re-check once after initial SPA hydration in case Yahoo applies its dark theme asynchronously
        setTimeout(() => syncTheme(true), 800);
      });
    }

    const needRowScanner = Boolean(settings.enabled && settings.unreadContrast);
    if (needRowScanner) {
      runWhenBodyReady(() => {
        startObserver();
        scheduleScan();
      });
    } else {
      stopObserver();
      clearRowStates();
    }
  }

  /* ------------------------------------------------------------------------
     Bootstrap & live storage sync
     ------------------------------------------------------------------------ */

  applyRootAttributes();

  chrome.storage.local.get(DEFAULTS, (stored) => {
    settings = { ...DEFAULTS, ...stored };
    syncRuntimeBehavior();
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    let changed = false;
    for (const key of Object.keys(DEFAULTS)) {
      if (key in changes) {
        settings[key] = changes[key].newValue;
        changed = true;
      }
    }
    if (changed) {
      syncRuntimeBehavior();
    }
  });

  // Re-evaluate theme if OS color-scheme preference toggles
  if (window.matchMedia) {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    if (mq.addEventListener) {
      mq.addEventListener("change", () => syncTheme(true));
    }
  }
})();
