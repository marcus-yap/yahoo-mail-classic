importScripts("config.js");

// v2.0.0 switches that were dropped in v2.1.0 and returned as looks in v2.3.0.
// The v2.3.0 color switch became a choice of colors in v2.4.0.
const LEGACY_KEYS = ["classicFlatStyle", "compactChrome", "classicColors"];

/** Carry replaced settings over to their current equivalents. */
async function migrateLegacySettings() {
  const { classicFlatStyle, classicColors, look, colors } = await chrome.storage.local.get([
    "classicFlatStyle",
    "classicColors",
    "look",
    "colors",
  ]);
  if (classicColors === true && colors === undefined) await YMC.save({ colors: "2017" });
  if (classicFlatStyle === true && look === undefined) {
    await YMC.save({ look: "custom", squarePanels: true, rowDividers: true });
  }
  await chrome.storage.local.remove(LEGACY_KEYS);
}

async function syncBadge() {
  const { enabled } = await YMC.load();
  await Promise.all([
    chrome.action.setBadgeText({ text: enabled ? "ON" : "OFF" }),
    chrome.action.setBadgeBackgroundColor({ color: enabled ? "#15803d" : "#64748b" }),
    chrome.action.setBadgeTextColor({ color: "#ffffff" }),
    chrome.action.setTitle({
      title: `Yahoo Mail Classic Enhancer: ${enabled ? "Active" : "Paused"}`,
    }),
  ]);
}

async function toggleEnabled() {
  const { enabled } = await YMC.load();
  await YMC.save({ enabled: !enabled });
}

chrome.runtime.onInstalled.addListener(async () => {
  await migrateLegacySettings();
  await syncBadge();
});

chrome.runtime.onStartup.addListener(syncBadge);

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && "enabled" in changes) syncBadge();
});

chrome.commands.onCommand.addListener((command) => {
  if (command === "toggle-enabled") toggleEnabled();
});
