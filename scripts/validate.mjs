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
assert(/^\d+(\.\d+){0,3}$/.test(manifest.version), "manifest.version must be 1-4 dot-separated integers");
assert(
  manifest.description?.length > 0 && manifest.description.length <= 132,
  `manifest.description must be 1-132 characters for the extension stores (is ${manifest.description?.length})`
);
assert(
  readText("CHANGELOG.md").includes(`## [${manifest.version}]`),
  `CHANGELOG.md has no entry for v${manifest.version}`
);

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
  "parts.js",
  "content.js",
  "setup.js",
  "background.js",
  "popup.js",
  "scripts/validate.mjs",
  "tests/browser.mjs",
  "tests/inbox.mjs",
  "tests/extension.test.mjs",
  "tests/looks.test.mjs",
  "tests/layout.test.mjs",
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
      if (/data-ymc-part="row"\]$/.test(selector.trim()) || selector.includes("message-list-item")) {
        assert(
          !/(?<![a-z-])height\s*:/i.test(body),
          `classic-ui.css must not override height on virtualized message-list-item: ${selector.trim()}`
        );
      }
    }
  }
}
console.log("OK CSS validation (balanced braces, 0 class selectors in classic-ui.css, virtualized heights untouched)");

const sandbox = vm.createContext({});
for (const file of ["config.js", "parts.js"]) {
  vm.runInContext(readText(file), sandbox, { filename: file });
}
const { YMC } = sandbox;

// 4. Verify row text meets WCAG AA on every row background it can appear on
const AA_TEXT = 4.5;
// Yahoo's own dark list background, which shows through translucent read rows.
const DARK_SURFACE = [50, 50, 50];

