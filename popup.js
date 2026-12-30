(function () {
  "use strict";

  const DEFAULTS = self.YMC_DEFAULTS;
  const BOOL_KEYS = [
    "enabled",
    "hideRightRail",
    "unreadContrast",
    "classicFlatStyle",
    "hideAvatars",
    "hideClutter",
    "compactChrome",
  ];

  const controlsEl = document.getElementById("controls");
  const marginGroupEl = document.getElementById("marginGroup");
  const marginInput = document.getElementById("rightMarginPx");
  const marginOutput = document.getElementById("rightMarginVal");
  const resetBtn = document.getElementById("resetBtn");

  function render(state) {
    for (const key of BOOL_KEYS) {
      const input = document.getElementById(key);
      if (input) input.checked = Boolean(state[key]);
    }

    const marginPx = Number.isFinite(Number(state.rightMarginPx))
      ? Math.max(0, Math.min(48, Math.round(Number(state.rightMarginPx))))
      : DEFAULTS.rightMarginPx;
    marginInput.value = String(marginPx);
    marginOutput.textContent = `${marginPx}px`;

    controlsEl.classList.toggle("disabled", !state.enabled);
    marginGroupEl.classList.toggle("disabled", !state.hideRightRail);
  }

  function savePartial(patch) {
    chrome.storage.local.set(patch);
  }

  chrome.storage.local.get(DEFAULTS, (stored) => {
    render({ ...DEFAULTS, ...stored });
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    chrome.storage.local.get(DEFAULTS, (stored) => {
      render({ ...DEFAULTS, ...stored });
    });
  });

  for (const key of BOOL_KEYS) {
    const input = document.getElementById(key);
    if (!input) continue;
    input.addEventListener("change", () => {
      savePartial({ [key]: input.checked });
    });
  }

  marginInput.addEventListener("input", () => {
    const val = Number(marginInput.value);
    marginOutput.textContent = `${val}px`;
    savePartial({ rightMarginPx: val });
  });

  resetBtn.addEventListener("click", () => {
    chrome.storage.local.set({ ...DEFAULTS });
  });
})();
