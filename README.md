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
| **Master toggle** | On | Instantly pause or resume all tweaks without disabling the extension. Also on `Alt+Shift+Y`. |
| **Hide right rail** | On | Collapses `novation-right-rail` into a transparent edge spacer. Toggle off anytime for Yahoo's Settings, Calendar, or Contacts icons. |
| **Right margin slider** | `16px` | Adjusts the right-edge breathing room live from `0px` to `48px`. |
| **High-contrast unread** | On | Tints unread rows with a left accent bar and bold sender/subject/date, dims read rows, and adapts automatically to **Light** and **Dark** mode. |
| **Look** | Modern | **Modern** keeps today's Yahoo. **Before redesign**, **Classic**, and **Basic** bring back the feel of older versions. **Custom** lets you pick each element. |
| **Hide ads, AI & upsells** | On | Hides ad slots, Taboola ad wrappers, Yahoo Scout / TLDR AI cards, and Mail Plus upsells. Never touches the contents of an email. |

Change the shortcut at `edge://extensions/shortcuts` or `chrome://extensions/shortcuts`.

### Looks

| Look | Modeled on | What you get |
| --- | --- | --- |
| **Before redesign** | 2017–2024 design | Purple top bar, blue Compose button, square panels, no avatars |
| **Classic** | Original design, as of 2001 | Powder-blue sidebar and tab bar, blue underlined subjects |
| **Basic** | Basic Mail, as of 2013 | White page, one solid purple bar, plain rows |

Old looks appear in their original light colors even if Yahoo is set to dark. To keep them dark, turn off **Original light colors** in the popup.

**Custom** lets you mix the pieces:

- **Square panels:** removes rounded corners from the main panel, list, and sidebar buttons.
- **Lines between rows:** clearer dividers in the message list.
- **Hide avatars:** always-visible checkboxes in place of sender pictures.
- **Colors:** Yahoo's own, or the colors of any look above, in light and dark.
- **Blue subject links:** underlined subjects, as in the original design.
- **Classic font:** Helvetica or Arial in the list and menus. Emails keep their own fonts.

Looks restyle the current page, so they can't bring back features Yahoo removed or change row heights, which Yahoo sets itself. For one-line rows in Classic or Basic, turn off the preview pane and choose Compact density in Yahoo's settings.

## Privacy

The extension requests only the `storage` permission and runs only on `mail.yahoo.com`. The popup's page check looks only at page structure. The extension makes no network requests, collects nothing, and keeps your settings on your device.

## Why It Survives Yahoo Mail Updates

- **Zero obfuscated class selectors (CI-enforced):** `classic-ui.css` never targets Yahoo's rotating Atomic CSS class hashes. `scripts/validate.mjs` fails CI if a class selector is ever added.
- **Backups for every page part:** `parts.js` lists several independent ways to find each part. If Yahoo renames one, the next takes over, and if all fail you simply see Yahoo's own design.
- **Tells you when something breaks:** The popup's page check names any part it can't find.
- **Multi-signal unread & theme detection:** `content.js` classifies rows via `data-test-read` → Yahoo's unread status element → the painted dot in `[data-test-id="unread-indicator"]` → WAI-ARIA status text → native computed `fontWeight`, and detects light/dark mode from the rendered inbox surface luminance.
- **Safe for React & virtualized scroll:** Elements are hidden via CSS rather than removed from the DOM, and JS-managed `message-list-item` `height` values are never overridden.
- **Cheap while you work:** Only rows touched by a page change are re-examined, so typing and scrolling don't trigger full-list scans.
- **Readable by design (CI-enforced):** Row text meets WCAG AA contrast on every row background in both themes.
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

### Updating

After pulling a new version, open the extension's popup and click **Reload now** (or use the reload icon on the extensions page), then refresh Yahoo Mail. Until then, the browser keeps running the old version.

> **Tip:** For the highest message density, toggle the right rail off briefly and set **Yahoo Settings → Density → Compact**, then toggle it back on.

## Project Structure & Validation

```text
yahoo-mail-classic/
├── .github/workflows/ci.yml   # Runs validation and tests on push/PR
├── icons/                     # 16px, 32px, 48px, and 128px anti-aliased icons
├── scripts/validate.mjs       # Zero-dependency manifest, JS, CSS, contrast & popup checks
├── tests/                     # Zero-dependency end-to-end tests & synthetic inbox
├── background.js              # Service worker managing the ON/OFF badge & shortcut
├── classic-ui.css             # Zero-class-hash Classic UI stylesheet
├── config.js                  # Shared settings: defaults, validation & storage
├── content.js                 # Theme & multi-signal unread/read classifier
├── manifest.json              # Manifest V3 configuration
├── parts.js                   # Where to find each page part, with backups
├── popup.html / .css / .js    # Toolbar popup UI & live storage sync
├── CHANGELOG.md
└── LICENSE
```

Run all local checks with Node.js 22 or newer:

```bash
node scripts/validate.mjs
node --test
```

The tests drive an installed Chrome or Edge in headless mode with a temporary profile. They answer `mail.yahoo.com` from `tests/fixture.html`, so they never touch the network or a real mailbox. Set `BROWSER_PATH` to use a specific browser.

## License

Released under the [MIT License](LICENSE).
