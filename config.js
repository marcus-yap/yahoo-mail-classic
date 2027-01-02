/* Settings shared by the content scripts, popup, and background script. */
(function (scope) {
  "use strict";

  const DEFAULTS = Object.freeze({
    enabled: true,

    // Layout
    rowSize: "compact",
    hideRightRail: true,
    rightMarginPx: 16,

    // List and reading
    unreadStyle: "bold",
    clearSidebar: true,
    dayDivider: true,
    showAddresses: false,
    emailTextPct: 100,

    // Clean-up
    hideClutter: true,
    hideExtras: true,

    // A named preset from LOOKS, or "custom" to use the options below it.
    look: "classic",
    // Show old looks in their original light colors even if Yahoo is set to dark.
    lightLooks: true,
    squarePanels: true,
    rowDividers: true,
    hideAvatars: true,
    classicFont: true,
    linkSubjects: false,
    colors: "2017",
  });

  const LOOK_KEYS = Object.freeze([
    "squarePanels",
    "rowDividers",
    "hideAvatars",
    "classicFont",
    "linkSubjects",
    "colors",
  ]);
  const defineLook = (colors, switches) => ({
    ...Object.fromEntries(LOOK_KEYS.map((key) => [key, switches.includes(key)])),
    colors,
  });
  const PLAIN = ["squarePanels", "rowDividers", "hideAvatars", "classicFont"];
  const LOOKS = Object.freeze({
    classic: defineLook("2017", PLAIN),
    basic: defineLook("basic", PLAIN),
    modern: defineLook("yahoo", []),
  });

  /** Every allowed value of the settings that are a choice. */
  const CHOICES = Object.freeze({
    rowSize: ["compact", "cozy", "yahoo"],
    unreadStyle: ["bold", "highlight", "off"],
    look: [...Object.keys(LOOKS), "custom"],
    colors: ["yahoo", "2017", "basic", "ocean", "forest", "rose", "contrast"],
  });

  /** Inclusive limits of the settings that are a number. */
  const RANGES = Object.freeze({
    rightMarginPx: [0, 48],
    emailTextPct: [80, 150],
  });

  /** Turn whatever is in storage into a complete, valid settings object. */
  function normalize(stored) {
    const settings = {};
    for (const [key, fallback] of Object.entries(DEFAULTS)) {
      let value = stored?.[key];
      // Until v2.6.0 the classic look was called "before".
      if (key === "look" && value === "before") value = "classic";

      if (key in CHOICES) {
        settings[key] = CHOICES[key].includes(value) ? value : fallback;
      } else if (key in RANGES) {
        const [min, max] = RANGES[key];
        settings[key] =
          typeof value === "number" && Number.isFinite(value)
            ? Math.max(min, Math.min(max, Math.round(value)))
            : fallback;
      } else {
        settings[key] = typeof value === "boolean" ? value : fallback;
      }
    }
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
    CHOICES,
    RANGES,
    LOOK_KEYS,
    LOOKS,
    normalize,
    resolveLook,
    load: async () => normalize(await chrome.storage.local.get(Object.keys(DEFAULTS))),
    save: (patch) => chrome.storage.local.set(patch),
  });
})(globalThis);
