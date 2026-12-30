# Yahoo Mail Right Rail Blocker (Edge Extension)

Hides the Yahoo Mail right sidebar (`section[data-test-id="novation-right-rail"]` / `#right-rail-container`) at `document_start` using CSS, collapsing it into a transparent `16px` right-edge spacer so the mail pane isn't flush against the edge of the window (and avoiding React DOM errors).

## Customize Margin Size

Edit `--ym-right-margin` at the top of `hide-right-rail.css` (default `16px`), then click **Reload** on the extension in `edge://extensions` and refresh Yahoo Mail.

## Install in Microsoft Edge

1. Open Microsoft Edge and go to `edge://extensions`.
2. Turn on **Developer mode** (toggle in the left sidebar or top bar).
3. Click **Load unpacked**.
4. Select this folder: `yahoo-mail-hide-right-rail`.
5. Refresh Yahoo Mail (`https://mail.yahoo.com`).

## Toggle Visibility

Click the extension icon in the Edge toolbar to switch between:

- **ON** (green badge): Right rail is hidden (default).
- **OFF** (gray badge): Right rail is temporarily shown — useful when you need Yahoo Mail's **Settings**, **Calendar**, or **Contacts** buttons inside that sidebar.
