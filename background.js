importScripts("config.js");

// Settings removed in v2.1.0; cleaned out of storage on update.
const LEGACY_KEYS = ["classicFlatStyle", "hideAvatars", "compactChrome"];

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
