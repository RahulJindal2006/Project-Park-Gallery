// Takes the two pictures of the park that the site is served with, from the built site:
//
//   public/media/park.webp      the still picture the page opens with, until the 3D park has drawn over it
//   public/media/og-image.jpg   the picture shown when the page's address is shared
//
// Run it after anything that changes how the park looks:  npm run build && node tools/poster.mjs && npm run build
//
// It needs Playwright (npm install --no-save playwright), which is not among this project's dependencies because
// nothing else here uses it. On a machine with no graphics card, PARK_SOFTWARE=1 draws in software, slowly.
/* global document, window */ // (inside page.evaluate, which runs in the browser)
import { readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join, normalize } from 'node:path'
import sharp from 'sharp'

const root = join(import.meta.dirname, '..')
const dist = join(root, 'dist')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' }

// the built site, served from this process for as long as the pictures take
const server = createServer(async (request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://localhost').pathname))
  const file = join(dist, path === '/' ? 'index.html' : path)
  try {
    const body = await readFile(file)
    response.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' })
    response.end(body)
  } catch {
    response.writeHead(404)
    response.end()
  }
})
await new Promise((ready) => server.listen(0, '127.0.0.1', ready))
const base = `http://127.0.0.1:${server.address().port}`

const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch({ args: process.env.PARK_SOFTWARE ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [] })
async function open(address, width, height, scale = 1) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale })
  const page = await context.newPage()
  await page.goto(base + address)
  await page.waitForFunction('window.__ready === true', null, { timeout: 240000 })
  return page
}

// ---- 1. the still. ?poster shows the park alone on a clear ground. The still has to sit exactly where the 3D park
// will appear, so it is taken in a window of the very shape the page fits the park into.
let page = await open('/?debug&poster', 1200, 900)
const shape = await page.evaluate('window.__park.wideShape')
await page.context().close()
const width = 1000, height = Math.round(width / shape)
page = await open('/?debug&poster', width, height, 2)
await page.waitForTimeout(3000) // the pictures in the frames arrive a moment after the park
await page.evaluate(() => window.__park.pause()) // hold it still while its picture is taken
const still = await page.screenshot({ omitBackground: true }) // in ?poster the park's canvas is the whole window
await page.context().close()
const made = await sharp(still).webp({ quality: 86, alphaQuality: 92, effort: 6 }).toFile(join(root, 'public/media/park.webp'))
console.log(`park.webp      ${made.width} x ${made.height}, ${made.size} bytes`)

// the page says how big the still is, so the browser can leave room for it before it arrives
const index = join(root, 'index.html')
const html = await readFile(index, 'utf8')
const said = html.replace(/(id="poster"[^>]*?width=")\d+(" height=")\d+/, `$1${made.width}$2${made.height}`)
if (said === html && !html.includes(`width="${made.width}" height="${made.height}"`)) console.warn('index.html: could not find the still\'s width and height to update')
else if (said !== html) await writeFile(index, said)

// ---- 2. the picture for a shared address: the page's own first screen, without what can be pressed
page = await open('/?debug', 1200, 630)
await page.addStyleTag({
  content: `
  .bar, .tags, .status, .hud, .poster, .intro .actions, .intro .label, .list { display: none !important; }
  .page { height: 100vh !important; min-height: 0 !important; padding-top: 0 !important; }
  .stage, .words { top: 0 !important; }
  .title { font-size: 72px !important; letter-spacing: -0.04em !important; }
  .title .line { display: block !important; }
  .intro .lead { font-size: 22px !important; margin-top: 24px !important; }
  * { animation: none !important; transition: none !important; }`,
})
await page.evaluate(() => {
  document.querySelector('.intro .lead').textContent = "A small park modelled in Blender, with Rahul Jindal's projects hanging in its frames."
  window.dispatchEvent(new Event('resize'))
  window.__park.jump()
})
await page.waitForTimeout(2500)
await page.evaluate(() => window.__park.pause())
const card = await page.screenshot({ type: 'png' })
await page.context().close()
const og = await sharp(card).jpeg({ quality: 86, mozjpeg: true }).toFile(join(root, 'public/media/og-image.jpg'))
console.log(`og-image.jpg   ${og.width} x ${og.height}, ${og.size} bytes`)

await browser.close()
server.close()
console.log('Now build again, so the new pictures are in dist: npm run build')
