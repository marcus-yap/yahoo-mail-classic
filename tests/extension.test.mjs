import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { launch, poll } from "./browser.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const FIXTURE = fs.readFileSync(path.join(ROOT, "tests/fixture.html"), "utf8");
const DEFAULTS = {
  enabled: true,
  hideRightRail: true,
  rightMarginPx: 16,
  unreadContrast: true,
  hideClutter: true,
};

let browser;
let popup;
let worker;
let mail;

const setSettings = (patch) => popup.eval(`chrome.storage.local.set(${JSON.stringify(patch)})`);
const getSettings = () => popup.eval("chrome.storage.local.get()");
const openPopup = () => browser.open(`chrome-extension://${browser.extensionId}/popup.html`);
const css = (id, prop) =>
  mail.eval(`getComputedStyle(document.getElementById("${id}")).getPropertyValue("${prop}")`);
const rootAttr = (name) => mail.eval(`document.documentElement.getAttribute("${name}")`);
const rowState = (id) => mail.eval(`document.getElementById("${id}").getAttribute("data-ymc-state")`);
const expectState = (id, state) =>
  poll(async () => (await rowState(id)) === state, `#${id} to be classified "${state}"`);
// Two frames plus a margin: long enough for any scheduled scan to have run.
const settle = () =>
  mail.eval(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60))))`);

before(async () => {
  browser = await launch(ROOT);
  popup = await openPopup();
  worker = await browser.serviceWorker(browser.extensionId);
});
after(() => browser?.close());

beforeEach(async () => {
  await setSettings(DEFAULTS);
  await mail?.close();
  mail = await browser.open("https://mail.yahoo.com/d/folders/1", FIXTURE);
  await expectState("attr-unread", "unread");
});

describe("right rail", () => {
  it("collapses to the configured margin and follows live changes", async () => {
    assert.equal(await css("rail", "width"), "16px");
    assert.equal(await css("rail-child", "display"), "none");
    await setSettings({ rightMarginPx: 40 });
    await poll(async () => (await css("rail", "width")) === "40px", "40px rail");
  });

  it("is restored when the toggle is off", async () => {
    await setSettings({ hideRightRail: false });
    await poll(async () => (await css("rail", "width")) === "300px", "native rail");
    assert.equal(await css("rail-child", "display"), "block");
  });
});

describe("unread classification", () => {
  it("reads every signal", async () => {
    for (const id of ["attr-unread", "dot-unread", "aria-unread", "weight-unread"]) {
      await expectState(id, "unread");
    }
    for (const id of ["attr-read", "dot-read"]) await expectState(id, "read");
  });

  it("styles unread rows bold and read rows regular", async () => {
    await expectState("weight-unread", "unread");
    for (const n of [1, 3, 5, 6]) assert.equal(await css(`email-subject-${n}`, "font-weight"), "700");
    for (const n of [2, 4]) assert.equal(await css(`email-subject-${n}`, "font-weight"), "400");
    assert.equal(await css("attr-unread", "background-color"), "rgb(243, 239, 254)");
  });

  it("is not fooled by the word 'unread' in a subject line", async () => {
    await expectState("weight-read", "read");
  });

  it("follows attribute and dot changes", async () => {
    await mail.eval(`document.getElementById("attr-unread").setAttribute("data-test-read", "true")`);
    await expectState("attr-unread", "read");
    await mail.eval(`document.querySelector("#dot-unread .dot").className = "dot off"`);
    await expectState("dot-unread", "read");
  });

  it("follows in-place status text updates", async () => {
    await mail.eval(`document.getElementById("status-5").firstChild.nodeValue = "Read"`);
    await expectState("aria-unread", "read");
  });

  it("follows font-weight-only changes despite its own bold override", async () => {
    await expectState("weight-unread", "unread");
    await mail.eval(`document.getElementById("email-subject-6").className = ""`);
    await expectState("weight-unread", "read");
    await mail.eval(`document.getElementById("email-subject-6").className = "bold"`);
    await expectState("weight-unread", "unread");
  });

  it("keeps row states while the list is hidden", async () => {
    await expectState("dot-unread", "unread");
    await mail.eval(`document.getElementById("list").classList.add("hidden")`);
    await settle();
    assert.equal(await rowState("dot-unread"), "unread");
  });

  it("classifies rows added later", async () => {
    await mail.eval(() => {
      const clone = document.getElementById("attr-unread").cloneNode(true);
      clone.id = "late";
      clone.removeAttribute("data-ymc-state");
      document.getElementById("list").append(clone);
    });
    await expectState("late", "unread");
  });

  it("does not rescan rows for unrelated page activity", async () => {
    await settle();
    await mail.eval(() => {
      document.getElementById("attr-read").removeAttribute("data-ymc-state");
      const body = document.querySelector('[data-test-id="message-view-body-content"]');
      body.append("typing…");
      body.className = "x";
    });
    await settle();
    assert.equal(await rowState("attr-read"), null);
  });
});

describe("theme", () => {
  it("follows a theme class on <html>", async () => {
    await settle();
    assert.equal(await rootAttr("data-ymc-theme"), "light");
    // Wait out the one-off post-hydration check so only observation can catch this.
    await new Promise((r) => setTimeout(r, 1000));
    await mail.eval(`document.documentElement.classList.add("dark-theme")`);
    await poll(async () => (await rootAttr("data-ymc-theme")) === "dark", "dark theme");
  });
});

describe("clutter", () => {
  it("hides ads but never content inside an email body", async () => {
    assert.equal(await css("ad", "display"), "none");
    assert.equal(await css("taboola", "display"), "none");
    assert.equal(await css("body-taboola", "display"), "block");
    assert.equal(await css("body-ad", "display"), "block");
  });
});

describe("master switch", () => {
  it("pauses and resumes everything", async () => {
    await setSettings({ enabled: false });
    await poll(async () => (await css("rail", "width")) === "300px", "native rail");
    assert.equal(await css("ad", "display"), "block");
    await poll(async () => (await rowState("attr-unread")) === null, "row states cleared");
    assert.equal(await worker.eval("chrome.action.getBadgeText({})"), "OFF");
    await setSettings({ enabled: true });
    await expectState("attr-unread", "unread");
    assert.equal(await css("rail", "width"), "16px");
  });

  it("falls back to defaults when storage is cleared", async () => {
    await popup.eval("chrome.storage.local.clear()");
    await settle();
    assert.equal(await css("rail", "width"), "16px");
    assert.equal(await rootAttr("data-ymc-enabled"), "true");
    await poll(async () => (await worker.eval("chrome.action.getBadgeText({})")) === "ON", "ON badge");
  });

  it("toggles from the keyboard command", async () => {
    const [command] = await worker.eval(
      "chrome.commands.getAll().then((all) => all.filter((c) => c.name === 'toggle-enabled'))"
    );
    assert.ok(command, "toggle-enabled command is registered");
    await worker.eval("toggleEnabled()");
    assert.equal((await getSettings()).enabled, false);
    await worker.eval("toggleEnabled()");
    assert.equal((await getSettings()).enabled, true);
  });
});

describe("popup", () => {
  it("saves toggles and the margin slider", async () => {
    await popup.eval(`document.getElementById("hideClutter").click()`);
    await poll(async () => (await getSettings()).hideClutter === false, "hideClutter saved");
    await popup.eval(() => {
      const slider = document.getElementById("rightMarginPx");
      slider.value = "30";
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await poll(async () => (await getSettings()).rightMarginPx === 30, "margin saved");
    assert.equal(await popup.eval(`document.getElementById("rightMarginVal").textContent`), "30px");
  });

  it("takes paused controls out of the keyboard tab order", async () => {
    await setSettings({ enabled: false });
    await settle();
    const page = await openPopup();
    await page.eval("new Promise((r) => setTimeout(r, 100))");
    await page.call("Page.bringToFront");
    await page.eval(`document.getElementById("enabled").focus()`);
    await page.key("Tab");
    assert.equal(await page.eval("document.activeElement.id"), "resetBtn");
    await page.close();
  });

  it("shows the saved state and version", async () => {
    await setSettings({ enabled: false, rightMarginPx: 8 });
    await poll(async () => (await popup.eval(`document.getElementById("status").textContent`)) === "Paused", "Paused");
    assert.equal(await popup.eval(`document.getElementById("rightMarginPx").value`), "8");
    const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
    assert.equal(await popup.eval(`document.getElementById("versionText").textContent`), `v${version}`);
  });

  it("resets to defaults", async () => {
    await setSettings({ enabled: false, rightMarginPx: 2, hideClutter: false });
    await popup.eval(`document.getElementById("resetBtn").click()`);
    await poll(async () => (await getSettings()).enabled, "reset saved");
    assert.deepEqual(await getSettings(), DEFAULTS);
  });
});
