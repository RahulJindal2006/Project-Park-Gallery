import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vite'

// A picture for when the page's address is shared has to be given with its whole address. Vercel says at build time
// where the site lives; built anywhere else, the address stays as written (from the site's own root).
function wholeAddress() {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL
  return { name: 'whole-address', transformIndexHtml: (html) => html.replaceAll('%SITE%', host ? `https://${host}` : '') }
}

// The park's four files (public/park) are made together and only make sense together. The page asks for them with
// a short mark of what is in them, so a browser never pairs an old model with a new map of where one can walk.
function parkMark() {
  const folder = join(import.meta.dirname, 'public', 'park')
  const hash = createHash('sha256')
  for (const name of readdirSync(folder).sort()) hash.update(name).update(readFileSync(join(folder, name)))
  return hash.digest('hex').slice(0, 10)
}

export default defineConfig({
  plugins: [wholeAddress()],
  define: { __PARK__: JSON.stringify(parkMark()) },
  // the 3D code (three.js) is one piece of about 690 kB, fetched apart from the page itself and after it
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
})
