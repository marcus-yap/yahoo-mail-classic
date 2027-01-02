// Chrome and Edge run this as a service worker; Firefox loads config.js itself.
if (typeof importScripts === "function") importScripts("config.js");

// Settings that earlier versions stored under other names.
const LEGACY_KEYS = [
  "classicFlatStyle",
  "compactChrome",
  "classicColors",
  "unreadContrast",
  "hideClutter",
];

/** Mark the icon only while paused, so that it stays quiet when all is well. */
async function syncBadge() {
  const { enabled } = await YMC.load();
  await Promise.all([
    chrome.action.setBadgeText({ text: enabled ? "" : "OFF" }),
    chrome.action.setBadgeBackgroundColor({ color: "#64748b" }),
    chrome.action.setBadgeTextColor({ color: "#ffffff" }),
    chrome.action.setTitle({
      title: `Classic Look for Yahoo Mail${enabled ? "" : " (paused)"}`,
    }),
  ]);
}

async function toggleEnabled() {
  const { enabled } = await YMC.load();
  await YMC.save({ enabled: !enabled });
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.storage.local.remove(LEGACY_KEYS);
  await syncBadge();
});

chrome.runtime.onStartup.addListener(syncBadge);

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && "enabled" in changes) syncBadge();
});

chrome.commands.onCommand.addListener((command) => {
  if (command === "toggle-enabled") toggleEnabled();
});
