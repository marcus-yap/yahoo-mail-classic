(function () {
  "use strict";

  const byId = (id) => document.getElementById(id);
  const toggles = Object.keys(YMC.DEFAULTS)
    .filter((key) => typeof YMC.DEFAULTS[key] === "boolean" && !YMC.LOOK_KEYS.includes(key))
    .map(byId);
  const lookSwitches = YMC.LOOK_KEYS.map(byId);
  const lookRadios = Array.from(document.querySelectorAll('input[name="look"]'));
  const marginInput = byId("rightMarginPx");
  const marginOutput = byId("rightMarginVal");
  const resetBtn = byId("resetBtn");

  // Bumped by every refresh and every user change, so that a refresh still
  // waiting on storage can't put an older value back on screen.
  let latestRender = 0;
  let latestHealth = 0;

  function save(patch) {
    latestRender++;
    return YMC.save(patch);
  }

  async function render() {
    const current = ++latestRender;
    const settings = await YMC.load();
    if (current !== latestRender) return;
    for (const input of toggles) input.checked = settings[input.id];
    const look = YMC.resolveLook(settings);
    for (const input of lookSwitches) {
      if (input.type === "checkbox") input.checked = look[input.id];
      else input.value = look[input.id];
    }
    byId("lightRow").hidden = look.colors === "yahoo";
    const wantsOneLineRows = settings.look === "classic" || settings.look === "basic";
    byId("rowTip").hidden = !wantsOneLineRows;
    byId("tip").hidden = wantsOneLineRows;
    for (const radio of lookRadios) radio.checked = radio.value === settings.look;
    marginInput.value = String(settings.rightMarginPx);
    marginOutput.textContent = `${settings.rightMarginPx}px`;

    // `inert` also removes the controls from the tab order, unlike CSS alone.
    byId("controls").inert = !settings.enabled;
    byId("marginGroup").inert = !settings.hideRightRail;
    byId("status").textContent = settings.enabled ? "Active" : "Paused";
  }

  /**
   * An unpacked extension keeps running its old page code after its files are
   * updated, while this popup already shows the new ones. Returns whether the
   * files on disk are a different version from the one that is running.
   */
  async function renderOutdated() {
    const onDisk = await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" })
      .then((response) => response.json())
      .catch(() => null);
    const outdated = Boolean(onDisk) && onDisk.version !== chrome.runtime.getManifest().version;
    if (outdated) byId("newVersion").textContent = `v${onDisk.version}`;
    byId("outdated").hidden = !outdated;
    return outdated;
  }

  /** Ask the mail page in front which parts of Yahoo's layout it can find. */
  async function renderHealth() {
    const current = ++latestHealth;
    const box = byId("health");
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const health = tab && (await chrome.tabs.sendMessage(tab.id, { type: "ymc-health" }).catch(() => null));
    const { enabled } = await YMC.load();
    if (current !== latestHealth) return;
    if (!health) {
      // Not Yahoo Mail, or a page opened before the extension was (re)loaded.
      box.classList.remove("problem");
      box.textContent = "Open or refresh Yahoo Mail to see your changes.";
      box.hidden = !enabled;
      return;
    }
    box.hidden = !enabled || !health.onMailPage || health.checks.length === 0;
    if (box.hidden) return;

    const labels = (status) =>
      health.checks.filter((c) => c.status === status).map((c) => c.label.toLowerCase()).join(", ");
    const missing = labels("missing");
    const backup = labels("backup");
    box.classList.toggle("problem", Boolean(missing));
    box.textContent = missing
      ? `Page check: can't find ${missing}. Yahoo may have changed its layout.`
      : backup
        ? `Page check: working, using a backup for ${backup}.`
        : "Page check: everything found.";
  }

  async function init() {
    marginInput.max = String(YMC.MAX_MARGIN_PX);
    byId("versionText").textContent = `v${chrome.runtime.getManifest().version}`;

    await render();
    byId("lookDetails").open = lookRadios.some((r) => r.checked && r.value === "custom");
    if (!(await renderOutdated())) renderHealth();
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
    input.addEventListener("change", () => save({ [input.id]: input.checked }));
  }

  for (const radio of lookRadios) {
    radio.addEventListener("change", () => {
      if (radio.value === "custom") byId("lookDetails").open = true;
      save({ look: radio.value });
    });
  }

  // Changing one element of a preset starts a custom look from that preset.
  for (const input of lookSwitches) {
    input.addEventListener("change", () => {
      const switches = Object.fromEntries(lookSwitches.map((el) => [el.id, el.type === "checkbox" ? el.checked : el.value]));
      save({ look: "custom", ...switches });
    });
  }

  marginInput.addEventListener("input", () => {
    marginOutput.textContent = `${marginInput.value}px`;
    save({ rightMarginPx: Number(marginInput.value) });
  });

  byId("reloadBtn").addEventListener("click", () => chrome.runtime.reload());

  let resetTimer = 0;
  resetBtn.addEventListener("click", async () => {
    await save({ ...YMC.DEFAULTS });
    resetBtn.textContent = "Reset ✓";
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      resetBtn.textContent = "Reset";
    }, 1200);
  });

  chrome.storage.onChanged.addListener((_changes, areaName) => {
    if (areaName !== "local") return;
    render();
    if (byId("outdated").hidden) renderHealth();
  });

  init();
})();
