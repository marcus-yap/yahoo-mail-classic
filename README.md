<div align="center">
  <img src="icons/icon128.png" alt="" width="72" height="72" />
  <h1>Classic Look for Yahoo Mail</h1>
  <p>The one-line inbox, clear unread mail, and full folder list you miss, in the new Yahoo Mail.</p>
  <p>
    <a href="https://github.com/marcus-yap/yahoo-mail-classic/actions/workflows/ci.yml"><img src="https://github.com/marcus-yap/yahoo-mail-classic/actions/workflows/ci.yml/badge.svg" alt="Tests" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-64748B" alt="MIT License" /></a>
  </p>
  <p><em>Unofficial. Not made by or affiliated with Yahoo.</em></p>
</div>

![A one-line inbox with unread messages in bold, a full folder list, and the extension's popup](store/1-classic-inbox.png)

## What it fixes

| Complaint about the new Yahoo Mail | What this does |
| --- | --- |
| There's no way back to the old layout | **Set up classic layout** switches on Yahoo's own one-line list and full folder sidebar in one click. **Restore previous layout** undoes it. |
| I only see a few emails at a time | Compact rows fit about a third more than Yahoo's own one-line list. |
| I can't tell read from unread | Unread rows are bold and bright, with a clear dot. Read rows recede. |
| I can't find my folders | Folder names are always visible and darker, and unread counts stand out. |
| Sender pictures cover the checkboxes | Checkboxes are always visible. Pictures are hidden. |
| It hurts my eyes, and there are no themes | Seven themes in light and dark, all checked for contrast, and an email text size setting. |
| I can't see who really sent it | Optional sender addresses right in the list. |
| Today and yesterday run together | A line marks where today's messages end. |
| Middle-click doesn't open a new tab | In the inbox, it does now. |

Everything can be switched off on its own. `Alt+Shift+Y` turns the whole extension off and on.

It changes only layout and appearance, and doesn't block or hide ads. It can't bring back features that Yahoo removed, such as Notepad, or fix problems with sending, spam filtering, or accounts.

## Install

Store listings are on the way. Until then:

1. Download or clone this repository.
2. Open `edge://extensions` or `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and select the folder.
4. Open Yahoo Mail and choose **Set up** when asked, or use the extension's popup.

**Firefox:** run `node scripts/package.mjs`, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `dist/firefox.zip`.

**Updating:** after getting a new version, open the popup and choose **Reload now**, then refresh Yahoo Mail.

## Privacy

It collects nothing, sends nothing, and runs only on `mail.yahoo.com`. Your choices stay in your browser. See the [privacy policy](PRIVACY.md).

## Light on your browser

It runs only on Yahoo Mail, so other sites are untouched. Rows are labeled once as they appear, and a test fails if scrolling gets noticeably slower. While switched off, it does no work.

## Built to survive Yahoo's updates

- **Backups:** `parts.js` lists several independent ways to find each part of the page. If Yahoo renames one, the next takes over. If all fail, you simply see Yahoo's own design.
- **It tells you:** the popup's page check names any part it can't find.
- **No generated class names:** styles rely on roles, ids, and test hooks. `scripts/validate.mjs` rejects anything else.
- **Uses Yahoo's own features:** the layout, sidebar, and light theme are all Yahoo's, switched on rather than imitated.

## Development

No dependencies and no build step. You need Node.js 22 or newer, and Chrome or Edge.

```bash
node scripts/validate.mjs      # Files, popup, selectors, and contrast
node --test                    # Tests in a real browser, on a mock inbox
node scripts/package.mjs       # dist/chrome-edge.zip and dist/firefox.zip
node scripts/screenshots.mjs   # Images in store/
```

Set `BROWSER_PATH` to choose a browser. On a computer with little free memory, add `--test-concurrency=1`. The tests never touch a real mailbox. Firefox is tested on GitHub with `scripts/firefox-check.mjs`.

| File | Purpose |
| --- | --- |
| `config.js` | Settings, looks, and validation, shared by everything |
| `parts.js` | Where to find each part of Yahoo's page, with backups |
| `content.js` | Marks page parts, unread rows, and the theme |
| `setup.js` | One-click classic layout and undo |
| `classic-ui.css` | All styling |
| `background.js` | Keyboard shortcut and paused badge |
| `popup.html`, `.css`, `.js` | The popup |

## License

[MIT](LICENSE)
