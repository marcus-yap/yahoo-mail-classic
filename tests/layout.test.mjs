import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { poll } from "./browser.mjs";
import { DEFAULTS, FIXTURE, MOCK, setup } from "./inbox.mjs";

const INBOX = "https://mail.yahoo.com/n/inbox/all";

let t;
before(async () => {
  t = await setup();
});
after(() => t?.close());
beforeEach(async () => {
  await t.popup.eval("chrome.storage.local.clear()");
  await t.setSettings({ ...DEFAULTS, setupOffered: true });
});

const has = (selector) => t.mail.eval(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
const openList = async (extra = "") => {
  await t.openMail(MOCK, `${INBOX}?layout=0&sidebar=expanded${extra}`);
  await poll(() => t.rootAttr("data-ymc-rows"), "rows measured");
  await t.settle();
};

/** Visible rows, and whether any stretch of the list on screen is blank. */
const readList = () =>
  t.mail.eval(() => {
    const scroller = document.getElementById("scroller");
    const box = scroller.getBoundingClientRect();
    const rows = [...document.querySelectorAll(".row")]
      .map((row) => row.getBoundingClientRect())
      .filter((r) => r.bottom > box.top + 1 && r.top < box.bottom - 1)
      .sort((a, b) => a.top - b.top);
    const gaps = rows.slice(1).map((r, i) => r.top - rows[i].bottom);
    return {
      count: rows.length,
      height: Math.round(rows[0].height),
      covered: rows[0].top <= box.top + 1 && rows.at(-1).bottom >= box.bottom - 1 && Math.max(...gaps) < 1,
    };
  });

describe("row height", () => {
  it("fits more one-line rows, without blank areas while scrolling", async () => {
    await t.setSettings({ rowSize: "yahoo" });
    await openList();
    const native = await readList();
    assert.equal(native.height, 44);

    for (const [rowSize, height] of [["cozy", 38], ["compact", 32]]) {
      await t.setSettings({ rowSize });
      await t.settle();
      const top = await readList();
      assert.equal(top.height, height);
      assert.ok(top.count > native.count, `${rowSize} shows ${top.count}, Yahoo ${native.count}`);
      for (const position of [0, 1234, 5000, 99999]) {
        await t.mail.eval(`document.getElementById("scroller").scrollTop = ${position}`);
        await t.settle();
        assert.ok((await readList()).covered, `${rowSize} at ${position}`);
      }
      await t.mail.eval(`document.getElementById("scroller").scrollTop = 0`);
    }
  });

  it("keeps text at its normal size", async () => {
    const textHeight = () =>
      t.mail.eval(() => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector('[id^="email-subject-00"]'));
        return range.getBoundingClientRect().height;
      });
    await t.setSettings({ rowSize: "yahoo", look: "modern" });
    await openList();
    const native = await textHeight();
    await t.setSettings({ rowSize: "compact" });
    await t.settle();
    assert.ok(Math.abs((await textHeight()) - native) <= 1.5, `${await textHeight()} vs ${native}`);
  });

  it("leaves tall rows beside a preview pane alone", async () => {
    await t.openMail(MOCK, `${INBOX}?layout=1`);
    await poll(async () => (await t.rootAttr("data-ymc-rows")) === "tall", "tall rows");
    assert.equal((await readList()).height, 84);
  });
});

