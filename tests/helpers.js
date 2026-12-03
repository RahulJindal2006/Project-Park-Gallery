// What the tests share: the walkable ground as the site loads it (public/park/walk.png), read with sharp.
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { makeGround } from '../src/park/ground.js'

export const facts = JSON.parse(readFileSync(new URL('../public/park/park.json', import.meta.url)))
export async function loadGround() {
  const { data, info } = await sharp(new URL('../public/park/walk.png', import.meta.url).pathname).raw().toBuffer({ resolveWithObject: true })
  const grey = new Uint8Array(info.width * info.height)
  for (let i = 0; i < grey.length; i++) grey[i] = data[i * info.channels]
  return makeGround({ size: info.width, data: grey }, facts)
}
/** Something that can stand in for the 3D figure: it only has to hold where it is put. */
export const figure = () => ({ position: { x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }) } }, scale: { x: 1, y: 1, z: 1, set(x, y, z) { Object.assign(this, { x, y, z }) } }, rotation: { x: 0, y: 0, order: 'XYZ' } })
