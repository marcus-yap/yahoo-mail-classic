/* Shared defaults for Yahoo Mail Classic Enhancer */
(function (globalScope) {
  globalScope.YMC_DEFAULTS = Object.freeze({
    enabled: true,
    hideRightRail: true,
    rightMarginPx: 16,
    unreadContrast: true,
    classicFlatStyle: true,
    hideAvatars: true,
    hideClutter: true,
    compactChrome: true,
  });
})(typeof self !== "undefined" ? self : window);
