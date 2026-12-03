// Makes the files the site loads from the park as Rahul exported it from Blender.
//
//   node pipeline.mjs Portfolio_Showcaser.glb OUT_DIR
//
// It writes:
//   park.glb        the same shapes, each kind of thing as its own mesh, with how shaded each corner is (_AO)
//                   and a number that differs from one bush, leaf block or flower to the next (_V)
//   ground.webp     how shaded the ground is, seen from above (soft shade under trees, hedges, frames)
//   walk.png        where one can walk (how far each square is from the nearest thing in the way)
//   park.json       sizes and places the site needs
//
// No shape of his is changed. Three things are done to the file: the lettering that named the old projects is left
// out (the site sets the names itself, in the same block letters), his frame is copied for the projects that had
// none, and soft shade is worked out by casting rays.
import { Document, NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { meshopt } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import * as THREE from 'three'
import sharp from 'sharp'
import { mkdirSync, writeFileSync } from 'node:fs'
import { readPark, pieces, without, box } from './parts.mjs'
import { survey, clearance, bvhOf, HALF, CELL, LAWN_Y } from './survey.mjs'
import { letters } from '../src/park/lettering.js'
import { FRAMES, SIGN, START } from '../src/park/layout.js'

const [file, outDir] = [process.argv[2], process.argv[3] || 'out']
mkdirSync(outDir, { recursive: true })
const t0 = performance.now()
const say = (...a) => console.log(`[${((performance.now() - t0) / 1000).toFixed(1).padStart(5)}s]`, ...a)

const park = await readPark(file)
const parts = park.parts

// ---- the lettering: only MAIN PARK stays (the names over the frames and PROJECTS (TOP 3) are set again by the site)
const before = pieces(parts.lettering).length
parts.lettering = without(parts.lettering, (t, c) => c[2] < 90)
say('lettering:', before, 'letters, kept', pieces(parts.lettering).length, '(MAIN PARK)')

// ---- his frame, as one shape that can be stood anywhere: taken from the middle one of his three
const his = park.frames[1]
const frame = { ...his.wood, role: 'frame' }
frame.positions = frame.positions.map((v, i) => (i % 3 === 0 ? v - his.at[0] : i % 3 === 2 ? v - his.at[2] : v))
const pb = box(his.picture)
const picture = { x0: pb.min[0] - his.at[0], x1: pb.max[0] - his.at[0], y0: pb.min[1], y1: pb.max[1], z: pb.min[2] - his.at[2] }
const fb = box(frame)
say('frame:', fb.min.map((v) => +v.toFixed(2)), '..', fb.max.map((v) => +v.toFixed(2)), '| picture', Object.values(picture).map((v) => +v.toFixed(2)))
const moved = (part, x, z) => ({ ...part, positions: part.positions.map((v, i) => (i % 3 === 0 ? v + x : i % 3 === 2 ? v + z : v)) })
const framesPlaced = FRAMES.map((f) => moved(frame, f.x, f.z))

// ---- the sign's new lettering, part of the park's own lettering from here on
const sign = letters(SIGN.text, { dot: 0.19, depth: 0.14, maxWidth: 9.6 })
const signPart = { positions: sign.positions.map((v, i) => v + [SIGN.x, SIGN.y, SIGN.z][i % 3]), normals: sign.normals, index: sign.index }
{
  const a = parts.lettering, nv = a.positions.length / 3
  parts.lettering = { ...a, positions: Float32Array.from([...a.positions, ...signPart.positions]), normals: Float32Array.from([...a.normals, ...signPart.normals]), index: Uint32Array.from([...a.index, ...Array.from(signPart.index, (i) => i + nv)]) }
}

// ---- soft shade. Everything solid, in one shape, to cast rays against.
const solid = [...Object.values(parts).filter((p) => p.role !== 'water'), ...framesPlaced]
const world = bvhOf(solid)
say('casting against', solid.reduce((n, p) => n + p.index.length / 3, 0), 'triangles')

const REACH = 16 // how far a ray looks for something in its way, in units (a hedge is 10 high)
const RAYS = 96
// directions over a half sphere, more of them near its pole (so each counts the same)
const DIRS = Array.from({ length: RAYS }, (_, i) => {
  const u = (i + 0.5) / RAYS, v = (i * 0.618033988749895) % 1
  const r = Math.sqrt(u), phi = 2 * Math.PI * v
  return [r * Math.cos(phi), r * Math.sin(phi), Math.sqrt(1 - u)]
})
const ray = new THREE.Ray()
const N = new THREE.Vector3(), T = new THREE.Vector3(), B = new THREE.Vector3()
let seed = 12345
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
/** How open the sky is at a point facing along `normal`: 1 nothing in the way, 0 shut in. */
function open(px, py, pz, nx, ny, nz, rays = RAYS, reach = REACH) {
  N.set(nx, ny, nz)
  T.set(Math.abs(nx) > 0.9 ? 0 : 1, Math.abs(nx) > 0.9 ? 1 : 0, 0).cross(N).normalize()
  B.crossVectors(N, T)
  const spin = rnd() * Math.PI * 2, cs = Math.cos(spin), sn = Math.sin(spin)
  let shut = 0
  const step = RAYS / rays
  for (let k = 0; k < rays; k++) {
    const d = DIRS[Math.floor(k * step)]
    const dx = d[0] * cs - d[1] * sn, dy = d[0] * sn + d[1] * cs
    ray.origin.set(px, py, pz)
    ray.direction.set(T.x * dx + B.x * dy + N.x * d[2], T.y * dx + B.y * dy + N.y * d[2], T.z * dx + B.z * dy + N.z * d[2])
    const hit = world.raycastFirst(ray, THREE.DoubleSide, 0, reach)
    if (hit) { const near = 1 - hit.distance / reach; shut += near * near }
  }
  return 1 - shut / rays
}

/** Shade for every corner of a part. Each corner is pulled a little toward the middle of its face first, so that a
 *  ray does not start exactly on the edge it shares with the next face. */
function shade(part) {
  const { positions: p, normals: n, index } = part
  const count = p.length / 3
  const sum = new Float32Array(count), uses = new Uint16Array(count)
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]]
    const cx = (p[a * 3] + p[b * 3] + p[c * 3]) / 3, cy = (p[a * 3 + 1] + p[b * 3 + 1] + p[c * 3 + 1]) / 3, cz = (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3
    for (const i of [a, b, c]) {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2]
      const nx = n[i * 3], ny = n[i * 3 + 1], nz = n[i * 3 + 2]
      const pull = 0.12
      sum[i] += open(x + (cx - x) * pull + nx * 0.04, y + (cy - y) * pull + ny * 0.04, z + (cz - z) * pull + nz * 0.04, nx, ny, nz, 48)
      uses[i]++
    }
  }
  const ao = new Float32Array(count)
  for (let i = 0; i < count; i++) ao[i] = uses[i] ? sum[i] / uses[i] : 1
  return ao
}

