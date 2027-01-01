/* Settings shared by the content script, popup, and service worker. */
(function (scope) {
  "use strict";

  const DEFAULTS = Object.freeze({
    enabled: true,
    hideRightRail: true,
    rightMarginPx: 16,
    unreadContrast: true,
    hideClutter: true,
  });
  const MAX_MARGIN_PX = 48;

  /** Turn whatever is in storage into a complete, valid settings object. */
  function normalize(stored) {
    const settings = {};
    for (const [key, fallback] of Object.entries(DEFAULTS)) {
      const value = stored?.[key];
      settings[key] = typeof value === typeof fallback ? value : fallback;
    }
    const margin = settings.rightMarginPx;
    settings.rightMarginPx = Number.isFinite(margin)
      ? Math.max(0, Math.min(MAX_MARGIN_PX, Math.round(margin)))
      : DEFAULTS.rightMarginPx;
    return settings;
  }

  scope.YMC = Object.freeze({
    DEFAULTS,
    MAX_MARGIN_PX,
    load: async () => normalize(await chrome.storage.local.get(Object.keys(DEFAULTS))),
    save: (patch) => chrome.storage.local.set(patch),
  });
})(globalThis);
