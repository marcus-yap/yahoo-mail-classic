(function () {
  "use strict";

  const byId = (id) => document.getElementById(id);
  const isLookKey = (key) => YMC.LOOK_KEYS.includes(key);

  /** Every setting's controls, by kind. Choices are radio groups, except colors. */
  const checkboxes = Object.keys(YMC.DEFAULTS).filter((key) => typeof YMC.DEFAULTS[key] === "boolean");
  const sliders = Object.keys(YMC.RANGES);
  const radioGroups = Object.keys(YMC.CHOICES).filter((key) => key !== "colors");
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
  function saveLookOption(key, value) {
    const shown = Object.fromEntries(
      YMC.LOOK_KEYS.map((k) => [k, k === "colors" ? byId(k).value : byId(k).checked])
    );
    return save({ ...shown, [key]: value, look: "custom" });
  }

  async function render() {
    const current = ++latestRender;
    const settings = await YMC.load();
    if (current !== latestRender) return;

    const shown = { ...settings, ...YMC.resolveLook(settings) };
    for (const key of checkboxes) byId(key).checked = shown[key];
    for (const key of radioGroups) {
      for (const radio of radiosOf(key)) radio.checked = radio.value === shown[key];
    }
    for (const key of sliders) {
      byId(key).value = String(shown[key]);
      byId(`${key}Value`).textContent = `${shown[key]}${units[key]}`;
    }
    byId("colors").value = shown.colors;
    byId("lightRow").hidden = shown.colors === "yahoo";

    // `inert` also removes the controls from the tab order, unlike CSS alone.
    byId("controls").inert = !settings.enabled;
    byId("marginGroup").inert = !settings.hideRightRail;
    byId("status").textContent = settings.enabled ? "On" : "Off";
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
    byId("setupText").textContent = layout?.classic
      ? "Classic layout is on."
      : "Get one line per email and the full folder list. Yahoo Mail will reload twice.";
  }

  /** What the page in front says about itself: layout, and parts not found. */
  async function renderStatus() {
    const current = ++latestStatus;
    const box = byId("health");
    const health = await askPage({ type: "ymc-health" });
    const { enabled } = await YMC.load();
    if (current !== latestStatus) return;
    await renderSetup(Boolean(health?.onMailPage));

    if (!health) {
      // Not Yahoo Mail, or a page opened before the extension was (re)loaded.
      box.classList.remove("problem");
      box.textContent = "Open or refresh Yahoo Mail to see your changes.";
      box.hidden = !enabled;
      return;
    }
    const labels = (status) =>
      health.checks.filter((c) => c.status === status).map((c) => c.label.toLowerCase()).join(", ");
    const missing = labels("missing");
    const backup = labels("backup");
    box.hidden = !enabled || !health.onMailPage || health.checks.length === 0;
    box.classList.toggle("problem", Boolean(missing));
    box.textContent = missing
      ? `Page check: can't find ${missing}. Yahoo may have changed its layout.`
      : backup
        ? `Page check: working, using a backup for ${backup}.`
        : "Page check: everything found.";
  }

  async function init() {
    for (const [key, [min, max]] of Object.entries(YMC.RANGES)) {
      byId(key).min = String(min);
      byId(key).max = String(max);
    }
    byId("versionText").textContent = `v${chrome.runtime.getManifest().version}`;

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

  for (const key of checkboxes) {
    byId(key).addEventListener("change", ({ target }) =>
      isLookKey(key) ? saveLookOption(key, target.checked) : save({ [key]: target.checked })
    );
  }
  for (const key of radioGroups) {
    for (const radio of radiosOf(key)) {
      radio.addEventListener("change", () => save({ [key]: radio.value }));
    }
  }
  for (const key of sliders) {
    byId(key).addEventListener("input", ({ target }) => {
      byId(`${key}Value`).textContent = `${target.value}${units[key]}`;
      save({ [key]: Number(target.value) });
    });
  }
  byId("colors").addEventListener("change", ({ target }) => saveLookOption("colors", target.value));

  for (const [id, action] of [["setupBtn", "apply"], ["undoBtn", "undo"]]) {
    byId(id).addEventListener("click", async () => {
      await askPage({ type: "ymc-setup", action });
      window.close(); // Progress is shown on the mail page itself.
    });
  }
  byId("reloadBtn").addEventListener("click", () => chrome.runtime.reload());

  let resetTimer = 0;
  byId("resetBtn").addEventListener("click", async ({ target }) => {
    await save({ ...YMC.DEFAULTS });
    target.textContent = "Reset ✓";
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      target.textContent = "Reset";
    }, 1200);
  });

  chrome.storage.onChanged.addListener((_changes, areaName) => {
    if (areaName !== "local") return;
    render();
    if (byId("outdated").hidden) renderStatus();
  });

  init();
})();
