/* Shared setup: one browser with the extension, a popup page, and a mock inbox. */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { launch, poll } from "./browser.mjs";

export const ROOT = path.resolve(import.meta.dirname, "..");
export const FIXTURE = fs.readFileSync(path.join(ROOT, "tests/fixture.html"), "utf8");

export const MOCK = fs.readFileSync(path.join(ROOT, "tests/mock-yahoo.html"), "utf8");

const sandbox = vm.createContext({});
for (const file of ["config.js", "parts.js"]) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, file), "utf8"), sandbox, { filename: file });
}
// Copied out of the sandbox so deepEqual sees ordinary objects.
export const { DEFAULTS, LOOK_KEYS, LOOKS, CHOICES } = JSON.parse(JSON.stringify(sandbox.YMC));
export const PARTS = JSON.parse(JSON.stringify(sandbox.YMC_PARTS));

export async function setup() {
  const browser = await launch(ROOT);
  try {
    return await connect(browser);
  } catch (error) {
    await browser.close();
    throw error;
  }
}

async function connect(browser) {
  const openPopup = () => browser.open(`chrome-extension://${browser.extensionId}/popup.html`);
  const popup = await openPopup();
  const worker = await browser.serviceWorker(browser.extensionId);

  const t = {
    browser,
    popup,
    worker,
    fixture: FIXTURE,
    openPopup,
    mail: null,
    setSettings: (patch) => popup.eval(`chrome.storage.local.set(${JSON.stringify(patch)})`),
    getSettings: () => popup.eval("chrome.storage.local.get()"),

    /** Load the mock inbox fresh; every open page is answered with `html`. */
    async openMail(html = FIXTURE, url = "https://mail.yahoo.com/n/inbox/all") {
      await t.mail?.close();
      t.mail = await browser.open(url, html);
      await t.settle();
    },
    css: (id, prop) =>
      t.mail.eval(`getComputedStyle(document.getElementById("${id}")).getPropertyValue("${prop}")`),
    cssOf: (selector, prop) =>
      t.mail.eval(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).getPropertyValue("${prop}")`),
    rootAttr: (name) => t.mail.eval(`document.documentElement.getAttribute("${name}")`),
    rowState: (id) => t.mail.eval(`document.getElementById("${id}").getAttribute("data-ymc-state")`),
    expectState: (id, state) =>
      poll(async () => (await t.rowState(id)) === state, `#${id} to be classified "${state}"`),
    /**
     * Two frames plus a margin: long enough for any scheduled scan to have run.
     * A page in the background gets no frames; say so instead of hanging.
     */
    settle: () =>
      t.mail.eval(`new Promise((resolve, reject) => {
        setTimeout(() => reject(new Error("no animation frames; page is " + document.visibilityState)), 10000);
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 60)));
      })`),
    health: () =>
      popup.eval(`chrome.tabs.query({}).then(async (tabs) => {
        for (const tab of tabs) {
          const reply = await chrome.tabs.sendMessage(tab.id, { type: "ymc-health" }).catch(() => null);
          if (reply) return reply;
        }
      })`),
    close: () => browser.close(),
  };
  return t;
}
