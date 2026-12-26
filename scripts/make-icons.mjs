// Draws the app icons. Run with: node scripts/make-icons.mjs
import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'

const font = readFileSync('node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2').toString('base64')
// The headline from the app: a dollar sign standing half in the block and half out of it.
const page = (size, zoom) => `<style>
  @font-face { font-family: A; src: url(data:font/woff2;base64,${font}); font-weight: 100 900 }
  body { margin: 0 }
  .i { position: relative; width: 512px; height: 512px; overflow: hidden; zoom: ${size / 512}; background: radial-gradient(120% 80% at 50% -5%, #3a4149, #1c1f24 55%, #121417) }
  .f { position: absolute; inset: 50.5% 0 0; background: linear-gradient(#46e59a, #0fa463); box-shadow: inset 0 7px 0 #ffffff80 }
  .s { position: absolute; inset: 0; display: grid; place-items: center; font: 850 ${400 * zoom}px/1 A; letter-spacing: -.03em; padding-bottom: ${6 * zoom}px }
  .a { color: #f6f8f7; filter: drop-shadow(0 8px 14px #0008) } .b { color: #08110c; clip-path: inset(50.5% 0 0 0) }
</style><div class="i"><div class="s a">$</div><div class="f"></div><div class="s b">$</div></div>`

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
const tab = await browser.newPage()
for (const [file, size, zoom] of [['apple-touch-icon.png', 180, 1], ['icon-192.png', 192, 1], ['icon-512.png', 512, 1], ['icon-maskable-512.png', 512, 0.8]]) {
  await tab.setViewportSize({ width: size, height: size })
  await tab.setContent(page(size, zoom))
  await tab.evaluate(() => document.fonts.ready)
  await tab.screenshot({ path: `public/${file}` })
}
await browser.close()
