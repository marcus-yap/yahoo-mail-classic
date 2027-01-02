import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { launch, poll } from "./browser.mjs";
import { COLORS, DEFAULTS, FIXTURE, LOOKS, LOOK_KEYS, PARTS, ROOT, setup } from "./inbox.mjs";

const PART_IDS = { "right-rail": "rail", "left-rail": "novation-left-rail", header: "norrin-ybar-header",
  page: "mail-app-component-container",  panel: "panel", reader: "mail-reader-container", toolbar: "toolbar", row: "attr-unread" };
// The same page after Yahoo renames every main marker the extension relies on.
const RENAMED = Object.values(PARTS).reduce((html, { selectors: [main] }) => {
  const [, value] = main.match(/"([^"]+)"/);
  return html.replaceAll(`data-test-id="${value}"`, 'data-test-id="renamed"');
}, FIXTURE);

const COMPOSE = {
  "rgb(125, 46, 255)": "yahoo",
  "rgb(15, 105, 255)": "2017",
  "rgb(91, 51, 150)": "basic",
};

/** A fingerprint of everything the look switches may change. */
const readLook = async () => ({
  squarePanels: (await t.css("panel", "border-top-left-radius")) === "0px",
  rowDividers: /rgb\((223, 227, 232|75, 75, 75)\)/.test(await t.css("attr-read", "box-shadow")),
  hideAvatars:
    (await t.cssOf("#attr-read .avatar", "display")) === "none" &&
    (await t.cssOf("#attr-read .check", "display")) === "flex",
  linkSubjects: (await t.css("email-subject-2", "text-decoration-line")) === "underline",
  colors: COMPOSE[await t.css("compose", "background-color")],
  classicFont: (await t.css("email-subject-2", "font-family")).includes("Helvetica"),
});

let t;
before(async () => {
  t = await setup();
});
after(() => t?.close());
beforeEach(() => t.setSettings(DEFAULTS));

describe("looks", () => {
  it("applies each preset completely", async () => {
    await t.openMail();
    for (const [look, switches] of Object.entries(LOOKS)) {
      await t.setSettings({ look });
      await t.settle();
      assert.deepEqual(await readLook(), switches, look);
    }
  });

  it("applies each custom switch on its own", async () => {
    await t.openMail();
    for (const colors of COLORS) {
      await t.setSettings({ ...DEFAULTS, look: "custom", colors });
      await t.settle();
      assert.deepEqual(await readLook(), { ...LOOKS.modern, colors }, colors);
    }
    for (const key of LOOK_KEYS.filter((k) => k !== "colors")) {
      await t.setSettings({ ...DEFAULTS, look: "custom", [key]: true });
      await t.settle();
      assert.deepEqual(await readLook(), { ...LOOKS.modern, [key]: true }, key);
    }
  });

  it("never changes row heights or shifts text", async () => {
    await t.openMail();
    const measure = () =>
      t.mail.eval(() =>
        [...document.querySelectorAll(".row")].map((row) => [
          row.getBoundingClientRect().height,
          row.querySelector(".text").getBoundingClientRect().x,
        ])
      );
    const native = await measure();
    for (const look of Object.keys(LOOKS)) {
      await t.setSettings({ look });
      await t.settle();
      assert.deepEqual(await measure(), native, look);
    }
  });

  it("colors the tab bar but not its menus or action buttons", async () => {
    await t.openMail();
    const menuColor = await t.css("menu-item", "color");
    await t.setSettings({ look: "basic" });
    await t.settle();
    assert.equal(await t.css("toolbar", "background-color"), "rgb(91, 51, 150)");
    assert.equal(await t.css("tab", "color"), "rgb(255, 255, 255)");
    assert.equal(await t.css("filter", "color"), "rgb(255, 255, 255)");
    assert.equal(await t.css("menu-item", "color"), menuColor);
    await t.mail.eval(`document.getElementById("tab").remove()`);
    assert.equal(await t.css("toolbar", "background-color"), "rgb(255, 255, 255)");
  });

  it("paints unread dots without confusing unread detection", async () => {
    await t.setSettings({ look: "classic", unreadContrast: false });
    await t.openMail();
    await t.expectState("dot-unread", "unread");
    assert.match(await t.cssOf("#dot-unread .dot span", "box-shadow"), /rgb\(15, 105, 255\)/);
    await t.mail.eval(`document.querySelector("#dot-unread .dot span").className = "ghost"`);
    await t.expectState("dot-unread", "read");
  });

  it("leaves an email's own font alone", async () => {
    await t.setSettings({ look: "classic" });
    await t.openMail();
    assert.ok(!(await t.css("body-ad", "font-family")).includes("Helvetica"));
  });

  it("switches off with the master toggle", async () => {
    await t.setSettings({ look: "classic", enabled: false });
    await t.openMail();
    assert.deepEqual(await readLook(), LOOKS.modern);
  });

  it("carries over the v2.0.0 flat list, but not over a chosen look", async () => {
    await t.popup.eval(`chrome.storage.local.clear()`);
    await t.setSettings({ classicFlatStyle: true, compactChrome: true });
    await t.worker.eval("migrateLegacySettings()");
    assert.deepEqual(await t.getSettings(), { look: "custom", squarePanels: true, rowDividers: true });
    await t.setSettings({ classicFlatStyle: true, look: "modern" });
    await t.worker.eval("migrateLegacySettings()");
    assert.equal((await t.getSettings()).look, "modern");
  });

  it("keeps the look of anyone who chose it under its old name", async () => {
    await t.openMail();
    await t.setSettings({ ...DEFAULTS, look: "before" });
    await t.settle();
    assert.deepEqual(await readLook(), LOOKS.classic);
    await t.setSettings({ ...DEFAULTS, look: "custom", colors: "classic" });
    await t.settle();
    assert.equal((await readLook()).colors, "2017");
  });

  it("carries over the v2.3.0 color switch", async () => {
    await t.popup.eval(`chrome.storage.local.clear()`);
    await t.setSettings({ look: "custom", classicColors: true });
    await t.worker.eval("migrateLegacySettings()");
    assert.deepEqual(await t.getSettings(), { look: "custom", colors: "2017" });
  });
});

