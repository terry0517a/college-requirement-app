// Draws the site's icons and link-preview image once and writes them to src/app/.
// The results are committed; run this again only when the seal, name or tagline changes:
//   node scripts/make-icons.mjs
// Uses the fonts installed on this machine (made on macOS, Iowan Old Style). Check the images afterwards.
import { writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const out = new URL('../src/app/', import.meta.url)
const RED = '#c0391f'
const PAGE = '#faf8f2'
const INK = '#2e2b26'
const MUTED = '#615b50'
const LINE = '#d8d2c3'
const SERIF = `'Iowan Old Style', Georgia, serif`

const browser = await chromium.launch()

async function shoot(html, width, height) {
  const page = await browser.newPage({ viewport: { width, height } })
  await page.setContent(`<style>*{margin:0;box-sizing:border-box}body{width:${width}px;height:${height}px}</style>${html}`)
  const png = await page.screenshot({ omitBackground: true })
  await page.close()
  return png
}

/** `radius` and `glyph` are fractions of the size. Square corners are for icons the phone rounds itself. */
const seal = (size, { radius, glyph }) => `
  <div style="width:${size}px;height:${size}px;border-radius:${size * radius}px;background:${RED};color:${PAGE};
    display:flex;align-items:center;justify-content:center;font:700 ${size * glyph}px/1 ${SERIF}">U</div>`

const icon = (size, shape) => shoot(seal(size, shape), size, size)

/** An .ico file holding PNG images. */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = header.length
  images.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i
    header.writeUInt8(size, at)
    header.writeUInt8(size, at + 1)
    header.writeUInt16LE(1, at + 4)
    header.writeUInt16LE(32, at + 6)
    header.writeUInt32LE(png.length, at + 8)
    header.writeUInt32LE(offset, at + 12)
    offset += png.length
  })
  return Buffer.concat([header, ...images.map((i) => i.png)])
}

const tab = { radius: 0.2, glyph: 0.86 }
const phone = { radius: 0, glyph: 0.66 } // inside the safe zone of a maskable icon
const favicon = []
for (const size of [16, 32, 48]) favicon.push({ size, png: await icon(size, tab) })
await writeFile(new URL('favicon.ico', out), ico(favicon))
await writeFile(new URL('apple-icon.png', out), await icon(180, phone))
await writeFile(new URL('icon1.png', out), await icon(192, phone))
await writeFile(new URL('icon2.png', out), await icon(512, phone))

const preview = `
  <div style="width:1200px;height:630px;background:${PAGE};color:${INK};padding:0 96px;display:flex;flex-direction:column;justify-content:center">
    <div style="display:flex;align-items:center;gap:40px">
      ${seal(168, { radius: 0.16, glyph: 0.76 })}
      <div style="font:700 92px/1.15 ${SERIF}">University Finder</div>
    </div>
    <div style="border-top:2px solid ${LINE};margin-top:56px;padding-top:40px;font:500 42px/1.4 'PingFang TC','Noto Sans TC',sans-serif">
      台灣・美國大學錄取標準查詢
      <div style="font:400 34px/1.4 ${SERIF};color:${MUTED};margin-top:8px">Admission standards for universities in Taiwan and the US</div>
    </div>
  </div>`
await writeFile(new URL('opengraph-image.png', out), await shoot(preview, 1200, 630))
await browser.close()