for (const part of Object.values(parts)) part.ao = shade(part)

// ---- a number for each separate piece (each leaf block, each flower), so the site can colour no two quite alike
for (const part of Object.values(parts)) {
  const v = new Float32Array(part.positions.length / 3)
  for (const piece of pieces(part)) {
    const value = rnd()
    for (const t of piece.triangles) for (let c = 0; c < 3; c++) v[part.index[t * 3 + c]] = value
  }
  part.vary = v
}
// the frame is shaded where his middle one stands, and the copies take the same shade
frame.ao = shade(moved(frame, his.at[0], his.at[2]))
say('corners shaded')

// ---- the ground from above. For each square of the picture: find the ground (paving or lawn) and see how open it is.
const SIZE = 1024
const SPAN = 2 * HALF
const groundOnly = bvhOf([parts.sand, parts.lawn, parts.basin, parts.water])
const down = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0))
const ground = new Float32Array(SIZE * SIZE)
for (let j = 0; j < SIZE; j++) {
  for (let i = 0; i < SIZE; i++) {
    const x = -HALF + ((i + 0.5) / SIZE) * SPAN, z = -HALF + ((j + 0.5) / SIZE) * SPAN
    down.origin.set(x, 60, z)
    const hit = groundOnly.raycastFirst(down, THREE.DoubleSide, 0, 100)
    ground[j * SIZE + i] = hit ? open(x, hit.point.y + 0.05, z, 0, 1, 0, 40, 22) : 1
  }
  if (j % 128 === 127) say('ground shade, row', j + 1, 'of', SIZE)
}
// a light blur takes the grain of the rays away
const blurred = await sharp(Buffer.from(Uint8Array.from(ground, (v) => Math.round(Math.max(0, Math.min(1, v)) * 255))), { raw: { width: SIZE, height: SIZE, channels: 1 } }).blur(1.1).webp({ quality: 90, effort: 6 }).toFile(`${outDir}/ground.webp`)
say('ground.webp', blurred.size, 'bytes')

