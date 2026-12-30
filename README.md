# Yahoo Mail Classic Enhancer (Edge / Chrome Extension)

A lightweight, low-maintenance Manifest V3 extension that restores a clean, high-contrast **Classic** look to modern Yahoo Mail (`mail.yahoo.com` & regional `*.mail.yahoo.com` subdomains).

## Features (All Individually Toggleable)

Click the toolbar icon to toggle any feature live (no page reload required):

- **Hide right rail + live margin slider (`0px`–`48px`, default `16px`)** — collapses `novation-right-rail` into a transparent edge spacer so the mail pane isn't flush against the right edge. Toggle off briefly whenever you need Yahoo's **Settings**, **Calendar**, or **Contacts** icons.
- **High-contrast unread vs. read rows** — adds a distinct background tint, left accent bar, and crisp bold sender/subject/date on unread mail, with muted read rows. Automatically adapts to **Light Mode** and **Dark Mode** by inspecting the actual rendered inbox background luminance.
- **Classic flat list & row dividers** — subtle `1px` inset row separators, flatter pane corners, and tabular-aligned dates.
- **Hide sender avatars** — removes circular brand logos/initials (`avatar-search-by-sender`) for classic text-only columns.
- **Hide ads, AI & upsells** — hides inline/sidebar ad slots, Taboola ad wrappers, Yahoo Scout / TLDR AI cards, and Yahoo Mail Plus upsells without touching links inside actual email bodies.
- **Compact chrome** — tightens row padding, unread-dot spacing, and left-sidebar items while preserving Yahoo's virtualized row heights.

## Built to Survive Yahoo Mail UI Updates

- **Zero obfuscated CSS class hashes:** Never references Yahoo's generated Atomic CSS class names (`fo_Z1Gyd3M`, `v_h`, etc.), which rotate across deploys.
- **Semantic & computed-style detection:** Uses stable `data-test-id` attributes, WAI-ARIA attributes, semantic `email-*` ID prefixes, and `getComputedStyle` visibility/luminance checks (with multi-signal fallbacks for unread detection).
- **Safe for React & virtualized scrolling:** Never calls `.remove()` on React DOM nodes and never overrides JS-managed virtualized row `height` values.
- **No flicker on load:** Injects CSS at `document_start` with negative-default attribute gates so rules apply before first paint.

## Install in Microsoft Edge

1. Open `edge://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this repository folder (`yahoo-mail-hide-right-rail`).
4. Refresh Yahoo Mail (and optionally set **Yahoo Settings → Density → Compact** for maximum visible rows).
