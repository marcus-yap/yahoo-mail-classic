const STORAGE_KEY = "hideRightRail";
const SHOW_ATTR = "data-ym-show-right-rail";

function applyState(hideRightRail) {
  const root = document.documentElement;
  if (!root) {
    document.addEventListener("DOMContentLoaded", () => applyState(hideRightRail), {
      once: true,
    });
    return;
  }

  if (hideRightRail) {
    root.removeAttribute(SHOW_ATTR);
  } else {
    root.setAttribute(SHOW_ATTR, "true");
  }
}

chrome.storage.local.get({ [STORAGE_KEY]: true }, (result) => {
  applyState(Boolean(result[STORAGE_KEY]));
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && STORAGE_KEY in changes) {
    applyState(Boolean(changes[STORAGE_KEY].newValue));
  }
});
