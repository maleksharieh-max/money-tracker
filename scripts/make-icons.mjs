// Draws the app icons and the wall texture. Run with: node scripts/make-icons.mjs
import { chromium } from '@playwright/test'
import { writeFileSync } from 'node:fs'

const glass = (scale) => `
  <g transform="translate(256 262) scale(${scale}) translate(-256 -262)">
    <ellipse cx="276" cy="438" rx="176" ry="34" fill="#0a4a5c" opacity=".3"/>
    <path d="M112 104V404A144 34 0 0 0 400 404V104A144 34 0 0 1 112 104Z" fill="#fff" fill-opacity=".34"/>
    <ellipse cx="256" cy="104" rx="144" ry="34" fill="#fff" fill-opacity=".25"/>
    <path d="M126 206A130 30 0 0 0 386 206V392A130 30 0 0 1 126 392Z" fill="url(#w)"/>
    <ellipse cx="256" cy="206" rx="130" ry="30" fill="url(#t)"/>
    <path d="M112 104V404A144 34 0 0 0 400 404V104A144 34 0 0 1 112 104Z" fill="url(#r)"/>
    <path d="M108 286A148 35 0 0 0 404 286" fill="none" stroke="#fff" stroke-width="34"/>
    <path d="M108 286A148 35 0 0 0 404 286" fill="none" stroke="#0f2e38" stroke-width="20"/>
    <rect x="140" y="150" width="17" height="228" rx="8.5" fill="#fff" opacity=".62"/>
    <ellipse cx="256" cy="104" rx="144" ry="34" fill="none" stroke="#fff" stroke-width="13"/>
  </g>`
const svg = (scale, corner = 0) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="b" cx=".25" cy=".1" r="1.1"><stop offset="0" stop-color="#f3f7f7"/><stop offset=".55" stop-color="#d3e0e3"/><stop offset="1" stop-color="#a9bec4"/></radialGradient>
    <linearGradient id="w" x2="0" y2="1"><stop offset="0" stop-color="#3fb4bf"/><stop offset=".45" stop-color="#17879a"/><stop offset="1" stop-color="#0a4a5c"/></linearGradient>
    <linearGradient id="t"><stop offset="0" stop-color="#17879a"/><stop offset=".35" stop-color="#b5e6ea"/><stop offset="1" stop-color="#2a9dad"/></linearGradient>
    <linearGradient id="r"><stop offset="0" stop-color="#03181f" stop-opacity=".45"/><stop offset=".12" stop-color="#03181f" stop-opacity=".1"/><stop offset=".3" stop-color="#fff" stop-opacity=".18"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#03181f" stop-opacity=".45"/></linearGradient>
  </defs>
  <rect width="512" height="512" rx="${corner}" fill="url(#b)"/>${glass(scale)}</svg>`

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
const page = await browser.newPage()
async function shoot(file, size, markup) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${markup}`)
  await page.screenshot({ path: `public/${file}` })
}
await shoot('apple-touch-icon.png', 180, svg(1.02))
await shoot('icon-192.png', 192, svg(1.02))
await shoot('icon-512.png', 512, svg(1.02))
await shoot('icon-maskable-512.png', 512, svg(0.78))
writeFileSync('public/favicon.svg', svg(1.02, 112))

const grain = await page.evaluate(() => {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  const img = g.createImageData(128, 128)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255
    img.data.set([v, v, v, 34], i)
  }
  g.putImageData(img, 0, 0)
  return c.toDataURL().split(',')[1]
})
writeFileSync('public/grain.png', Buffer.from(grain, 'base64'))
await browser.close()
