import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { poll } from "./browser.mjs";
import { DEFAULTS, ROOT, setup } from "./inbox.mjs";

let t;
before(async () => {
  t = await setup();
});
after(() => t?.close());
beforeEach(async () => {
  await t.setSettings(DEFAULTS);
  await t.openMail();
  await t.expectState("attr-unread", "unread");
});

describe("right rail", () => {
  it("collapses to the configured margin and follows live changes", async () => {
    assert.equal(await t.css("rail", "width"), "16px");
    assert.equal(await t.css("rail-child", "display"), "none");
    await t.setSettings({ rightMarginPx: 40 });
    await poll(async () => (await t.css("rail", "width")) === "40px", "40px rail");
  });

  it("is restored when the toggle is off", async () => {
    await t.setSettings({ hideRightRail: false });
    await poll(async () => (await t.css("rail", "width")) === "336px", "native rail");
    assert.equal(await t.css("rail-child", "display"), "block");
  });
});

describe("unread classification", () => {
  it("reads every signal", async () => {
    for (const id of ["attr-unread", "dot-unread", "aria-unread", "weight-unread"]) {
      await t.expectState(id, "unread");
    }
    for (const id of ["attr-read", "dot-read"]) await t.expectState(id, "read");
  });

  it("styles unread rows bold and read rows regular", async () => {
    await t.expectState("weight-unread", "unread");
    for (const n of [1, 3, 5, 6]) assert.equal(await t.css(`email-subject-${n}`, "font-weight"), "700");
    for (const n of [2, 4]) assert.equal(await t.css(`email-subject-${n}`, "font-weight"), "400");
    assert.equal(await t.css("attr-unread", "background-color"), "rgb(255, 255, 255)");
  });

  it("is not fooled by the word 'unread' in a subject line", async () => {
    await t.expectState("weight-read", "read");
  });

  it("keeps a read row read while hovering reveals Yahoo's mark-as-unread button", async () => {
    await t.expectState("dot-read", "read");
    await t.mail.eval(
      `document.querySelector("#dot-read .dot").innerHTML = '<button type="button"><span class="ghost"></span></button>'`
    );
    await t.settle();
    assert.equal(await t.rowState("dot-read"), "read");
  });

  it("trusts Yahoo's unread status over everything else once it appears", async () => {
    await t.mail.eval(() => {
      const status = document.createElement("span");
      status.id = "unread-message-status-00_1";
      document.getElementById("dot-read").append(status);
    });
    await t.expectState("dot-read", "unread");
    await t.mail.eval(`document.getElementById("unread-message-status-00_1").remove()`);
    await t.expectState("dot-read", "read");
  });

  it("highlights checked rows, and stops when they are unchecked", async () => {
    const check = (value) =>
      t.mail.eval(`document.querySelector('#attr-read [role="checkbox"]').setAttribute("aria-checked", "${value}")`);
    await check(true);
    await poll(async () => (await t.css("attr-read", "background-color")) === "rgb(207, 227, 255)", "highlight");
    await check(false);
    await poll(async () => (await t.css("attr-read", "background-color")) === "rgb(243, 244, 246)", "no highlight");
  });

  it("follows attribute and dot changes", async () => {
    await t.mail.eval(`document.getElementById("attr-unread").setAttribute("data-test-read", "true")`);
    await t.expectState("attr-unread", "read");
    await t.mail.eval(`document.querySelector("#dot-unread .dot").innerHTML = '<span class="off"></span>'`);
    await t.expectState("dot-unread", "read");
  });

  it("follows in-place status text updates", async () => {
    await t.mail.eval(`document.getElementById("status-5").firstChild.nodeValue = "Read"`);
    await t.expectState("aria-unread", "read");
  });

  it("follows font-weight-only changes despite its own bold override", async () => {
    await t.expectState("weight-unread", "unread");
    await t.mail.eval(`document.getElementById("email-subject-6").className = ""`);
    await t.expectState("weight-unread", "read");
    await t.mail.eval(`document.getElementById("email-subject-6").className = "strong"`);
    await t.expectState("weight-unread", "unread");
  });

  it("keeps row states while the list is hidden", async () => {
    await t.expectState("dot-unread", "unread");
    await t.mail.eval(`document.getElementById("list").classList.add("hidden")`);
    await t.settle();
    assert.equal(await t.rowState("dot-unread"), "unread");
  });

  it("classifies rows added later", async () => {
    await t.mail.eval(() => {
      const clone = document.getElementById("attr-unread").cloneNode(true);
      clone.id = "late";
      clone.removeAttribute("data-ymc-state");
      document.getElementById("list").append(clone);
    });
    await t.expectState("late", "unread");
  });

  it("does not rescan rows for unrelated page activity", async () => {
    await t.settle();
    await t.mail.eval(() => {
      document.getElementById("attr-read").removeAttribute("data-ymc-state");
      const body = document.querySelector('[data-test-id="message-view-body-content"]');
      body.append("typing…");
      body.className = "x";
    });
    await t.settle();
    assert.equal(await t.rowState("attr-read"), null);
  });
});

