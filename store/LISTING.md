# Store listing

Copy these into the Chrome Web Store, Microsoft Edge Add-ons, and Firefox Add-ons. Build the packages first with `node scripts/package.mjs`.

| Store | Package | Where |
| --- | --- | --- |
| Microsoft Edge | `dist/chrome-edge.zip` | <https://partner.microsoft.com/dashboard/microsoftedge> |
| Chrome | `dist/chrome-edge.zip` | <https://chrome.google.com/webstore/devconsole> |
| Firefox | `dist/firefox.zip` | <https://addons.mozilla.org/developers/> |

## Name

Yahoo Mail Classic Look

If a store or Yahoo objects to the name, use **Classic Look for Yahoo Mail** or **Classic Inbox Look**. Change `name` in `manifest.json` and the heading in `popup.html`.

## Short description

Unofficial. Brings a one-line inbox, clear unread mail, and the full folder list to the new Yahoo Mail. One click, easy to undo.

## Full description

Miss the old Yahoo Mail? This brings back how it worked, inside the new one.

ONE CLICK, AND ONE CLICK BACK
Set up classic layout gives you one line per email and the full folder list. Restore previous layout puts everything back.

SEE MORE EMAILS
Compact rows fit more messages on screen, with text at its normal size.

KNOW WHAT'S UNREAD
Unread emails are bold and bright. Read ones recede. Unread counts stand out next to your folders.

LESS IN THE WAY
Close the side panel, and drop the category label from every row. Your emails stay exactly as they were sent.

MAKE IT YOURS
- Classic, Basic and Modern looks, or mix your own
- Seven themes in light and dark, all checked for contrast
- Email text size
- Sender addresses in the list, to help spot fakes
- A line between today's emails and earlier ones
- Middle-click to open an inbox email in a new tab
- Alt+Shift+Y turns it all off and on

PRIVATE
Collects nothing and sends nothing. Runs only on mail.yahoo.com. Open source.

It changes only layout and appearance. It doesn't block ads, and it can't bring back features Yahoo has removed. This is an independent project, not made by or affiliated with Yahoo. Yahoo is a trademark of its owner.

## Details

- **Category:** Productivity (Firefox: Appearance)
- **Language:** English
- **Website:** <https://github.com/marcus-yap/yahoo-mail-classic>
- **Support:** <https://github.com/marcus-yap/yahoo-mail-classic/issues>
- **Privacy policy:** <https://github.com/marcus-yap/yahoo-mail-classic/blob/main/PRIVACY.md>
- **License (Firefox):** MIT

## Images

- Logo: `logo-300x300.png` (Edge), `../icons/icon128.png` (Chrome)
- Screenshots, 1280x800: `1-classic-inbox.png`, `2-before-after.png`, `3-themes.png`, `4-dark.png`
- Small promotional tile: `promo-440x280.png`

The screenshots show the real extension on a mock inbox with made-up messages.

## Privacy and permission answers

- **Single purpose:** Change the appearance and layout of Yahoo Mail.
- **storage:** Saves the user's display choices, and their previous Yahoo layout so it can be restored.
- **Access to mail.yahoo.com:** Needed to restyle the page. The extension runs nowhere else.
- **Remote code:** No.
- **Data collected:** None. Tick nothing in the data-use lists, and confirm the three certifications.

## Notes for reviewers

The extension only affects `https://mail.yahoo.com` after signing in to Yahoo Mail. No build step or minification: the package contains the source files as they are in the repository. To see it without an account, follow "Development" in the README, which runs it on a mock inbox.
