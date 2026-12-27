# Money Tracker

A spending tracker you can read without reading. The month's money is a pile with one sheet for each day. Spending takes sheets off the top, and the dates run down the side, so the pile and the calendar can be compared at a glance: if the pile still reaches Today, the month is on track.

It installs to a phone's home screen from the browser and works offline. Dark by default, with light mode in Budgets.

## How it works

- The top sheet gets narrower as it is used, so even a small purchase takes a visible bite.
- **Types** deals the same sheets into one pile per kind of spending. **Days** stands them up as what was left each day.
- **Discretionary** spending comes off the pile. **Essentials** have no limit and never touch it. **Savings** sit underneath.
- **Safe today** is what was left this morning above savings, shared over the days left, minus what today has already used.

| Color | Words | Meaning |
| --- | --- | --- |
| Green | On track | At least a day's money ahead of the date, or 5% if that is less |
| Yellow | Even with today | Within about 5% of it |
| Red | Behind today | More than 5% behind, with how many quiet days catch up |

## Card purchases

One button reads two kinds of files, and works out which it was given:

- the CSV a bank's website exports
- a plain text list kept by an iPhone Shortcuts automation, one Apple Pay tap per line: `Store | $12.50 | date`

Nothing is saved until the preview is accepted, and the last import can be undone. Card payments are never counted. The same purchase from two sources is joined into one, identical rows are counted instead of thrown away, and an amount that is close but not equal (a tip) is asked about. New places are sorted once by hand and remembered on the phone.

The account number column is never read.

## Privacy

- Everything is stored on the phone, in the browser's own database (IndexedDB). There is no server, login, analytics or ads.
- The page tells the browser to block connections to any other website, so a mistake in the code can't send data out.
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
