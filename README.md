# Money Tracker

A spending tracker you can read without reading. The month's money is water in a glass tank. It starts full and drains as you spend, and a rubber band on the glass marks where the level should be today.

It installs to a phone's home screen from the browser and works offline.

## How it works

- **Discretionary** spending drains the tank.
- **Essentials** have no limit. They are added up separately and never touch the tank.
- **Coins** at the bottom are the part meant to be left over for savings.
- **Safe to spend today** is the money left above the coins, divided by the days left, counting today.

| Water | Word | Meaning |
| --- | --- | --- |
| Blue | On track | At least a day's money above the line, or 5% above if that is less |
| Amber | Close to the line | Within about 5% of it |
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
