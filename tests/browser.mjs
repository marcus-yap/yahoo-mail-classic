/*
 * Minimal zero-dependency browser driver for the end-to-end tests.
 *
 * Talks to Chrome/Edge over --remote-debugging-pipe, which is the only
 * transport that exposes Extensions.loadUnpacked (branded Chrome no longer
 * honours --load-extension). Requests to mail.yahoo.com are answered with a
 * local fixture, so the tests never touch the network or a real mailbox.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const REPLY_TIMEOUT_MS = 20_000;

const CANDIDATES = {
  win32: [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ],
  darwin: [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ],
  linux: [
    "/usr/bin/google-chrome",
    "/usr/bin/microsoft-edge",
    "/usr/bin/chromium",
  ],
};

function findBrowser() {
  if (process.env.BROWSER_PATH) return process.env.BROWSER_PATH;
  const found = (CANDIDATES[process.platform] ?? []).find((p) => fs.existsSync(p));
  if (!found) throw new Error("Chrome or Edge not found; set BROWSER_PATH");
  return found;
}

export async function poll(fn, message, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    last = await fn();
    if (last) return last;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`Timed out waiting for: ${message}`);
}

export async function launch(extensionDir) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ymc-test-"));
  // On Windows, Edge would sign this profile in with the user's own account and
  // load their extensions, whose pages then push the tests into the background.
  fs.mkdirSync(path.join(profile, "Default"));
  fs.writeFileSync(
    path.join(profile, "Default", "Preferences"),
    JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } })
  );
  const args = [
    "--headless=new",
    "--disable-sync",
    "--allow-browser-signin=false",
    "--disable-features=msImplicitSignin",
    "--remote-debugging-pipe",
    "--enable-unsafe-extension-debugging",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-gpu",
    "--window-size=1200,800",
    `--user-data-dir=${profile}`,
  ];
  // GitHub's Ubuntu runners restrict the user namespaces Chrome's sandbox needs.
  if (process.env.CI) args.push("--no-sandbox");

  const child = spawn(findBrowser(), [...args, "about:blank"], {
    stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
  });

  // Never outlive the test process, even if a test or its setup crashes.
  const kill = () => child.kill();
  process.once("exit", kill);

  const pending = new Map();
  const listeners = new Set();
  let nextId = 1;
  let buffer = "";

  const failAll = (error) => {
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  };
  child.on("error", failAll);
  child.on("exit", () => failAll(new Error("Browser exited")));
  child.stdio[3].on("error", failAll);

  child.stdio[4].setEncoding("utf8");
  child.stdio[4].on("data", (chunk) => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf("\0")) !== -1) {
      const msg = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (msg.id) {
        const request = pending.get(msg.id);
        if (!request) continue; // Already timed out.
        const { resolve, reject, method } = request;
        pending.delete(msg.id);
        if (msg.error) reject(new Error(`${method}: ${msg.error.message}`));
        else resolve(msg.result);
      } else {
        // A closed page never answers, so fail whatever was waiting on it.
        if (msg.method === "Target.detachedFromTarget") {
          for (const [id, request] of pending) {
            if (request.sessionId !== msg.params.sessionId) continue;
            pending.delete(id);
            request.reject(new Error(`${request.method}: page closed`));
          }
        }
        for (const listener of listeners) listener(msg);
      }
    }
  });

  function send(method, params = {}, sessionId) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`${method}: no reply from the browser in ${REPLY_TIMEOUT_MS / 1000}s`));
      }, REPLY_TIMEOUT_MS);
      const settle = (fn) => (value) => {
        clearTimeout(timer);
        fn(value);
      };
      pending.set(id, { resolve: settle(resolve), reject: settle(reject), method, sessionId });
      child.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
    });
  }

  async function attach(targetId) {
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    return {
      sessionId,
      call,
      async eval(expression) {
        const source = typeof expression === "function" ? `(${expression})()` : expression;
        const { result, exceptionDetails } = await call("Runtime.evaluate", {
          expression: source,
          awaitPromise: true,
          returnByValue: true,
        });
        if (exceptionDetails) {
          throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        }
        return result.value;
      },
      async key(key, code = key) {
        const windowsVirtualKeyCode = { Tab: 9, " ": 32 }[key];
        const text = key === " " ? " " : undefined;
        await call("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode, text });
        await call("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode });
      },
      async screenshot(file) {
        const { data } = await call("Page.captureScreenshot", { format: "png" });
        fs.writeFileSync(file, Buffer.from(data, "base64"));
      },
      close: () => send("Target.closeTarget", { targetId }),
    };
  }

  /** Open a URL; when `html` is given, every request is answered with it. */
  async function open(url, html) {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const page = await attach(targetId);
    await page.call("Page.enable");
    if (html) {
      listeners.add((msg) => {
        if (msg.method !== "Fetch.requestPaused" || msg.sessionId !== page.sessionId) return;
        send(
          "Fetch.fulfillRequest",
          {
            requestId: msg.params.requestId,
            responseCode: 200,
            responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
            body: Buffer.from(msg.params.resourceType === "Document" ? html : "").toString("base64"),
          },
          msg.sessionId
        ).catch(() => {});
      });
      await page.call("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    }
    // Background tabs get no animation frames, and the extension scans on those.
    await page.call("Page.bringToFront");
    await page.call("Page.navigate", { url });
    await poll(
      () => page.eval(`location.href !== "about:blank" && document.readyState === "complete"`),
      `${url} to load`
    );
    return page;
  }

  async function serviceWorker(extensionId) {
    const target = await poll(async () => {
      const { targetInfos } = await send("Target.getTargets");
      return targetInfos.find((t) => t.type === "service_worker" && t.url.includes(extensionId));
    }, "service worker");
    return attach(target.targetId);
  }

  /** Addresses of all open pages. */
  async function pageUrls() {
    const { targetInfos } = await send("Target.getTargets");
    return targetInfos.filter((target) => target.type === "page").map((target) => target.url);
  }

  async function close() {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((r) => child.once("exit", r));
      await send("Browser.close").catch(kill);
      await exited;
    }
    process.off("exit", kill);
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }

  try {
    const { id } = await send("Extensions.loadUnpacked", { path: extensionDir });
    return { extensionId: id, open, serviceWorker, pageUrls, close };
  } catch (error) {
    await close();
    throw error;
  }
}
