/*
 * Where to find each piece of Yahoo Mail the extension touches.
 *
 * Every part lists its main selector first, then independent backups, so that
 * one renamed attribute does not break a feature. content.js marks whatever it
 * finds with data-ymc-part="<name>", and classic-ui.css styles only that mark.
 * When Yahoo changes its page, this is the file to update.
 */
(function (scope) {
  "use strict";

  scope.YMC_PARTS = Object.freeze({
    "right-rail": {
      label: "Right rail",
      selectors: [
        '[data-test-id="novation-right-rail"]',
        "section:has(#right-rail-container)",
        '#mail-app-component-container > section:has([role="tablist"])',
      ],
    },
    "left-rail": {
      label: "Left sidebar",
      selectors: [
        '[data-test-id="novation-left-rail"]',
        "#novation-left-rail",
        "#mail-app-component-container > nav",
      ],
    },
    header: {
      label: "Top bar",
      selectors: [
        '[data-test-id="novation-ybar-header"]',
        "#norrin-ybar-header",
        "header:has(#ybar)",
      ],
    },
    page: {
      label: "Page background",
      selectors: [
        'div:has(> [data-test-id="novation-left-rail"])',
        "#mail-app-component-container",
      ],
    },
    panel: {
      label: "Main panel",
      selectors: [
        '[data-test-id="novation-main-content"]',
        "div:has(> #mail-reader-container)",
        'div:has(> [role="main"])',
      ],
    },
    reader: {
      label: "Message area",
      selectors: [
        '[data-test-id="mail-reader-container"]',
        "#mail-reader-container",
        '[role="main"]',
      ],
    },
    toolbar: {
      label: "List toolbar",
      selectors: [
        '[data-test-id="message-list-toolbar"]',
        "div:has(> div > #inbox-category-tab-list)",
      ],
    },
    list: {
      label: "Message list",
      selectors: [
        '[data-test-id="virtual-list"]',
        'div:has(> ul[role="list"] > li > [role="link"])',
      ],
    },
    row: {
      label: "Message rows",
      many: true,
      selectors: [
        '[data-test-id^="message-list-item"]',
        '[role="link"]:has([id^="email-subject-"])',
      ],
    },
  });
})(globalThis);
