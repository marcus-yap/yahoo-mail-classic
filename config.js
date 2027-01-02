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
    // Show old looks in their original light colors even if Yahoo is set to dark.
    lightLooks: true,
    squarePanels: false,
    rowDividers: false,
    hideAvatars: false,
    classicFont: false,
    linkSubjects: false,
    colors: "yahoo",
  });
  const MAX_MARGIN_PX = 48;

  const LOOK_KEYS = Object.freeze([
    "squarePanels",
    "rowDividers",
    "hideAvatars",
    "classicFont",
    "linkSubjects",
    "colors",
  ]);
  const COLORS = Object.freeze(["yahoo", "2017", "basic"]);
  const defineLook = (colors, switches) => ({
    ...Object.fromEntries(LOOK_KEYS.map((key) => [key, switches.includes(key)])),
    colors,
  });
  const PLAIN = ["squarePanels", "rowDividers", "hideAvatars", "classicFont"];
  const LOOKS = Object.freeze({
    modern: defineLook("yahoo", []),
    classic: defineLook("2017", PLAIN),
    basic: defineLook("basic", PLAIN),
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
    // Until v2.6.0 this look was called "before", and "classic" was the 2001 design.
    if (settings.look === "before") settings.look = "classic";
    if (settings.colors === "classic") settings.colors = "2017";
    if (settings.look !== "custom" && !Object.hasOwn(LOOKS, settings.look)) {
      settings.look = DEFAULTS.look;
    }
    if (!COLORS.includes(settings.colors)) settings.colors = DEFAULTS.colors;
    return settings;
  }

  /** The look options actually in effect: the preset's, or the user's own. */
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
    COLORS,
    resolveLook,
    load: async () => normalize(await chrome.storage.local.get(Object.keys(DEFAULTS))),
    save: (patch) => chrome.storage.local.set(patch),
  });
})(globalThis);
