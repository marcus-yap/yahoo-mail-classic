(function () {
  "use strict";

  const byId = (id) => document.getElementById(id);
  const isLookKey = (key) => YMC.LOOK_KEYS.includes(key);

  /** Every setting's controls, by kind. */
  const switches = Object.keys(YMC.DEFAULTS).filter((key) => typeof YMC.DEFAULTS[key] === "boolean");
  const choices = Object.keys(YMC.CHOICES);
  const sliders = Object.keys(YMC.RANGES);
  const radiosOf = (key) => Array.from(document.querySelectorAll(`input[name="${key}"]`));
  const units = { rightMarginPx: "px", emailTextPct: "%" };

  // Bumped by every refresh and every user change, so that a refresh still
  // waiting on storage can't put an older value back on screen.
  let latestRender = 0;
  let latestStatus = 0;

  function save(patch) {
    latestRender++;
    return YMC.save(patch);
  }

  /** Changing one part of a look starts a custom look from what is showing. */
  function saveOption(key, value) {
    if (!isLookKey(key)) return save({ [key]: value });
    const shown = Object.fromEntries(
      YMC.LOOK_KEYS.map((k) => [
        k,
        k in YMC.CHOICES ? radiosOf(k).find((radio) => radio.checked)?.value : byId(k).checked,
      ])
    );
    return save({ ...shown, [key]: value, look: "custom" });
  }

  async function render() {
    const current = ++latestRender;
    const settings = await YMC.load();
    if (current !== latestRender) return;

    const shown = { ...settings, ...YMC.resolveLook(settings) };
    for (const key of switches) byId(key).checked = shown[key];
    for (const key of choices) {
      for (const radio of radiosOf(key)) radio.checked = radio.value === shown[key];
    }
    for (const key of sliders) {
      byId(key).value = String(shown[key]);
      byId(`${key}Value`).textContent = `${shown[key]}${units[key]}`;
    }
    byId("colorsName").textContent = radiosOf("colors")
      .find((radio) => radio.checked)
      .getAttribute("aria-label");
    byId("lightRow").inert = shown.colors === "yahoo";

    // `inert` also removes the controls from the tab order, unlike CSS alone.
    byId("controls").inert = !settings.enabled;
    byId("marginGroup").inert = !settings.hideRightRail;
    byId("status").textContent =
      `${settings.enabled ? "On" : "Off"} · version ${chrome.runtime.getManifest().version}`;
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

  /** Talk to the mail page in front; null if the tab is something else. */
  async function askPage(message) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) return null;
    // A page that is navigating away may never answer.
    const giveUp = new Promise((resolve) => setTimeout(resolve, 3000, null));
    return Promise.race([chrome.tabs.sendMessage(tab.id, message).catch(() => null), giveUp]);
  }

  async function renderSetup(onMailPage) {
    const [layout, { previousLayout }] = await Promise.all([
      onMailPage ? askPage({ type: "ymc-layout" }) : null,
      chrome.storage.local.get("previousLayout"),
    ]);
    const usable = Boolean(layout?.known);
    byId("setupCard").hidden = !usable || (layout.classic && !previousLayout);
    byId("setupBtn").hidden = !usable || layout.classic;
    byId("undoBtn").hidden = !previousLayout;
    byId("rowSizeNote").hidden = !usable || layout.classic;
    byId("setupText").textContent = layout?.classic
      ? "The classic layout is on. You can go back to your previous one."
      : "Get one line per email and the full folder list. Yahoo Mail reloads twice.";
  }

  /** What the page in front says about itself: layout, and parts not found. */
  async function renderStatus() {
    const current = ++latestStatus;
    const box = byId("health");
    const health = await askPage({ type: "ymc-health" });
    const { enabled } = await YMC.load();
    if (current !== latestStatus) return;
    await renderSetup(Boolean(health?.onMailPage));

    const labels = (status) =>
      (health?.checks ?? []).filter((c) => c.status === status).map((c) => c.label.toLowerCase()).join(", ");
    const missing = labels("missing");
    const backup = labels("backup");
    box.hidden = !enabled || (health && (!health.onMailPage || health.checks.length === 0));
    box.classList.toggle("ok", Boolean(health) && !missing);
    box.classList.toggle("problem", Boolean(missing));
    // No answer means another site, or a page opened before the extension was (re)loaded.
    if (!health) box.textContent = "Open or refresh Yahoo Mail to see your changes.";
    else if (missing) box.textContent = `Can't find ${missing}. Yahoo may have changed its layout.`;
    else if (backup) box.textContent = `Working, using a backup for ${backup}.`;
    else box.textContent = "Working on this page.";
  }

  /* ------------------------------------------------------------------------
     Tabs
     ------------------------------------------------------------------------ */

  const tabs = Array.from(document.querySelectorAll('[role="tab"]'));

  function openTab(tab) {
    for (const other of tabs) {
      const selected = other === tab;
      other.setAttribute("aria-selected", String(selected));
      other.tabIndex = selected ? 0 : -1;
      byId(other.getAttribute("aria-controls")).classList.toggle("off", !selected);
    }
  }

  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener("click", () => openTab(tab));
    tab.addEventListener("keydown", (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      const next = tabs[(index + step + tabs.length) % tabs.length];
      openTab(next);
      next.focus();
    });
  }

  /* ------------------------------------------------------------------------
     Controls
     ------------------------------------------------------------------------ */

  for (const key of switches) {
    byId(key).addEventListener("change", ({ target }) => saveOption(key, target.checked));
  }
  for (const key of choices) {
    for (const radio of radiosOf(key)) {
      radio.addEventListener("change", () => saveOption(key, radio.value));
    }
  }
  for (const key of sliders) {
    byId(key).addEventListener("input", ({ target }) => {
      byId(`${key}Value`).textContent = `${target.value}${units[key]}`;
      save({ [key]: Number(target.value) });
    });
  }

  for (const [id, action] of [["setupBtn", "apply"], ["undoBtn", "undo"]]) {
    byId(id).addEventListener("click", async () => {
      await askPage({ type: "ymc-setup", action });
      window.close(); // Progress is shown on the mail page itself.
    });
  }
  byId("reloadBtn").addEventListener("click", () => chrome.runtime.reload());

  // Reset can be taken back until the popup closes or something else changes.
  let beforeReset = null;
  const resetBtn = byId("resetBtn");
  resetBtn.addEventListener("click", async () => {
    if (beforeReset) {
      const settings = beforeReset;
      beforeReset = null;
      resetBtn.textContent = "Reset";
      await save(settings);
      return;
    }
    beforeReset = await YMC.load();
    await save({ ...YMC.DEFAULTS });
    resetBtn.textContent = "Undo reset";
  });
  byId("controls").addEventListener("input", () => {
    beforeReset = null;
    resetBtn.textContent = "Reset";
  });

  chrome.storage.onChanged.addListener((_changes, areaName) => {
    if (areaName !== "local") return;
    render();
    if (byId("outdated").hidden) renderStatus();
  });

  async function init() {
    for (const [key, [min, max]] of Object.entries(YMC.RANGES)) {
      byId(key).min = String(min);
      byId(key).max = String(max);
    }
    await render();
    if (!(await renderOutdated())) renderStatus();
    // Enable transitions only after the saved state is on screen.
    requestAnimationFrame(() => document.body.classList.add("ready"));

    const commands = await chrome.commands.getAll();
    const shortcut = commands.find(({ name }) => name === "toggle-enabled")?.shortcut;
    if (shortcut) {
      byId("shortcutKeys").textContent = shortcut;
      byId("shortcut").hidden = false;
    }
  }
  init();
})();