describe("original light colors", () => {
  const DARK = FIXTURE.replace(
    '<body data-color-scheme="light">',
    '<body class="uds-scope dark uds-color-mode-dark" data-color-scheme="dark">'
  );
  const body = () => t.mail.eval(`document.body.className + " " + document.body.dataset.colorScheme`);
  const dark = "dark uds-color-mode-dark dark";
  const expectBody = (words) =>
    poll(async () => (await body()) === words, `body to be "${words}"`);

  it("shows old looks in Yahoo's light theme and puts dark back afterwards", async () => {
    await t.setSettings({ look: "classic" });
    await t.openMail(DARK);
    await expectBody("uds-scope uds-color-mode-light light");
    await poll(async () => (await t.rootAttr("data-ymc-theme")) === "light", "light palette");
    assert.equal(await t.css("mail-app-component-container", "background-color"), "rgb(227, 231, 238)");

    await t.setSettings({ look: "modern" });
    await expectBody(`uds-scope ${dark}`);
    await poll(async () => (await t.rootAttr("data-ymc-theme")) === "dark", "dark palette");
  });

  it("stays dark when the switch is off, in Modern, or when paused", async () => {
    for (const patch of [{ look: "basic", lightLooks: false }, { look: "modern" }, { look: "basic", enabled: false }]) {
      await t.setSettings({ ...DEFAULTS, ...patch });
      await t.openMail(DARK);
      await t.settle();
      assert.equal(await body(), `uds-scope ${dark}`, JSON.stringify(patch));
    }
  });

  it("holds if Yahoo sets dark again, but gives up rather than fight forever", async () => {
    await t.setSettings({ look: "classic" });
    await t.openMail(DARK);
    await expectBody("uds-scope uds-color-mode-light light");
    await t.mail.eval(`document.body.classList.add("dark")`);
    await expectBody("uds-scope uds-color-mode-light light");
    const switches = await t.mail.eval(async () => {
      let count = 0;
      for (let i = 0; i < 40; i++) {
        document.body.classList.add("dark");
        await new Promise((r) => setTimeout(r, 5));
        if (!document.body.classList.contains("dark")) count++;
      }
      return count;
    });
    assert.ok(switches <= 10, `switched ${switches} times`);
  });
});

describe("surviving Yahoo updates", () => {
  it("has independent selectors that all find the same element", async () => {
    await t.openMail();
    for (const [name, { selectors }] of Object.entries(PARTS)) {
      assert.ok(selectors.length >= 2, `${name} has a backup`);
      for (const selector of selectors) {
        const id = await t.mail.eval(`document.querySelector(${JSON.stringify(selector)})?.id`);
        assert.equal(id, PART_IDS[name], `${name}: ${selector}`);
      }
    }
  });

  it("keeps every feature working when all main markers are renamed", async () => {
    await t.setSettings({ look: "classic" });
    await t.openMail(RENAMED);
    await t.expectState("weight-unread", "unread");
    await t.expectState("attr-read", "read");
    assert.equal(await t.css("rail", "width"), "16px");
    assert.deepEqual(await readLook(), LOOKS.classic);
  });

  it("reports what it found, what needed a backup, and what is missing", async () => {
    await t.setSettings({ look: "classic" });
    const statuses = async () => {
      const { checks } = await t.health();
      return Object.fromEntries(checks.map(({ label, status }) => [label, status]));
    };
    await t.openMail();
    assert.deepEqual(new Set(Object.values(await statuses())), new Set(["ok"]));

    await t.openMail(RENAMED);
    const renamed = await statuses();
    assert.equal(renamed["Right rail"], "backup");
    assert.equal(renamed["Message rows"], "backup");

    await t.mail.eval(`document.getElementById("rail").remove()`);
    assert.equal((await statuses())["Right rail"], "missing");
  });

  it("does not complain about an empty folder", async () => {
    await t.openMail();
    await t.mail.eval(`document.querySelector("#list ul").replaceChildren()`);
    const { checks } = await t.health();
    assert.deepEqual(checks, [{ label: "Right rail", status: "ok" }]);
  });
});

