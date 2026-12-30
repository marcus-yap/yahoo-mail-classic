# Changelog

All notable changes to **Yahoo Mail Classic Enhancer** are documented in this file.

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
