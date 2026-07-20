# Auto Refresh Scheduler

Auto Refresh Scheduler is a Chrome and Microsoft Edge extension that refreshes the current tab at a chosen time or after a countdown. It can also click matching page elements after the page has fully loaded.

## Features

- Schedule a one-time page reload by date, hour, minute, and second.
- Start a countdown using hours, minutes, and seconds.
- Repeat countdown refreshes with loop mode.
- Optionally click every matching element after `window.load`.
- Set a custom click delay in milliseconds after reload.
- Accepts CSS selectors, ids, classes, raw id names, raw class names, or case-insensitive inner text contains matching.
- Inner text matching clicks the nearest clickable parent when the matched text is inside a nested element.
- Logs a console error when the configured element cannot be found.

## Install for testing

1. Open `chrome://extensions` or `edge://extensions`.
2. Enable Developer mode.
3. Choose `Load unpacked`.
4. Select this folder: `C:\Users\stark\Documents\Auto Refresh Page`.

## Store description

Use the text in `store-description.md` when submitting to the Chrome Web Store or Microsoft Edge Add-ons.
