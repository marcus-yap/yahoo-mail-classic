<div align="center">
  <img src="icons/icon128.png" alt="Yahoo Mail Classic Enhancer" width="64" height="64" />
  <h1>Yahoo Mail Classic Enhancer</h1>
  <p>Restore a clean, high-contrast <strong>Classic</strong> look to modern Yahoo Mail without brittle CSS class hashes.</p>

  <p>
    <a href="https://github.com/marcus-yap/yahoo-mail-classic/actions/workflows/ci.yml">
      <img src="https://github.com/marcus-yap/yahoo-mail-classic/actions/workflows/ci.yml/badge.svg" alt="Validate Extension" />
    </a>
    <img src="https://img.shields.io/badge/Manifest-V3-6001D2" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/Browser-Edge%20%7C%20Chrome-2563EB" alt="Edge and Chrome" />
    <img src="https://img.shields.io/badge/Dependencies-0-16A34A" alt="Zero Dependencies" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-64748B" alt="MIT License" />
    </a>
  </p>
</div>

## Features

All options toggle live from the toolbar popup (no page reload required):

| Feature | Default | What it does |
| --- | --- | --- |
| **Master toggle** | On | Instantly pause or resume all tweaks without disabling the extension. |
| **Hide right rail** | On | Collapses `novation-right-rail` into a transparent edge spacer. Toggle off anytime for Yahoo's Settings, Calendar, or Contacts icons. |
| **Right margin slider** | `16px` | Adjusts the right-edge breathing room live from `0px` to `48px`. |
| **High-contrast unread** | On | Tints unread rows with a left accent bar and bold sender/subject/date, dims read rows, and adapts automatically to **Light** and **Dark** mode. |
| **Classic flat list** | On | Adds subtle `1px` inset row dividers, flattens pane corners, and aligns dates with `tabular-nums`. |
| **Hide sender avatars** | On | Removes circular sender logos and initials (`avatar-search-by-sender`) for clean text-only columns. |
| **Hide ads, AI & upsells** | On | Hides ad slots, Taboola ad wrappers (never inside email bodies), Yahoo Scout / TLDR AI cards, and Mail Plus upsells. |
| **Compact chrome** | On | Tightens row padding, unread-dot spacing, and left-sidebar items without altering virtualized row heights. |

## Why It Survives Yahoo Mail Updates

- **Zero obfuscated class selectors (CI-enforced):** `classic-ui.css` never targets Yahoo's rotating Atomic CSS class hashes. `scripts/validate.mjs` fails CI if a class selector is ever added.
- **Multi-signal unread & theme detection:** `content.js` classifies rows via `data-test-read` → computed visibility of `[data-test-id="unread-indicator"]` → WAI-ARIA status text → native computed `fontWeight`, and detects light/dark mode from the rendered inbox surface luminance.
- **Safe for React & virtualized scroll:** Elements are hidden via CSS rather than removed from the DOM, and JS-managed `message-list-item` `height` values are never overridden.
- **Anti-flicker injection:** CSS runs at `document_start` with negative-default attribute gates so styles apply before first paint.

## Installation

### Clone the repository

```bash
git clone https://github.com/marcus-yap/yahoo-mail-classic.git
```

### Microsoft Edge

1. Open `edge://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select the cloned `yahoo-mail-classic` folder.
4. Refresh Yahoo Mail (`https://mail.yahoo.com`).

### Google Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select the cloned `yahoo-mail-classic` folder.
4. Refresh Yahoo Mail (`https://mail.yahoo.com`).

> **Tip:** For the highest message density, toggle the right rail off briefly and set **Yahoo Settings → Density → Compact**, then toggle it back on.

## Project Structure & Validation

```text
yahoo-mail-classic/
├── .github/workflows/ci.yml   # Runs scripts/validate.mjs on push/PR
├── icons/                     # 16px, 48px, and 128px anti-aliased icons
├── scripts/validate.mjs       # Zero-dependency manifest, JS, CSS & popup checks
├── background.js              # Service worker managing defaults & ON/OFF badge
├── classic-ui.css             # Zero-class-hash Classic UI stylesheet
├── config.js                  # Shared default settings
├── content.js                 # Theme & multi-signal unread/read classifier
├── manifest.json              # Manifest V3 configuration
├── popup.html / .css / .js    # Toolbar popup UI & live storage sync
├── CHANGELOG.md
└── LICENSE
```

Run all local checks with Node.js:

```bash
node scripts/validate.mjs
```

## License

Released under the [MIT License](LICENSE).