describe("theme", () => {
  it("follows a theme class on <html>", async () => {
    await t.settle();
    assert.equal(await t.rootAttr("data-ymc-theme"), "light");
    // Wait out the one-off post-hydration check so only observation can catch this.
    await new Promise((r) => setTimeout(r, 1000));
    await t.mail.eval(`document.documentElement.classList.add("dark-theme")`);
    await poll(async () => (await t.rootAttr("data-ymc-theme")) === "dark", "dark theme");
  });
});

describe("master switch", () => {
  it("pauses and resumes everything", async () => {
    await t.setSettings({ enabled: false });
    await poll(async () => (await t.css("rail", "width")) === "336px", "native rail");
    assert.equal(await t.css("ad", "display"), "block");
    await poll(async () => (await t.rowState("attr-unread")) === null, "row states cleared");
    await poll(async () => (await t.worker.eval("chrome.action.getBadgeText({})")) === "OFF", "paused badge");
    assert.equal(await t.rootAttr("data-ymc-colors"), null);
    await t.setSettings({ enabled: true });
    await t.expectState("attr-unread", "unread");
    assert.equal(await t.css("rail", "width"), "16px");
  });

  it("falls back to defaults when storage is cleared", async () => {
    await t.popup.eval("chrome.storage.local.clear()");
    await t.settle();
    assert.equal(await t.css("rail", "width"), "16px");
    assert.equal(await t.rootAttr("data-ymc-enabled"), "true");
    await poll(async () => (await t.worker.eval("chrome.action.getBadgeText({})")) === "", "no badge");
  });

  it("toggles from the keyboard command", async () => {
    const [command] = await t.worker.eval(
      "chrome.commands.getAll().then((all) => all.filter((c) => c.name === 'toggle-enabled'))"
    );
    assert.ok(command, "toggle-enabled command is registered");
    await t.worker.eval("toggleEnabled()");
    assert.equal((await t.getSettings()).enabled, false);
    await t.worker.eval("toggleEnabled()");
    assert.equal((await t.getSettings()).enabled, true);
  });
});

