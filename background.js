importScripts("config.js");

const DEFAULTS = self.YMC_DEFAULTS;

async function getEnabledState() {
  const result = await chrome.storage.local.get({ enabled: DEFAULTS.enabled });
  return Boolean(result.enabled);
}

async function updateBadge(isEnabled) {
  await chrome.action.setBadgeText({ text: isEnabled ? "ON" : "OFF" });
  await chrome.action.setBadgeBackgroundColor({
    color: isEnabled ? "#16a34a" : "#64748b",
  });
  if (chrome.action.setBadgeTextColor) {
    await chrome.action.setBadgeTextColor({ color: "#ffffff" });
  }
  await chrome.action.setTitle({
    title: isEnabled
      ? "Yahoo Mail Classic Enhancer: Active"
      : "Yahoo Mail Classic Enhancer: Paused",
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(null);
  const merged = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS)) {
    if (key in existing) merged[key] = existing[key];
  }
  await chrome.storage.local.set(merged);
  await chrome.storage.local.remove(["classicFlatStyle", "hideAvatars", "compactChrome"]);
  await updateBadge(Boolean(merged.enabled));
});

chrome.runtime.onStartup.addListener(async () => {
  const isEnabled = await getEnabledState();
  await updateBadge(isEnabled);
});

chrome.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName === "local" && "enabled" in changes) {
    await updateBadge(Boolean(changes.enabled.newValue));
  }
});
