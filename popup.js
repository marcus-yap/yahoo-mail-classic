(function () {
  "use strict";

  const byId = (id) => document.getElementById(id);
  const toggles = Object.keys(YMC.DEFAULTS)
    .filter((key) => typeof YMC.DEFAULTS[key] === "boolean")
    .map(byId);
  const marginInput = byId("rightMarginPx");
  const marginOutput = byId("rightMarginVal");
  const resetBtn = byId("resetBtn");

  async function render() {
    const settings = await YMC.load();
    for (const input of toggles) input.checked = settings[input.id];
    marginInput.value = String(settings.rightMarginPx);
    marginOutput.textContent = `${settings.rightMarginPx}px`;

    // `inert` also removes the controls from the tab order, unlike CSS alone.
    byId("controls").inert = !settings.enabled;
    byId("marginGroup").inert = !settings.hideRightRail;
    byId("status").textContent = settings.enabled ? "Active" : "Paused";
  }

  async function init() {
    marginInput.max = String(YMC.MAX_MARGIN_PX);
    byId("versionText").textContent = `v${chrome.runtime.getManifest().version}`;

    await render();
    // Enable transitions only after the saved state is on screen.
    requestAnimationFrame(() => document.body.classList.add("ready"));

    const commands = await chrome.commands.getAll();
    const shortcut = commands.find(({ name }) => name === "toggle-enabled")?.shortcut;
    if (shortcut) {
      byId("shortcutKeys").textContent = shortcut;
      byId("shortcut").hidden = false;
    }
  }

  for (const input of toggles) {
    input.addEventListener("change", () => YMC.save({ [input.id]: input.checked }));
  }

  marginInput.addEventListener("input", () => {
    marginOutput.textContent = `${marginInput.value}px`;
    YMC.save({ rightMarginPx: Number(marginInput.value) });
  });

  let resetTimer = 0;
  resetBtn.addEventListener("click", async () => {
    await YMC.save({ ...YMC.DEFAULTS });
    resetBtn.textContent = "Reset ✓";
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      resetBtn.textContent = "Reset";
    }, 1200);
  });

  chrome.storage.onChanged.addListener((_changes, areaName) => {
    if (areaName === "local") render();
  });

  init();
})();