describe("popup looks", () => {
  const checked = (page) =>
    page.eval(() => ({
      look: document.querySelector('input[name="look"]:checked').value,
      on: [...document.querySelectorAll("#lookDetails input:checked")].map((el) => el.id),
    }));

  it("turns a preset into a custom look when one element changes", async () => {
    await t.popup.eval(`document.querySelector('input[value="classic"]').click()`);
    await poll(async () => (await t.getSettings()).look === "classic", "look saved");
    await poll(async () => (await checked(t.popup)).on.length === 4, "preset shown");
    await t.popup.eval(`document.getElementById("classicFont").click()`);
    await poll(async () => (await t.getSettings()).look === "custom", "custom saved");
    const expected = LOOK_KEYS.filter((key) => LOOKS.classic[key] === true && key !== "classicFont");
    await poll(async () => (await checked(t.popup)).look === "custom", "custom shown");
    assert.deepEqual((await checked(t.popup)).on, expected);
    assert.equal((await t.getSettings()).colors, "2017");
  });

  it("fits the browser's 600px popup limit with everything showing", async () => {
    await t.setSettings({ look: "basic" });
    await poll(() => t.popup.eval(`!document.getElementById("rowTip").hidden`), "row tip");
    const height = await t.popup.eval(() => {
      document.getElementById("lookDetails").open = true;
      const health = document.getElementById("health");
      health.hidden = false;
      health.textContent = "Page check: can't find right rail, message rows, unread status. Yahoo may have changed its layout.";
      return document.body.getBoundingClientRect().height;
    });
    assert.ok(height <= 600, `popup is ${height}px tall`);
  });

  it("shows the page check for the mail tab in front", async () => {
    await t.openMail(RENAMED);
    const page = await t.openPopup();
    await t.mail.call("Page.bringToFront");
    await page.call("Page.reload");
    const text = () => page.eval(`document.getElementById("health")?.textContent ?? ""`).catch(() => "");
    await poll(async () => /backup for right rail/.test(await text()), "backup notice");
    await t.mail.eval(`document.getElementById("rail").remove()`);
    await page.call("Page.reload");
    await poll(async () => /can't find right rail/.test(await text()), "missing notice");
    await page.close();
  });
});

describe("updating in place", () => {
  it("says when the files are newer than the running version, and reloads", async () => {
    await t.close(); // One browser at a time.
    t = null;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ymc-ext-"));
    let browser;
    try {
      for (const file of fs.readdirSync(ROOT).filter((f) => /\.(js|css|html|json)$/.test(f) || f === "icons")) {
        fs.cpSync(path.join(ROOT, file), path.join(dir, file), { recursive: true });
      }
      browser = await launch(dir);
      // Browsers disable a reloaded unpacked extension unless Developer mode is on,
      // which anyone who used "Load unpacked" has already done.
      const settings = await browser.open("chrome://extensions/");
      await settings.eval("chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true })");
      const open = () => browser.open(`chrome-extension://${browser.extensionId}/popup.html`);
      const hidden = (page) => page.eval(`document.getElementById("outdated").hidden`);

      let popup = await open();
      await poll(() => popup.eval(`!document.getElementById("health").hidden`), "popup ready");
      assert.equal(await hidden(popup), true);

      const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
      fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ ...manifest, version: "99.0.0" }));
      popup = await open();
      await poll(async () => !(await hidden(popup)), "reload notice");
      assert.match(await popup.eval(`document.getElementById("outdated").textContent`), /v99\.0\.0/);

      await popup.eval(`setTimeout(() => document.getElementById("reloadBtn").click(), 50)`);
      // The address is an error page until the browser has loaded the extension again.
      // A page opened too early is closed by the reload itself.
      const running = async () => {
        try {
          popup = await open();
          const version = await popup.eval("globalThis.chrome?.runtime?.getManifest?.().version");
          if (version === "99.0.0") return true;
          await popup.close();
        } catch (error) {
          if (!/closed|No target|Session/.test(error.message)) throw error;
        }
        return false;
      };
      await poll(running, "the new version to run", 8000);
      assert.equal(await hidden(popup), true);
    } finally {
      await browser?.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
