const STORAGE_KEY = "hideRightRail";

async function getHideState() {
  const result = await chrome.storage.local.get({ [STORAGE_KEY]: true });
  return Boolean(result[STORAGE_KEY]);
}

async function updateBadge(isHidden) {
  await chrome.action.setBadgeText({ text: isHidden ? "ON" : "OFF" });
  await chrome.action.setBadgeBackgroundColor({
    color: isHidden ? "#16a34a" : "#64748b",
  });
  if (chrome.action.setBadgeTextColor) {
    await chrome.action.setBadgeTextColor({ color: "#ffffff" });
  }
  await chrome.action.setTitle({
    title: isHidden
      ? "Yahoo Mail Right Rail: Hidden (click to show)"
      : "Yahoo Mail Right Rail: Visible (click to hide)",
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  const isHidden = await getHideState();
  await chrome.storage.local.set({ [STORAGE_KEY]: isHidden });
  await updateBadge(isHidden);
});

chrome.runtime.onStartup.addListener(async () => {
  const isHidden = await getHideState();
  await updateBadge(isHidden);
});

chrome.action.onClicked.addListener(async () => {
  const current = await getHideState();
  const next = !current;
  await chrome.storage.local.set({ [STORAGE_KEY]: next });
  await updateBadge(next);
});
