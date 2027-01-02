# Changelog

All notable changes to **Yahoo Mail Classic Look** are documented in this file.

## [3.0.0] - 2027-01-02

First version prepared for the public, now named **Yahoo Mail Classic Look**.

### Added
- **One-click classic layout:** switches on Yahoo's own one-line message list and full folder sidebar, which are hidden in two unrelated places. It remembers your previous layout and can restore it.
- **Row height:** Compact (32px) and Cozy (38px) rows, next to Yahoo's 44px. Scrolling and loading keep working because the list is zoomed rather than resized.
- **Classic bold** unread style: strong black unread rows with a clear dot, and read rows that recede. This is the new default. The tinted style is now called Highlight.
- Clearer folder names, with unread counts that stand out.
- A line where today's messages end, sender addresses in the list, and an email text size setting.
- Middle-click opens an inbox message in a background tab.
- Themes: Ocean, Forest, Rose, and High contrast.
- Hides "Go ad-free", "Give feedback", the Home link, category labels on rows, and Yahoo's affiliate "Visit site" button in emails.
- Firefox support, store packages (`scripts/package.mjs`), store images, and a privacy policy.

### Fixed
- Ad rules now use the names found in Yahoo Mail's own code. Five kinds of ad slot were missed before.
- Hide avatars could hide a message's subject in the one-line layout when its row contained an icon.
- The popup no longer points to a density setting that Yahoo doesn't have.

### Changed
- The toolbar icon shows a badge only while the extension is paused.
- Requires Chrome or Edge 128, or Firefox 140.

## [2.6.0] - 2027-01-02

### Changed
- **Before redesign** is now called **Classic**. Existing choices carry over.

### Removed
- The previous **Classic** look and its powder-blue colors, modeled on the 2001 design. Anyone using it gets the new **Classic**.

## [2.5.0] - 2027-01-02

### Added
- **Original light colors**: old looks now appear in their original light colors even when Yahoo is set to dark. It uses Yahoo's own light theme, affects only this view, and doesn't change the Yahoo setting. On by default, with a switch in the popup.
- Page backgrounds for each look: light gray for Before redesign, white for Classic and Basic.

### Fixed
- The popup's margin slider can no longer jump back to an older value while being dragged.
- Sidebar labels in Classic now have enough contrast against the blue background.

## [2.4.1] - 2027-01-02

### Fixed
- After the extension's files are updated, the popup now says that a reload is needed and offers a button for it. Before, it showed new looks that the still-running old version ignored.
- The popup says to open or refresh Yahoo Mail when the page in front isn't connected to the extension.

## [2.4.0] - 2027-01-02

### Added
- **Classic** look, modeled on the original Yahoo Mail as of 2001: powder-blue sidebar and tab bar, and blue underlined subjects.
- **Basic** look, modeled on Basic Mail as of 2013: white page, one solid purple bar, and plain rows.
- **Colors** choice for custom looks: Yahoo's own, 2017, Classic, or Basic, each with light and dark versions.
- **Blue subject links** switch for custom looks.
- The popup explains which Yahoo settings give one-line rows when Classic or Basic is selected.

### Changed
- The v2.3.0 "Classic purple and blue" switch is now the **2017** choice under Colors; existing choices carry over.

## [2.3.0] - 2027-01-02

### Added
- **Look** setting: **Modern** (unchanged default), **Before redesign** (modeled on the 2017–2024 desktop design), and **Custom**, with five independent switches: square panels, lines between messages, checkboxes instead of avatars, classic purple and blue, and classic font.
- Backup selectors for every part of the page the extension styles, kept in one file (`parts.js`), so one renamed Yahoo attribute no longer breaks a feature.
- **Page check** in the popup that says when a part needed a backup selector or can't be found. It runs on the page and sends nothing anywhere.
- Tests that rename every main marker at once and verify that all features keep working.

### Fixed
- Hovering a read row no longer risks marking it unread when Yahoo reveals its "mark as unread" button.
- Dark-theme contrast is now checked against Yahoo's actual list background. Read-row previews fell below WCAG AA on hover.
- Yahoo's hover actions now blend into highlighted rows.

### Changed
- The mock inbox used by the tests now mirrors the live page's structure, sizes, and dark colors.
- Updating from v2.0.0 carries the old flat list over to an equivalent custom look.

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
