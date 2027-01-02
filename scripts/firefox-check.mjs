/*
 * Smoke test in real Firefox, for CI (needs firefox, geckodriver, and openssl).
 * Serves the mock inbox as https://mail.yahoo.com from this machine, installs the
 * Firefox package, and checks that the content scripts and one-click setup work.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const DRIVER = "http://127.0.0.1:4444";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ymc-firefox-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=mail.yahoo.com",
  "-addext", "subjectAltName=DNS:mail.yahoo.com", "-keyout", path.join(tmp, "key.pem"), "-out", path.join(tmp, "cert.pem")],
  { stdio: "ignore" });
const mock = fs.readFileSync(path.join(ROOT, "tests/mock-yahoo.html"));
const server = https
  .createServer({ key: fs.readFileSync(path.join(tmp, "key.pem")), cert: fs.readFileSync(path.join(tmp, "cert.pem")) },
    (_request, response) => response.setHeader("Content-Type", "text/html; charset=utf-8").end(mock))
  .listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));

const driver = spawn("geckodriver", ["--port", "4444"], { stdio: "ignore" });
let session;

async function call(method, route, body) {
  const response = await fetch(DRIVER + route, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const { value } = await response.json();
  if (value?.error) throw new Error(`${route}: ${value.message}`);
  return value;
}
const run = (script) => call("POST", `/session/${session}/execute/sync`, { script: `return (${script})`, args: [] });
async function until(script, what, ms = 25_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) {
    const value = await run(script).catch(() => null);
    if (value) return value;
  }
  throw new Error(`Timed out waiting for ${what}`);
}

try {
  for (let i = 0; ; i++) {
    if (await fetch(`${DRIVER}/status`).then((r) => r.ok).catch(() => false)) break;
    assert.ok(i < 50, "geckodriver did not start");
    await sleep(200);
  }
  ({ sessionId: session } = await call("POST", "/session", {
    capabilities: {
      alwaysMatch: {
        acceptInsecureCerts: true,
        "moz:firefoxOptions": {
          args: ["-headless", "--width=1300", "--height=850"],
          prefs: {
            "network.dns.localDomains": "mail.yahoo.com",
            "network.socket.forcePort": `443=${server.address().port}`,
            "network.stricttransportsecurity.preloadlist": false,
          },
        },
      },
    },
  }));
  const version = (await run("navigator.userAgent")).match(/Firefox\/\S+/)[0];
  await call("POST", `/session/${session}/moz/addon/install`, {
    path: path.join(ROOT, "dist/firefox.zip"),
    temporary: true,
  });

  await call("POST", `/session/${session}/url`, { url: "https://mail.yahoo.com/n/inbox/all" });
  await until(`document.documentElement.getAttribute("data-ymc-rows")`, "content scripts");
  assert.equal(await run(`document.documentElement.getAttribute("data-ymc-colors")`), "2017");
  assert.equal(await run(`getComputedStyle(document.getElementById("rail")).width`), "16px");
  assert.deepEqual(
    await run(`[0, 1].map((i) => getComputedStyle(document.querySelectorAll('[id^="email-subject-00"]')[i]).fontWeight)`),
    ["700", "400"]
  );
  console.log(`OK ${version}: styles and unread detection`);

  const button = `document.getElementById("ymc-notice")?.shadowRoot.querySelector("button:last-of-type")`;
  await until(`${button}?.textContent === "Set up"`, "the setup offer");
  await run(`${button}.click()`);
  await until(
    `document.querySelector('[data-test-id="full-pane"]') && document.querySelector('[data-test-id="expanded-left-rail"]') && /is on/.test(document.getElementById("ymc-notice")?.shadowRoot.textContent)`,
    "the classic layout"
  );
  await sleep(500);
  const list = await run(`(() => {
    const box = document.getElementById("scroller").getBoundingClientRect();
    const rows = [...document.querySelectorAll(".row")].map((r) => r.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    return { height: Math.round(rows[0].height), covered: rows.at(-1).bottom >= box.bottom - 1 };
  })()`);
  assert.deepEqual(list, { height: 32, covered: true });
  console.log(`OK ${version}: one-click setup and compact rows`);
} finally {
  if (session) await call("DELETE", `/session/${session}`).catch(() => {});
  driver.kill();
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
