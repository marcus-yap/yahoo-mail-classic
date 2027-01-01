# Changelog

All notable changes to **Yahoo Mail Classic Enhancer** are documented in this file.

## [2.2.0] - 2027-01-02

### Added
- Keyboard shortcut (`Alt+Shift+Y` by default) to pause or resume all tweaks; the popup shows the current binding.
- Zero-dependency end-to-end tests (`tests/`) that load the extension into real Chrome or Edge against a synthetic inbox, run in CI.
- `scripts/validate.mjs` now enforces WCAG AA row contrast, the 132-character store description limit, and a changelog entry per version.
- `32px` icon for high-DPI toolbars, and `minimum_chrome_version` (`111`).

### Fixed
- Rows identified only by font weight no longer get stuck on their first state after being read or recycled while scrolling.
- Unread rows no longer turn "read" when the message list is hidden, such as while a message is open.
- Read/unread changes made by updating status text in place are now picked up.
- A row whose label merely contains the word "unread" in its subject is no longer marked unread.
- Theme changes applied to `<html>` are now detected, and a change that lands between checks is no longer missed.
- Ad, AI, and upsell rules can no longer hide content inside an email body (previously only the Taboola rule was scoped).
- Clearing extension storage now restores defaults instead of switching everything off.
- Read-row snippets, selected rows, and popup switches now have sufficient contrast.
- Paused popup controls can no longer be reached and changed with the keyboard.
- Popup switches no longer animate from "off" each time the popup opens.

### Changed
- Only rows touched by a page change are re-examined, instead of every row on any change (for example while typing a message).
- Settings loading and validation live in one place (`config.js`) shared by the content script, popup, and service worker.
- Shortened the manifest description to fit the extension stores.

## [2.1.0] - 2026-12-31

### Removed
- Removed **Classic flat list & row dividers** (`classicFlatStyle`), **Hide sender avatars** (`hideAvatars`), and **Compact chrome** (`compactChrome`) toggles, styles, and root attributes.
- Simplified `classic-ui.css` to apply the unread accent bar directly on unread rows without modifying read rows' native Yahoo borders/shadows, and cleaned up removed legacy keys from `chrome.storage.local` on install/update.
- Scoped initial theme detection in `content.js` to run only when **High-contrast unread** is enabled.

## [2.0.0] - 2026-12-31

### Added
- Toolbar popup (`popup.html` / `popup.css` / `popup.js`) with live toggles for every feature, master pause switch, `0px`–`48px` right-margin slider, dynamic version display, and reset confirmation feedback.
- Multi-signal unread vs. read row contrast (`data-test-read` → computed `unread-indicator` visibility → WAI-ARIA text → native `fontWeight` fallback) with automatic Light/Dark mode detection via rendered background luminance.
- Classic flat list styling: subtle `1px` inset row dividers, flatter pane corners, and tabular-aligned dates.
- Option to hide sender avatars/brand logos (`avatar-search-by-sender`).
- Option to hide ads, Taboola sponsored wrappers (excluding email bodies), Yahoo Scout / TLDR AI cards, and Yahoo Mail Plus upsells.
- Compact chrome toggle for tighter row padding, unread-dot spacing, and left-sidebar items while preserving virtualized row heights.
- Anti-aliased 4x supersampled extension icons (`16px`, `48px`, `128px`).
- Zero-dependency Node.js validation script (`scripts/validate.mjs`) enforcing manifest integrity, JS syntax, balanced CSS, zero class selectors in `classic-ui.css`, untouched virtualized row heights, and popup/config key parity.
- GitHub Actions CI workflow (`.github/workflows/ci.yml`), MIT `LICENSE`, and `.gitattributes`.

### Changed
- Renamed repository from `yahoo-mail-hide-right-rail` to `yahoo-mail-classic` and extension to **Yahoo Mail Classic Enhancer**.
- Replaced `hide-right-rail.css` with resilient `classic-ui.css` gated by `document_start` negative-default attributes.

## [1.0.0] - 2026-12-31

### Added
- Initial Manifest V3 extension collapsing Yahoo Mail's `novation-right-rail` sidebar into a configurable transparent right-edge spacer (`16px` default) with a one-click toolbar toggle.
