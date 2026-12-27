# Money Tracker

A spending tracker you can read without reading. The month's money is a pile with one sheet for each day. Spending takes sheets off the top, and the dates run down the side, so the pile and the calendar can be compared at a glance: if the pile still reaches Today, the month is on track.

It installs to a phone's home screen from the browser and works offline. Dark by default, with light mode in Budgets.

## How it works

- The top sheet gets narrower as it is used, so even a small purchase takes a visible bite.
- **Spending** tips the pile over into a strip, gray for spent and green for left, with every purchase sorted into its kind underneath. **Days** stands the sheets up as what was left each day.
- It can be set up early and told to wait for the 1st. Until then a purchase only proves the connection works.
- Purchases sort themselves, by the store's name or by the words in it. Moving one teaches the app where that place goes.
- **Discretionary** spending comes off the pile. **Essentials** have no limit and never touch it. **Savings** sit underneath.
- **Safe today** is what was left this morning above savings, shared over the days left, minus what today has already used.

| Color | Words | Meaning |
| --- | --- | --- |
| Green | On track | At least a day's money ahead of the date, or 5% if that is less |
| Yellow | Even with today | Within about 5% of it |
| Red | Behind today | More than 5% behind, with how many quiet days catch up |

## Card purchases

**Live.** An iPhone Shortcuts automation hears each Apple Pay tap, or on iOS 27 the purchase alerts from a bank's own app, and hands the store and amount to a [relay](relay). The relay pings the phone, the app takes the purchase off the limit, and the ping says what's left. The same purchase heard twice, typed in by hand, or found later in a bank file is counted once. Setup is in the app under Card purchases.

A relay is needed because iPhones give Shortcuts no way to hand anything to a web app directly. Each person makes their own, on their own free Cloudflare account.

**From a file.** One button reads the CSV a bank's website exports, or a plain text list with one purchase per line: `Store | $12.50 | date`

Nothing is saved until the preview is accepted, and the last import can be undone. Card payments are never counted. The same purchase from two sources is joined into one, identical rows are counted instead of thrown away, and an amount that is close but not equal (a tip) is asked about. Places the app can't work out are sorted once by hand and remembered on the phone.

The account number column is never read.

## Privacy

- Everything is stored on the phone, in the browser's own database (IndexedDB). There is no login, analytics or ads.
- Until a relay is connected, the app contacts nothing at all.
- A relay sees a store and an amount as they pass through. It locks them with a key only the phone has before writing anything down, and deletes them once the app has them, or after 45 days. It has no logs. The app never sends purchases to it, only picks them up.
- The page tells the browser to block connections to anything except `workers.dev`, where relays live.
- No real amounts belong in this repo. Examples and tests use made up numbers, and `.gitignore` blocks bank exports and backups.

## Work on it

```
npm install
npm run dev      # try it on a computer
npm test         # money, date and storage checks
npm run build
npm ci --prefix relay
npm run e2e      # taps through the built app in a real browser, with a real relay running beside it
```

Pushing to `main` runs the tests and publishes to GitHub Pages. The address path is set by `base` in `vite.config.ts` and has to match the repo name.
