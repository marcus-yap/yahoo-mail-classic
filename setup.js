/*
 * One-click classic layout.
 *
 * Yahoo still offers a one-line message list and a full folder sidebar, but
 * hides them in two unrelated places. This switches both on through Yahoo's
 * own controls, remembers what was there before, and can put it back.
 *
 * Changing the layout means visiting Yahoo's settings page, so the job is kept
 * in sessionStorage and resumed by the next page load in the same tab.
 */
(function () {
  "use strict";

  const JOB_KEY = "ymc-setup";
  const INBOX_PATH = "/n/inbox/all";
  const SETTINGS_PATH = "/n/settings/1";
  const LIST_LAYOUT = 0; // Order on Yahoo's settings page: List, Right, Bottom.
  const WAIT_MS = 20_000;
  const SAVE_MS = 1500; // Yahoo saves in the background after a change.

  const SIDEBAR_TOGGLE = '[data-test-id="toggle-divider-button"]';
  const LAYOUT_RADIOS = 'input[name="messageLayout"]';
  const COMPOSER = '[data-test-id="compact-compose-container"] > *';

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function waitFor(find) {
    const deadline = Date.now() + WAIT_MS;
    while (Date.now() < deadline) {
      const found = find();
      if (found) return found;
      await sleep(150);
    }
    return null;
  }

  /* ------------------------------------------------------------------------
     A small notice in the corner, isolated from Yahoo's styles
     ------------------------------------------------------------------------ */

  const NOTICE_CSS = `
    :host { all: initial; position: fixed; z-index: 2147483647; right: 24px; bottom: 24px; }
    section {
      display: flex; align-items: center; gap: 12px; max-width: 420px; padding: 14px 16px;
      border-radius: 10px; background: #1d2228; color: #fff;
      box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35);
      font: 14px/1.45 "Helvetica Neue", Helvetica, Arial, sans-serif;
    }
    p { margin: 0; }
    button {
      flex: none; padding: 7px 12px; border: 0; border-radius: 6px; cursor: pointer;
      background: #0f69ff; color: #fff; font: inherit; font-weight: 700;
    }
    button.quiet { background: transparent; color: #cdd3da; font-weight: 400; }
    button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
  `;
  let notice = null;
  let noticeTimer = 0;

  function hideNotice() {
    clearTimeout(noticeTimer);
    notice?.remove();
    notice = null;
  }

  function showNotice(text, actions = [], hideAfterMs = 0) {
    hideNotice();
    notice = document.createElement("div");
    notice.id = "ymc-notice";
    const shadow = notice.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = NOTICE_CSS;
    const box = document.createElement("section");
    box.setAttribute("role", "status");
    const message = document.createElement("p");
    message.textContent = text;
    box.append(message);
    for (const { label, quiet, run } of actions) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      if (quiet) button.className = "quiet";
      button.addEventListener("click", () => {
        hideNotice();
        run?.();
      });
      box.append(button);
    }
    shadow.append(style, box);
    document.documentElement.append(notice);
    if (hideAfterMs) noticeTimer = setTimeout(hideNotice, hideAfterMs);
  }

  /* ------------------------------------------------------------------------
     The job
     ------------------------------------------------------------------------ */

  /** The page itself can write to sessionStorage, so accept only what we'd store. */
  const readJob = () => {
    try {
      const job = JSON.parse(sessionStorage.getItem(JOB_KEY));
      const valid =
        ["apply", "undo"].includes(job?.action) &&
        ["layout", "sidebar"].includes(job.step) &&
        [0, 1, 2].includes(job.target?.layout) &&
        typeof job.target.sidebar === "boolean";
      return valid ? job : null;
    } catch {
      return null;
    }
  };
  const writeJob = (job) =>
    job ? sessionStorage.setItem(JOB_KEY, JSON.stringify(job)) : sessionStorage.removeItem(JOB_KEY);

  const sidebarExpanded = () => {
    const toggle = document.querySelector(SIDEBAR_TOGGLE);
    if (!toggle) return null;
    return Boolean(document.querySelector('[data-test-id="expanded-left-rail"]'));
  };

  const hasOneLineList = () =>
    !document.querySelector('[data-test-id="resizable-view"], [data-test-id="vertical-resizable-view"]') &&
    Boolean(document.querySelector('[data-test-id="full-pane"]'));

  const isClassicLayout = () => hasOneLineList() && sidebarExpanded() === true;

  function fail() {
    writeJob(null);
    showNotice(
      "Couldn't change Yahoo's layout automatically. In Yahoo's Settings, open Appearance and set Message layout to List.",
      [{ label: "Close", quiet: true }]
    );
  }

  /** Start switching to the classic layout, or back to what was there before. */
  async function start(action) {
    if (document.querySelector(COMPOSER)) {
      showNotice("Please send or close your open draft first, then try again.", [], 8000);
      return "draft-open";
    }
    const { previousLayout } = await chrome.storage.local.get("previousLayout");
    if (action === "undo" && !previousLayout) return "nothing-to-undo";

    const target =
      action === "undo" ? previousLayout : { layout: LIST_LAYOUT, sidebar: true };
    writeJob({ action, step: "layout", target, sidebarBefore: sidebarExpanded() });
    setTimeout(() => location.assign(SETTINGS_PATH), 50); // After the popup has its answer.
    return "started";
  }

  async function changeLayout(job) {
    showNotice(job.action === "undo" ? "Restoring your previous layout…" : "Setting up the classic layout…");
    const radios = await waitFor(() => {
      const found = document.querySelectorAll(LAYOUT_RADIOS);
      return found.length === 3 ? [...found] : null;
    });
    if (!radios) return fail();

    const before = radios.findIndex((radio) => radio.checked);
    const wanted = radios[job.target.layout];
    if (!wanted.checked) {
      wanted.click();
      if (!(await waitFor(() => document.querySelectorAll(LAYOUT_RADIOS)[job.target.layout]?.checked))) {
        return fail();
      }
      await sleep(SAVE_MS);
    }

    if (job.action === "undo") {
      await chrome.storage.local.remove("previousLayout");
    } else {
      // Keep the oldest record, so running setup twice can still be undone.
      const { previousLayout } = await chrome.storage.local.get("previousLayout");
      const changed = before !== LIST_LAYOUT || job.sidebarBefore === false;
      if (!previousLayout && changed) {
        await chrome.storage.local.set({
          previousLayout: { layout: Math.max(0, before), sidebar: job.sidebarBefore !== false },
        });
      }
    }
    writeJob({ ...job, step: "sidebar" });
    location.assign(INBOX_PATH);
  }

  async function changeSidebar(job) {
    const toggle = await waitFor(() => document.querySelector(SIDEBAR_TOGGLE));
    writeJob(null);
    // The list layout is done either way; the sidebar is a bonus if it moved.
    if (toggle && sidebarExpanded() !== job.target.sidebar) toggle.click();
    if (job.action === "undo") {
      showNotice("Your previous layout is back.", [], 6000);
    } else {
      showNotice(
        "Classic layout is on.",
        [{ label: "Undo", quiet: true, run: () => start("undo") }, { label: "Done" }],
        15_000
      );
    }
  }

  /** Once per browser, suggest the setup on an inbox that could use it. */
  async function offerSetup() {
    const { setupOffered, enabled = true } = await chrome.storage.local.get(["setupOffered", "enabled"]);
    if (setupOffered || !enabled || !location.pathname.startsWith("/n/inbox")) return;
    const ready = await waitFor(() => document.querySelector(SIDEBAR_TOGGLE));
    if (!ready) return;
    await sleep(1500); // Let Yahoo finish choosing its own layout.
    if (isClassicLayout()) return;
    await chrome.storage.local.set({ setupOffered: true });
    showNotice("Want the classic one-line inbox and full folder list? You can undo it.", [
      { label: "Not now", quiet: true },
      { label: "Set up", run: () => start("apply") },
    ]);
  }

  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if (message?.type === "ymc-setup") {
      start(message.action).then(respond);
      return true; // Responding later.
    }
    if (message?.type === "ymc-layout") {
      respond({ classic: isClassicLayout(), known: sidebarExpanded() !== null });
    }
  });

  const job = readJob();
  if (job?.step === "layout" && location.pathname.startsWith("/n/settings")) changeLayout(job);
  else if (job?.step === "sidebar") changeSidebar(job);
  else {
    writeJob(null); // Anything left over from a visit that went elsewhere.
    offerSetup();
  }
})();