describe("list details", () => {
  it("hides pictures and labels but never a message's own text", async () => {
    for (const layout of [0, 1]) {
      await t.openMail(MOCK, `${INBOX}?layout=${layout}`);
      await t.settle();
      const result = await t.mail.eval(() => {
        const visible = (el) => Boolean(el) && el.getClientRects().length > 0;
        const rows = [...document.querySelectorAll(".row")];
        return {
          faces: rows.filter((r) => visible(r.querySelector("img"))).length,
          chips: rows.filter((r) => visible(r.querySelector(".chip"))).length,
          boxes: rows.every((r) => visible(r.querySelector('[role="checkbox"]'))),
          text: rows.every((r) =>
            ["sender", "subject", "snippet", "date"].every((part) =>
              visible(r.querySelector(`[id^="email-${part}-00"]`))
            )
          ),
          withIcon: rows.filter((r) => r.querySelector('[data-test-id="attachment-icon"]')).length,
        };
      });
      assert.equal(result.faces, 0);
      assert.equal(result.chips, 0);
      assert.ok(result.boxes, "checkboxes visible");
      assert.ok(result.text, `text visible in layout ${layout}`);
      if (layout === 0) assert.ok(result.withIcon > 0, "covers rows that contain an icon");
    }
  });

  it("marks where today's messages end, once", async () => {
    await openList();
    const marked = () =>
      t.mail.eval(() =>
        [...document.querySelectorAll('[data-ymc-day="earlier"]')].map(
          (row) => row.querySelector('[id^="email-date-"]').textContent
        )
      );
    assert.deepEqual(await marked(), ["29 Dec"]);
    const shadow = await t.mail.eval(
      `getComputedStyle(document.querySelector("[data-ymc-day]")).boxShadow`
    );
    assert.match(shadow, /rgb\(15, 105, 255\) 0px 3px/);
  });

  it("shows sender addresses on request", async () => {
    await t.setSettings({ showAddresses: true });
    await openList();
    const shown = await t.mail.eval(
      `getComputedStyle(document.querySelector('[id^="email-sender-"]'), "::after").content`
    );
    assert.match(shown, /maya@lindqvist\.example/);
  });

  it("keeps columns lined up at every row size", async () => {
    for (const showAddresses of [false, true]) {
      for (const rowSize of ["compact", "cozy", "yahoo"]) {
        await t.setSettings({ rowSize, showAddresses });
        await openList();
        const { starts, overlaps } = await t.mail.eval(() => {
          const x = (row, part) => row.querySelector(`[id^="email-${part}-00"]`).getBoundingClientRect();
          const rows = [...document.querySelectorAll(".row")].filter((r) => !r.querySelector(".chip")?.getClientRects().length);
          return {
            starts: new Set(rows.map((r) => Math.round(x(r, "subject").left))).size,
            overlaps: rows.filter((r) => x(r, "sender").right > x(r, "subject").left).length,
          };
        });
        assert.equal(starts, 1, `${rowSize}: subjects start at one place`);
        assert.equal(overlaps, 0, `${rowSize}: senders never cover subjects`);
      }
    }
  });

  it("makes unread rows bolder than read ones in every style but Yahoo's", async () => {
    await openList();
    const weights = () =>
      t.mail.eval(() =>
        [0, 1].map((i) => getComputedStyle(document.querySelectorAll('[id^="email-subject-00"]')[i]).fontWeight)
      );
    for (const unreadStyle of ["bold", "highlight"]) {
      await t.setSettings({ unreadStyle });
      await t.settle();
      assert.deepEqual(await weights(), ["700", "400"], unreadStyle);
    }
    await t.setSettings({ unreadStyle: "off" });
    await t.settle();
    assert.equal((await weights())[0], "600");
  });

  it("opens a message in a background tab on middle-click", async () => {
    await openList();
    const point = await t.mail.eval(() => {
      const r = document.querySelector('[id^="email-subject-00_4999"]').getBoundingClientRect();
      return { x: r.x + 10, y: r.y + r.height / 2 };
    });
    const before = await t.popup.eval("chrome.tabs.query({}).then((tabs) => tabs.length)");
    await t.mail.call("Page.bringToFront");
    for (const type of ["mousePressed", "mouseReleased"]) {
      await t.mail.call("Input.dispatchMouseEvent", { type, ...point, button: "middle", clickCount: 1 });
    }
    await poll(
      async () => (await t.popup.eval("chrome.tabs.query({}).then((tabs) => tabs.length)")) === before + 1,
      "new tab"
    );
    assert.match(await t.mail.eval("location.pathname"), /^\/n\/inbox\/all$/);
    const opened = "https://mail.yahoo.com/n/list/listFilter=ALL_INBOX/messages/00_4999";
    await poll(async () => (await t.browser.pageUrls()).includes(opened), "the message's own address");
    await t.popup.eval(`chrome.tabs.query({}).then((tabs) => chrome.tabs.remove(Math.max(...tabs.map((x) => x.id))))`);
  });
});