describe("popup", () => {
  it("saves toggles and the margin slider", async () => {
    await t.popup.eval(`document.getElementById("hideExtras").click()`);
    await poll(async () => (await t.getSettings()).hideExtras === false, "hideExtras saved");
    await t.popup.eval(() => {
      const slider = document.getElementById("rightMarginPx");
      slider.value = "30";
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await poll(async () => (await t.getSettings()).rightMarginPx === 30, "margin saved");
    assert.equal(await t.popup.eval(`document.getElementById("rightMarginPxValue").textContent`), "30px");
  });

  it("never puts an older value back while the slider is moving", async () => {
    const shown = await t.popup.eval(async () => {
      const slider = document.getElementById("rightMarginPx");
      const output = document.getElementById("rightMarginPxValue");
      const area = chrome.storage.local;
      const realGet = area.get.bind(area);

      // Hold the refresh's storage read, so the slider moves while it is pending.
      let started, release;
      const reading = new Promise((r) => (started = r));
      const held = new Promise((r) => (release = r));
      area.get = async (keys) => {
        const values = await realGet(keys);
        started();
        await held;
        return values;
      };
      const texts = [];
      const watcher = new MutationObserver(() => texts.push(output.textContent));
      try {
        await area.set({ hideExtras: false });
        await reading;
        watcher.observe(output, { childList: true, characterData: true, subtree: true });
        slider.value = "30";
        slider.dispatchEvent(new Event("input", { bubbles: true }));
        release();
        await realGet(null); // Lets the held refresh finish first.
        await realGet(null);
      } finally {
        watcher.disconnect();
        area.get = realGet;
      }
      return { texts, value: slider.value };
    });
    assert.ok(shown.texts.length > 0);
    assert.deepEqual(new Set(shown.texts), new Set(["30px"]));
    assert.equal(shown.value, "30");
  });

  it("takes paused controls out of the keyboard tab order", async () => {
    await t.setSettings({ enabled: false });
    await t.settle();
    const page = await t.openPopup();
    await page.eval("new Promise((r) => setTimeout(r, 100))");
    await page.call("Page.bringToFront");
    await page.eval(`document.getElementById("enabled").focus()`);
    await page.key("Tab");
    assert.equal(await page.eval("document.activeElement.id"), "resetBtn");
    await page.close();
  });

  it("shows the saved state and version", async () => {
    await t.setSettings({ enabled: false, rightMarginPx: 8 });
    await poll(async () => (await t.popup.eval(`document.getElementById("status").textContent.split(" ")[0]`)) === "Off", "Off");
    assert.equal(await t.popup.eval(`document.getElementById("rightMarginPx").value`), "8");
    const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
    assert.equal(await t.popup.eval(`document.getElementById("status").textContent`), `Off · version ${version}`);
  });

  it("resets to defaults", async () => {
    await t.setSettings({ enabled: false, rightMarginPx: 2, hideExtras: false });
    await t.popup.eval(`document.getElementById("resetBtn").click()`);
    await poll(async () => (await t.getSettings()).enabled, "reset saved");
    assert.deepEqual(await t.getSettings(), DEFAULTS);
  });
});

describe("staying out of the way", () => {
  it("doesn't touch any other website", async () => {
    for (const url of ["https://example.com/", "https://www.yahoo.com/", "https://notmail.yahoo.com/", "https://mail.yahoo.com.example/"]) {
      const page = await t.browser.open(url, t.fixture);
      await new Promise((r) => setTimeout(r, 300));
      const marks = await page.eval(
        `[...document.querySelectorAll("*")].flatMap((el) => el.getAttributeNames()).filter((n) => n.startsWith("data-ymc")).length`
      );
      assert.equal(marks, 0, url);
      assert.equal(await page.eval(`getComputedStyle(document.getElementById("rail")).width`), "336px", url);
      await page.close();
    }
  });

  it("leaves no trace on the mail page while off", async () => {
    await t.setSettings({ enabled: false });
    await t.openMail();
    const names = await t.mail.eval(`document.documentElement.getAttributeNames().filter((n) => n.startsWith("data-ymc"))`);
    assert.deepEqual(names, ["data-ymc-enabled"]);
    assert.equal(await t.mail.eval(`document.querySelectorAll("[data-ymc-part]").length`), 0);
  });

  it("asks for nothing beyond storage and Yahoo Mail", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
    assert.deepEqual(manifest.permissions, ["storage"]);
    assert.deepEqual(manifest.content_scripts.flatMap((script) => script.matches), ["https://*.mail.yahoo.com/*"]);
    for (const key of ["host_permissions", "optional_permissions", "web_accessible_resources", "externally_connectable"]) {
      assert.equal(manifest[key], undefined, key);
    }
  });
});
