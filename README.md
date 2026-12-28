# Money Tracker

A spending tracker you can read without reading. The month's money is a pile with one sheet for each day. Spending takes sheets off the top, and the dates run down the side, so the pile and the calendar can be compared at a glance: if the pile still reaches Today, the month is on track.

It installs to a phone's home screen from the browser and works offline. Dark by default, with light mode in Budgets.

## How it works

- The top sheet gets narrower as it is used, so even a small purchase takes a visible bite.
- **Spending** tips the pile over into a strip, gray for spent and green for left, with every purchase sorted into its kind underneath. **Days** stands the sheets up as what was left each day.
- It can be set up early and told to wait for the 1st. Until then a purchase only proves the list works.
- Purchases sort themselves, by the store's name or by the words in it. Moving one teaches the app where that place goes.
- **Discretionary** spending comes off the pile. **Essentials** have no limit and never touch it. **Savings** sit underneath.
- **Safe today** is what was left this morning above savings, shared over the days left, minus what today has already used.

| Color | Words | Meaning |
| --- | --- | --- |
| Green | On track | At least a day's money ahead of the date, or 5% if that is less |
| Yellow | Even with today | Within about 5% of it |
| Red | Behind today | More than 5% behind, with how many quiet days catch up |

## Card purchases

**The Apple Pay list.** An iPhone Shortcuts automation writes each Apple Pay purchase into a text file in the person's own iCloud Drive. On iOS 27 it listens to Wallet's notifications, which covers Apple Pay in shops and online: the notification's words, then `| date`. On older versions it listens to taps: `Store | $12.50 | date`. Both can share one list, and a purchase heard both ways counts once. The app loads the list from the + button and adds what's new. Setup steps are in the app under Card purchases.

**The bank file.** Apple Pay isn't everything: the plastic card and typed in card numbers never reach the phone. Those go in by hand, or from the CSV a bank's website exports, which is optional. It is always shown before it's saved, it says what the list missed, and the last import can be undone.

The same purchase typed in, tapped, heard from an alert and found in the bank file is counted once. Card payments are never counted, identical rows are counted instead of thrown away, and an amount that is close but not equal (a tip) is asked about. Places the app can't work out are sorted once by hand and remembered on the phone.

The account number column is never read.

## Privacy

- Everything is stored on the phone, in the browser's own database (IndexedDB). There is no server, login, analytics or ads.
- The page tells the browser to block connections to any other website, so a mistake in the code can't send data out.
- The Apple Pay list is written by the iPhone itself, into the person's own iCloud Drive. Nobody else sees it.
- No real amounts belong in this repo. Examples and tests use made up numbers, and `.gitignore` blocks bank exports and backups.

## Work on it

```
npm install
npm run dev      # try it on a computer
npm test         # money, date and storage checks
npm run build
npm run e2e      # taps through the built app in a real browser
```

Pushing to `main` runs the tests and publishes to GitHub Pages. The address path is set by `base` in `vite.config.ts` and has to match the repo name.