describe("clean-up", () => {
  it("never hides ads or upgrade offers", async () => {
    const slots = ["gam-iframe", "gam-native-ad-1", "leaderboard-ad", "top-promo-row", "search-ad",
      "redirect-to-affiliate-link-visit-site"];
    const markup = slots.map((id) => `<div data-test-id="${id}" class="slot">x</div>`).join("");
    await t.openMail(FIXTURE.replace('<div data-test-id="pencil-ad-1"', `${markup}<div data-test-id="pencil-ad-1"`));
    const shown = await t.mail.eval(
      `[...document.querySelectorAll(".slot, #ad, #taboola")].filter((el) => el.getClientRects().length).length`
    );
    assert.equal(shown, slots.length + 2);
  });

  it("simplifies the top bar and can bring it back", async () => {
    await openList();
    const shown = () =>
      t.mail.eval(() => ["feedback", "adfree", "home"].filter((id) => document.getElementById(id).getClientRects().length));
    assert.deepEqual(await shown(), ["adfree"]);
    await t.setSettings({ hideExtras: false });
    await t.settle();
    assert.deepEqual(await shown(), ["feedback", "adfree", "home"]);
  });
});

describe("one-click classic layout", () => {
  const notice = () =>
    t.mail.eval(`document.getElementById("ymc-notice")?.shadowRoot.textContent ?? ""`).catch(() => "");
  const press = (label) =>
    t.mail.eval(`[...document.getElementById("ymc-notice").shadowRoot.querySelectorAll("button")]
      .find((b) => b.textContent === "${label}").click()`);
  const send = (action) =>
    t.popup.eval(`chrome.tabs.query({}).then(async (tabs) => {
      for (const tab of tabs) {
        const reply = await chrome.tabs.sendMessage(tab.id, { type: "ymc-setup", action: "${action}" }).catch(() => null);
        if (reply) return reply;
      }
    })`);
  const layout = async () => ({
    list: await has('[data-test-id="full-pane"]'),
    sidebar: await has('[data-test-id="expanded-left-rail"]'),
  });
  const openDefault = async (query = "") => {
    await t.openMail(MOCK, INBOX + query);
    await t.mail.eval("localStorage.clear(); sessionStorage.clear()");
    await t.openMail(MOCK, INBOX + query);
  };

  it("sets up the list and sidebar, and puts both back on undo", async () => {
    await openDefault();
    assert.deepEqual(await layout(), { list: false, sidebar: false });

    assert.equal(await send("apply"), "started");
    await poll(async () => /Classic layout is on/.test(await notice()), "setup to finish", 20_000);
    assert.deepEqual(await layout(), { list: true, sidebar: true });
    assert.deepEqual((await t.getSettings()).previousLayout, { layout: 1, sidebar: false });

    await press("Undo");
    await poll(async () => /previous layout is back/.test(await notice()), "undo to finish", 20_000);
    assert.deepEqual(await layout(), { list: false, sidebar: false });
    assert.equal((await t.getSettings()).previousLayout, undefined);
  });

  it("won't navigate away from an open draft", async () => {
    await openDefault("?draft=1");
    assert.equal(await send("apply"), "draft-open");
    assert.match(await notice(), /draft/);
    assert.equal(await t.mail.eval("location.pathname"), "/n/inbox/all");
  });

  it("offers itself once, and only where it would help", async () => {
    await t.popup.eval(`chrome.storage.local.remove("setupOffered")`);
    await t.openMail(MOCK, `${INBOX}?layout=0&sidebar=expanded`);
    await new Promise((r) => setTimeout(r, 2200));
    assert.equal(await notice(), "");

    await openDefault();
    await poll(async () => /classic one-line inbox/.test(await notice()), "offer");
    await press("Not now");
    await t.openMail(MOCK);
    await new Promise((r) => setTimeout(r, 2200));
    assert.equal(await notice(), "");
  });
});

describe("speed", () => {
  it("adds little work while scrolling", async () => {
    await openList();
    await t.mail.call("Performance.enable");
    const styleMs = async () => {
      const read = async () =>
        (await t.mail.call("Performance.getMetrics")).metrics.find((m) => m.name === "RecalcStyleDuration").value * 1000;
      const start = await read();
      await t.mail.eval(async () => {
        const scroller = document.getElementById("scroller");
        for (let i = 0; i < 60; i++) {
          scroller.scrollTop = i * 60;
          await new Promise(requestAnimationFrame);
        }
      });
      return (await read()) - start;
    };
    const on = await styleMs();
    await t.setSettings({ enabled: false });
    await t.settle();
    const off = await styleMs();
    // Styles with :has() were about 10 times slower; compact rows alone account for some.
    assert.ok(on < off * 4 + 20, `${on.toFixed(0)}ms on, ${off.toFixed(0)}ms off`);
  });
});
