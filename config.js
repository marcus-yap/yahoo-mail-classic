/* Settings shared by the content script, popup, and service worker. */
(function (scope) {
  "use strict";

  const DEFAULTS = Object.freeze({
    enabled: true,
    hideRightRail: true,
    rightMarginPx: 16,
    unreadContrast: true,
    hideClutter: true,

    // A named preset from LOOKS, or "custom" to use the switches below.
    look: "modern",
    squarePanels: false,
    rowDividers: false,
    hideAvatars: false,
    classicColors: false,
    classicFont: false,
  });
  const MAX_MARGIN_PX = 48;

  const LOOK_KEYS = Object.freeze([
    "squarePanels",
    "rowDividers",
    "hideAvatars",
    "classicColors",
    "classicFont",
  ]);
  const everySwitch = (value) => Object.fromEntries(LOOK_KEYS.map((key) => [key, value]));
  const LOOKS = Object.freeze({
    modern: everySwitch(false),
    before: everySwitch(true),
  });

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
    if (settings.look !== "custom" && !Object.hasOwn(LOOKS, settings.look)) {
      settings.look = DEFAULTS.look;
    }
    return settings;
  }

  /** The look switches actually in effect: the preset's, or the user's own. */
  function resolveLook(settings) {
    return (
      LOOKS[settings.look] ??
      Object.fromEntries(LOOK_KEYS.map((key) => [key, settings[key]]))
    );
  }

  scope.YMC = Object.freeze({
    DEFAULTS,
    MAX_MARGIN_PX,
    LOOK_KEYS,
    LOOKS,
    resolveLook,
    load: async () => normalize(await chrome.storage.local.get(Object.keys(DEFAULTS))),
    save: (patch) => chrome.storage.local.set(patch),
  });
})(globalThis);
