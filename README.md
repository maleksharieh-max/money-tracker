# Money Tracker

A spending tracker you can read without reading. The month's money is one solid block. It shrinks as you spend, a dashed line marks where it should be today, and its color says how the month is going.

It installs to a phone's home screen from the browser and works offline. Dark by default, with light mode in Budgets.

## How it works

- The dashboard is a set of tiles. Each one grows into its own screen when tapped.
- The big tile is the block. Open it and it splits into **types** of spending, then into **days**. It is always the same block, cut into one slice per day, so nothing ever jumps to an unrelated chart.
- **Discretionary** spending comes out of the block. **Essentials** have no limit and never touch it.
- **Safe to spend today** is what was left this morning above savings, shared over the days left, minus what today has already used.

| Color | Word | Meaning |
| --- | --- | --- |
| Green | On track | At least a day's money above the line, or 5% above if that is less |
| Yellow | Close to the line | Within about 5% of it |
| Red | Below the line | More than 5% under, with how many quiet days get back to it |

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