// ---- where one can walk
const obstacles = [...Object.values(parts).filter((p) => !['lawn', 'canopy', 'water'].includes(p.role)), ...framesPlaced]
const { N: cells, lawn, blocked } = survey(parts, obstacles)
const free = new Uint8Array(cells * cells)
for (let i = 0; i < cells * cells; i++) free[i] = lawn[i] && !blocked[i] ? 1 : 0
const room = clearance(free, cells)
// stored as a grey picture: 0 = in the way, 255 = 12.75 units or more of room (1 step = 0.05 units)
await sharp(Buffer.from(Uint8Array.from(room, (v) => Math.min(255, Math.round(v * 20)))), { raw: { width: cells, height: cells, channels: 1 } }).png({ compressionLevel: 9 }).toFile(`${outDir}/walk.png`)
const startCell = Math.floor(START.z + HALF) * cells + Math.floor(START.x + HALF)
say('walk.png:', free.reduce((a, b) => a + b, 0), 'free squares; room at the start', room[startCell].toFixed(1), 'units')

// ---- the file
const doc = new Document()
const buffer = doc.createBuffer()
const scene = doc.createScene('park')
const add = (name, part, colour, extras) => {
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(Float32Array.from(part.positions)).setBuffer(buffer))
    .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(Float32Array.from(part.normals)).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(part.index.length > 65535 || part.positions.length / 3 > 65535 ? Uint32Array.from(part.index) : Uint16Array.from(part.index)).setBuffer(buffer))
    .setMaterial(doc.createMaterial(name).setBaseColorFactor([...colour, 1]).setRoughnessFactor(1).setMetallicFactor(0))
  const byte = (list) => doc.createAccessor().setType('SCALAR').setArray(Uint8Array.from(list, (v) => Math.round(Math.max(0, Math.min(1, v)) * 255))).setNormalized(true).setBuffer(buffer)
  if (part.ao) prim.setAttribute('_AO', byte(part.ao))
  if (part.vary) prim.setAttribute('_V', byte(part.vary))
  const node = doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim))
  if (extras) node.setExtras(extras)
  scene.addChild(node)
  return node
}
for (const [role, part] of Object.entries(parts)) add(role, part, part.colour)
add('frame', frame, his.wood.colour)
// the walker, standing at the middle of the park's floor and facing +z, in parts by colour
{
  const [cx, cz] = [park.character.at[0], park.character.at[2]]
  const names = { Skin: 'skin', 'Shirt-1': 'shirt', 'Shirt-2': 'shirtTrim', '(none)': 'belt', Shoes: 'shoes', Hair: 'hair', Eye: 'eye' }
  const group = doc.createNode('walker')
  scene.addChild(group)
  for (const part of park.character.parts) {
    // his figure looks along -x in the file; turned here to look along +z
    const positions = new Float32Array(part.positions.length), normals = new Float32Array(part.normals.length)
    for (let i = 0; i < positions.length; i += 3) {
      const x = part.positions[i] - cx, y = part.positions[i + 1] - LAWN_Y, z = part.positions[i + 2] - cz
      positions.set([z, y, -x], i)
      normals.set([part.normals[i + 2], part.normals[i + 1], -part.normals[i]], i)
    }
    const name = 'walker-' + names[part.material]
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(positions).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(normals).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint16Array.from(part.index)).setBuffer(buffer))
      .setMaterial(doc.createMaterial(name).setBaseColorFactor([...part.colour, 1]).setRoughnessFactor(1).setMetallicFactor(0))
    group.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)))
  }
}
// packed small: corners are stored in whole numbers on a fine grid (finer than a fiftieth of a unit) and squeezed
await MeshoptEncoder.ready
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }))
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
const glb = await io.writeBinary(doc)
writeFileSync(`${outDir}/park.glb`, glb)
say('park.glb', glb.byteLength, 'bytes')

const facts = {
  half: HALF, cell: CELL, lawnY: LAWN_Y, groundSize: SIZE,
  frame: { box: [fb.min, fb.max].map((a) => a.map((v) => +v.toFixed(3))), picture: Object.fromEntries(Object.entries(picture).map(([k, v]) => [k, +v.toFixed(3)])) },
  frames: FRAMES, sign: SIGN, start: START,
  counts: Object.fromEntries(Object.entries(parts).map(([role, part]) => [role, { triangles: part.index.length / 3, pieces: pieces(part).length }])),
  // where the big trees and the flowers stand, for the leaves that fall and the butterflies that visit
  trees: pieces(parts.bough).map((q) => [(q.min[0] + q.max[0]) / 2, (q.min[2] + q.max[2]) / 2, q.max[1]].map((v) => +v.toFixed(1))),
  flowers: pieces(parts.stem).map((q) => [(q.min[0] + q.max[0]) / 2, (q.min[2] + q.max[2]) / 2].map((v) => +v.toFixed(1))),
}
writeFileSync(`${outDir}/park.json`, JSON.stringify(facts, null, 1))
say('done')
