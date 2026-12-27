# Money relay

Passes card purchases from an iPhone shortcut to [Money Tracker](https://github.com/maleksharieh-max/money-tracker) on the same phone, then forgets them.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/maleksharieh-max/money-tracker/tree/main/relay)

It runs on Cloudflare's free plan. There is nothing to configure: keep the suggested names, then type the address it gives you (it ends in `workers.dev`) into the app under Card purchases.

## What it can and can't see

- The store and amount pass through it for a moment. Long numbers, like card digits, are dropped.
- They are locked with a key only the phone has before anything is stored. The account owner can't read them either.
- They are deleted once the app picks them up, or after 45 days. Logging is off.
- The link in the shortcut can add purchases but not read them. Reading needs a second key that never leaves the app.
- It only ever sends to Apple's push service.