function readPalette(selector) {
  const css = stripCssComments(readText("classic-ui.css"));
  const start = css.search(new RegExp(`^${selector.replace(/[[\]().*+?^$|]/g, "\\$&")} \\{`, "m"));
  assert(start !== -1, `Palette not found: ${selector}`);
  const block = css.slice(start).match(/\{([^}]*)\}/)[1];
  return Object.fromEntries(
    [...block.matchAll(/--ymc-([a-z-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value])
  );
}

function toRgb(color, backdrop) {
  if (/^#[0-9a-f]{6}$/i.test(color)) {
    return [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  }
  const channels = color.match(/^rgba\(([^)]+)\)$/)?.[1].split(",").map(Number);
  assert(channels?.length === 4, `Unsupported palette color: ${color}`);
  const alpha = channels[3];
  return backdrop.map((base, i) => channels[i] * alpha + base * (1 - alpha));
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

let lowest = Infinity;
let checked = 0;
const tooFaint = [];
for (const name of YMC.CHOICES.colors) {
  for (const dark of [false, true]) {
    const surface = dark ? DARK_SURFACE : [255, 255, 255];
    const themed = dark ? 'html[data-ymc-theme="dark"]' : "html";
    const theme = readPalette(`${themed}[data-ymc-colors="${name}"]`);
    const bold = readPalette(`${themed}[data-ymc-unread-style="bold"]:not([data-ymc-colors="contrast"])`);

    for (const [style, overrides] of [["highlight", {}], ["bold", name === "contrast" ? {} : bold]]) {
      const palette = { ...theme, ...overrides };
      const pairs = ["unread", "read"].flatMap((state) =>
        [`${state}-bg`, `${state}-bg-hover`, "selected-bg"].flatMap((bg) =>
          [`${state}-fg`, `${state}-snippet`, "link"].map((fg) => [fg, bg])
        )
      );
      for (const area of ["header", "bar", "side"]) {
        // A gradient is as readable as its least readable color.
        for (const color of palette[`${area}-bg`]?.match(/#[0-9a-f]{6}/gi) ?? []) {
          palette[`${area} ${color}`] = color;
          pairs.push([`${area}-fg`, `${area} ${color}`]);
        }
      }
      if (palette["compose-bg"]) {
        palette.white = "#ffffff";
        pairs.push(["white", "compose-bg"]);
      }
      for (const [fg, bg] of pairs) {
        const ratio = contrast(toRgb(palette[fg], surface), toRgb(palette[bg], surface));
        const where = `${name} ${dark ? "dark" : "light"} ${style}: ${fg} on ${bg}`;
        if (ratio < AA_TEXT) tooFaint.push(`${where} is ${ratio.toFixed(2)}:1`);
        lowest = Math.min(lowest, ratio);
        checked++;
      }
    }
  }
}
assert(tooFaint.length === 0, `Contrast below ${AA_TEXT}:1\n  ${tooFaint.join("\n  ")}`);
console.log(`OK contrast (${checked} color pairs, lowest ${lowest.toFixed(2)}:1, WCAG AA needs ${AA_TEXT}:1)`);

// 5. Verify config.js defaults match popup.html controls
const defaults = sandbox.YMC?.DEFAULTS;
assert(defaults && typeof defaults === "object", "YMC.DEFAULTS missing from config.js");

const popupHtml = readText("popup.html");
for (const id of [...popupHtml.matchAll(/for="([^"]+)"/g)].map(([, id]) => id)) {
  assert(popupHtml.includes(`id="${id}"`), `Label points at missing id="${id}" in popup.html`);
}
const popupIds = [...readText("popup.js").matchAll(/byId\("([^"]+)"\)/g)].map(([, id]) => id);
const requiredIds = new Set([...Object.keys(defaults), ...popupIds]);
for (const id of requiredIds) {
  assert(popupHtml.includes(`id="${id}"`), `Missing id="${id}" in popup.html`);
}
for (const [key, values] of Object.entries(YMC.CHOICES)) {
  for (const value of values) {
    const control = `name="${key}" value="${value}"`;
    assert(popupHtml.includes(control), `popup.html has no control for ${key}: ${value}`);
  }
}
console.log(`OK popup.html bindings (${requiredIds.size} ids verified)`);

// 6. Verify the stylesheet, parts registry, and content script agree
const uiCss = stripCssComments(readText("classic-ui.css"));
const parts = Object.entries(sandbox.YMC_PARTS);
// Pieces of a row, labeled by content.js rather than found through parts.js.
const PIECES = ["sender", "sender-box", "subject", "snippet", "date", "category", "picture", "checkbox-box"];
const styledParts = new Set([...uiCss.matchAll(/data-ymc-part="([^"]+)"/g)].map(([, name]) => name));
for (const name of styledParts) {
  assert(name in sandbox.YMC_PARTS || PIECES.includes(name), `classic-ui.css styles unknown part "${name}"`);
}
for (const [name, { label, selectors }] of parts) {
  assert(styledParts.has(name), `Part "${name}" is never styled`);
  assert(label && selectors.length >= 2, `Part "${name}" needs a label and at least one backup selector`);
  for (const selector of selectors) {
    assert(!/\.[a-z_]/i.test(selector.replace(/"[^"]*"/g, '""')), `Class selector in parts.js: ${selector}`);
  }
}
for (const key of Object.keys(YMC.DEFAULTS)) {
  if (["enabled", "look", "lightLooks"].includes(key) || key in YMC.RANGES) continue;
  const attr = `data-ymc-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
  const gates = key in YMC.CHOICES ? YMC.CHOICES[key].filter((v) => !["yahoo", "off"].includes(v)) : ["true"];
  for (const value of gates) {
    assert(uiCss.includes(`${attr}="${value}"`), `Setting "${key}" has no rule gated on ${attr}="${value}"`);
  }
}
// :has() is matched again whenever anything inside changes, which made scrolling slow.
assert(!uiCss.includes(":has("), "classic-ui.css must not use :has(); label the element in content.js instead");
console.log(`OK page parts (${parts.length} parts with backups, ${Object.keys(YMC.DEFAULTS).length} settings)`);
