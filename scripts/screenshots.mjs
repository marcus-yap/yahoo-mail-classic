/*
 * Make the store images in store/ by running the real extension on the mock inbox.
 * No real mailbox or Yahoo branding appears in them.
 */
import fs from "node:fs";
import path from "node:path";
import { MOCK, setup } from "../tests/inbox.mjs";

const OUT = path.resolve(import.meta.dirname, "../store");
const INBOX = "https://mail.yahoo.com/n/inbox/all";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const t = await setup();
const { browser } = t;

async function capture(page, width, height, scale = 1) {
  await page.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
  await wait(700);
  const { data } = await page.call("Page.captureScreenshot", { format: "png" });
  return `data:image/png;base64,${data}`;
}
async function inbox(settings, query, width = 1180, height = 664) {
  await t.popup.eval("chrome.storage.local.clear()");
  await t.setSettings({ setupOffered: true, ...settings });
  await t.openMail(MOCK, `${INBOX}?${query}`);
  return capture(t.mail, width, height);
}
async function popup(section) {
  const page = await t.openPopup();
  await wait(600);
  // Opened as a tab, the popup has no mail page in front to report on.
  await page.eval(`(() => {
    const health = document.getElementById("health");
    health.className = "health ok";
    health.textContent = "Working on this page.";
  })()`);
  await page.eval(`(() => {
    document.querySelectorAll('[role="tab"]')[${section}].click();
  })()`);
  const height = await page.eval("Math.ceil(document.body.getBoundingClientRect().height)");
  const image = await capture(page, 360, height, 2);
  await page.close();
  return image;
}

const BASE = `* { box-sizing: border-box; margin: 0 } body { font-family: "Segoe UI", system-ui, sans-serif; color: #fff; overflow: hidden }`;
async function slide(file, width, height, css, body) {
  const html = `<!doctype html><meta charset="utf-8"><style>${BASE}${css}</style>${body}`;
  const page = await browser.open("https://slide.example/", html);
  const image = await capture(page, width, height);
  fs.writeFileSync(path.join(OUT, file), Buffer.from(image.split(",")[1], "base64"));
  await page.close();
  console.log(`store/${file}`);
}
const SHOT = `body { width: 1280px; height: 800px; padding: 34px 50px; background: linear-gradient(135deg, #3b3fc4, #5a1fc0) }
  h1 { font-size: 34px; letter-spacing: -0.01em } p { margin-top: 4px; font-size: 18px; opacity: 0.9 }
  img { display: block; border-radius: 10px; box-shadow: 0 18px 50px rgba(0, 0, 0, 0.35) }
  .main { margin-top: 22px; width: 1180px } .over { position: absolute; right: 74px; bottom: 30px; width: 320px }
  .pair { display: flex; gap: 24px; margin-top: 26px } .pair div { flex: 1 } .pair img { width: 100%; margin-top: 10px }`;

fs.mkdirSync(OUT, { recursive: true });
const list = "layout=0&sidebar=expanded";
const classic = await inbox({}, list);
const plain = await inbox({ enabled: false }, "layout=1&sidebar=collapsed", 1180, 1240);
const fixed = await inbox({}, list, 1180, 1240);
const themes = [];
for (const colors of ["ocean", "forest", "rose", "contrast"]) themes.push(await inbox({ look: "custom", colors }, list, 760, 380));
const dark = await inbox({ lightLooks: false }, `${list}&dark=1`);
await t.popup.eval("chrome.storage.local.clear()");

await slide("1-classic-inbox.png", 1280, 800, SHOT,
  `<h1>See your whole inbox again</h1><p>One line per email, unread in bold, and every folder in reach.</p><img class="main" src="${classic}"><img class="over" src="${await popup(0)}">`);
await slide("2-before-after.png", 1280, 800, SHOT,
  `<h1>Same mailbox, same window size</h1><p>One click sets it up. One click puts it back.</p><div class="pair"><div><p>Before</p><img src="${plain}"></div><div><p>After</p><img src="${fixed}"></div></div>`);
await slide("3-themes.png", 1280, 800, `${SHOT} .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 22px } .grid img { width: 100% }`,
  `<h1>Seven themes, all easy to read</h1><p>Every color pair is checked for contrast, in light and dark.</p><div class="grid">${themes.map((src) => `<img src="${src}">`).join("")}</div>`);
await slide("4-dark.png", 1280, 800, SHOT,
  `<h1>Prefer dark? It does that too</h1><p>Keep the classic layout with Yahoo's dark mode.</p><img class="main" src="${dark}"><img class="over" src="${await popup(1)}">`);

const icon = `data:image/png;base64,${fs.readFileSync(path.join(OUT, "../icons/icon128.png")).toString("base64")}`;
await slide("promo-440x280.png", 440, 280, `body { width: 440px; height: 280px; padding: 40px 34px; background: linear-gradient(135deg, #3b3fc4, #5a1fc0) }
  img { width: 64px; border-radius: 14px; box-shadow: 0 6px 20px rgba(0, 0, 0, 0.3) } h1 { margin-top: 20px; font-size: 27px } p { margin-top: 6px; font-size: 16px; opacity: 0.92 }`,
  `<img src="${icon}"><h1>Classic Look for Yahoo Mail</h1><p>One-line inbox. Clear unread. All your folders.</p>`);
await slide("logo-300x300.png", 300, 300, `body { width: 300px; height: 300px; background: linear-gradient(160deg, #6c1ee6, #4b0cb0) }
  div { position: absolute; left: 50px; right: 50px; height: 16px; border-radius: 4px; background: #94a3b8 } section { position: absolute; inset: 50px 40px; border-radius: 18px; background: #fff }
  .bar { top: 78px; left: 72px; right: 62px; height: 26px; background: #1b1030 } .dot { top: 78px; left: 50px; width: 12px; right: auto; height: 42px; border-radius: 0; margin-top: -8px; background: #6001d2 }
  .b { top: 140px; left: 72px; right: 92px } .c { top: 190px; left: 72px; right: 130px }`,
  `<section></section><div class="bar"></div><div class="dot"></div><div class="b"></div><div class="c"></div>`);
await t.close();
