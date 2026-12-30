import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(import.meta.dirname, "..");

function assert(condition, message) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    process.exit(1);
  }
}

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

// 1. Validate manifest.json and referenced files
const manifest = JSON.parse(readText("manifest.json"));
assert(manifest.manifest_version === 3, "manifest_version must be 3");
assert(typeof manifest.name === "string" && manifest.name.length > 0, "manifest.name is required");
assert(typeof manifest.version === "string" && manifest.version.length > 0, "manifest.version is required");

const referenced = new Set([
  manifest.action?.default_popup,
  manifest.background?.service_worker,
  ...Object.values(manifest.action?.default_icon ?? {}),
  ...Object.values(manifest.icons ?? {}),
]);

for (const cs of manifest.content_scripts ?? []) {
  for (const file of cs.css ?? []) referenced.add(file);
  for (const file of cs.js ?? []) referenced.add(file);
}

for (const rel of [...referenced].sort()) {
  assert(typeof rel === "string" && rel.length > 0, "Empty file path in manifest.json");
  const fullPath = path.join(ROOT, rel);
  assert(fs.existsSync(fullPath) && fs.statSync(fullPath).isFile(), `Missing manifest file: ${rel}`);
}
console.log(`OK manifest.json (${manifest.name} v${manifest.version}, ${referenced.size} files verified)`);

// 2. Validate JS syntax with node --check
const jsFiles = [
  "config.js",
  "content.js",
  "background.js",
  "popup.js",
  "scripts/validate.mjs",
];

for (const rel of jsFiles) {
  execFileSync(process.execPath, ["--check", path.join(ROOT, rel)], { stdio: "inherit" });
}
console.log(`OK JS syntax (${jsFiles.join(", ")})`);

// 3. Validate CSS brace balance, zero class selectors, and virtualized row height safety
for (const rel of ["classic-ui.css", "popup.css"]) {
  const noComments = stripCssComments(readText(rel));
  const opens = (noComments.match(/\{/g) ?? []).length;
  const closes = (noComments.match(/\}/g) ?? []).length;
  assert(opens > 0 && opens === closes, `Unbalanced braces in ${rel}: ${opens} '{' vs ${closes} '}'`);

  if (rel === "classic-ui.css") {
    const ruleRegex = /([^{}]+)\{([^{}]*)\}/g;
    let match;
    while ((match = ruleRegex.exec(noComments)) !== null) {
      const selector = match[1];
      const body = match[2];
      const selectorUnquoted = selector.replace(/"[^"]*"|'[^']*'/g, '""');
      assert(
        !selectorUnquoted.includes("."),
        `Unexpected class selector in classic-ui.css: ${selector.trim()}`
      );
      if (selector.includes("message-list-item")) {
        assert(
          !/(?<![a-z-])height\s*:/i.test(body),
          `classic-ui.css must not override height on virtualized message-list-item: ${selector.trim()}`
        );
      }
    }
  }
}
console.log("OK CSS validation (balanced braces, 0 class selectors in classic-ui.css, virtualized heights untouched)");

// 4. Verify config.js defaults match popup.html controls
const sandbox = { self: {} };
vm.createContext(sandbox);
vm.runInContext(readText("config.js"), sandbox, { filename: "config.js" });
const defaults = sandbox.self.YMC_DEFAULTS;
assert(defaults && typeof defaults === "object", "YMC_DEFAULTS missing from config.js");

const popupHtml = readText("popup.html");
const configKeys = Object.keys(defaults);
const requiredIds = [...configKeys, "rightMarginVal", "resetBtn", "versionText"];
for (const id of requiredIds) {
  assert(
    popupHtml.includes(`id="${id}"`),
    `Missing id="${id}" in popup.html`
  );
}
console.log(`OK popup.html bindings (${configKeys.length} config keys + 3 UI elements verified)`);
