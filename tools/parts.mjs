// Reads the park exactly as Rahul exported it from Blender (Portfolio_Showcaser.glb) and hands back its parts in
// world units: one part for each material of each object, with what it is.
//
// Nothing here changes a shape. The parts are only told apart and named.
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'

// what each (object, material) of the file is
export const ROLES = {
  'Floor/Material.009': 'sand', // the raised, paved ground
  'Floor/Material.010': 'lawn', // the sunken lawns, which is where one walks
  'Ground/Material.002': 'canopy', // the big trees' leaves
  'Ground/Material.003': 'bough', // the big trees' trunks and branches
  'Ground/Trunk': 'twig', // the hedge plants' stems
  'Ground/Tree Leaves': 'hedge',
  'Ground/Darker Tree Leaves': 'hedgeDark',
  'Ground/Flower Center': 'flowerHeart',
  'Ground/Petal': 'petalRed',
  'Ground/Petal.001': 'petalBlue',
  'Ground/Stem': 'stem',
  'Ground/Rock': 'rock',
  'Ground/Material.004': 'tuft', // small clumps of grass
  'Ground/Material.005': 'signWood',
  'Ground/Text': 'lettering',
  'Ground/Material.006': 'statue',
  'Ground/Material.007': 'water',
  'Ground/Material.008': 'basin',
}

const apply = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]]
const turn = (m, v) => {
  const x = m[0] * v[0] + m[4] * v[1] + m[8] * v[2], y = m[1] * v[0] + m[5] * v[1] + m[9] * v[2], z = m[2] * v[0] + m[6] * v[1] + m[10] * v[2]
  const l = Math.hypot(x, y, z) || 1
  return [x / l, y / l, z / l]
}
// normals turn by the inverse transpose; every object here is scaled along its own axes only, so that is the
// rotation with each axis divided by its scale twice
function normalMatrix(m) {
  const sx = Math.hypot(m[0], m[1], m[2]), sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10])
  const out = m.slice()
  for (let i = 0; i < 3; i++) { out[i] /= sx * sx; out[4 + i] /= sy * sy; out[8 + i] /= sz * sz }
  return out
}

/** One part: positions and normals in world units, triangle corners, and (for the pictures) texture coordinates. */
function read(prim, world) {
  const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), uv = prim.getAttribute('TEXCOORD_0'), idx = prim.getIndices()
  const n = pos.getCount()
  const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), uvs = uv ? new Float32Array(n * 2) : null
  const nm = normalMatrix(world)
  const v = [0, 0, 0]
  for (let i = 0; i < n; i++) {
    positions.set(apply(world, pos.getElement(i, v)), i * 3)
    normals.set(turn(nm, nor.getElement(i, v)), i * 3)
    if (uvs) uvs.set(uv.getElement(i, [0, 0]), i * 2)
  }
  const index = idx ? Uint32Array.from(idx.getArray()) : Uint32Array.from({ length: n }, (_, i) => i)
  return { positions, normals, uvs, index }
}

export async function readPark(file) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const doc = await io.read(file)
  const parts = {}, frames = [], character = { parts: [] }
  let collider = null
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    const name = node.getName()
    const world = node.getWorldMatrix()
    for (const prim of mesh.listPrimitives()) {
      const material = prim.getMaterial()
      const mname = material ? material.getName() : '(none)'
      const colour = material ? material.getBaseColorFactor().slice(0, 3) : [1, 1, 1]
      const part = { ...read(prim, world), colour, material: mname, object: name }
      if (name === 'Ground_Collider') collider = part
      else if (name === 'Character') character.parts.push(part)
      else if (name.startsWith('Project')) {
        let frame = frames.find((f) => f.object === name)
        if (!frame) frames.push((frame = { object: name, at: node.getTranslation() }))
        if (mname === 'Frame') frame.wood = part
        else frame.picture = part
      } else {
        const role = ROLES[`${name}/${mname}`]
        if (!role) throw new Error(`a part of the park that is not known: ${name}/${mname}`)
        parts[role] = { ...part, role }
      }
    }
    if (name === 'Character') { character.at = node.getTranslation(); character.rotation = node.getRotation() }
  }
  frames.sort((a, b) => a.object.localeCompare(b.object))
  return { parts, frames, character, collider, doc }
}

/** The separate pieces of a part (triangles that share corners), each with its box. */
export function pieces(part) {
  const { positions: p, index } = part
  const n = p.length / 3
  const key = new Map(), id = new Int32Array(n)
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(p[i * 3] * 50)},${Math.round(p[i * 3 + 1] * 50)},${Math.round(p[i * 3 + 2] * 50)}`
    if (!key.has(k)) key.set(k, key.size)
    id[i] = key.get(k)
  }
  const parent = Int32Array.from({ length: key.size }, (_, i) => i)
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a] } return a }
  const tris = index.length / 3
  for (let t = 0; t < tris; t++) {
    const a = find(id[index[t * 3]])
    parent[find(id[index[t * 3 + 1]])] = a
    parent[find(id[index[t * 3 + 2]])] = a
  }
  const found = new Map()
  for (let t = 0; t < tris; t++) {
    const r = find(id[index[t * 3]])
    let piece = found.get(r)
    if (!piece) found.set(r, (piece = { triangles: [], min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] }))
    piece.triangles.push(t)
    for (let c = 0; c < 3; c++) {
      const i = index[t * 3 + c]
      for (let k = 0; k < 3; k++) { piece.min[k] = Math.min(piece.min[k], p[i * 3 + k]); piece.max[k] = Math.max(piece.max[k], p[i * 3 + k]) }
    }
  }
  return [...found.values()]
}

/** A part without some of its triangles. `keep(triangle number, centre)` says which stay. */
export function without(part, keep) {
  const { positions: p, index } = part
  const kept = []
  for (let t = 0; t < index.length / 3; t++) {
    const [a, b, c] = [index[t * 3], index[t * 3 + 1], index[t * 3 + 2]]
    const centre = [0, 1, 2].map((k) => (p[a * 3 + k] + p[b * 3 + k] + p[c * 3 + k]) / 3)
    if (keep(t, centre)) kept.push(a, b, c)
  }
  // drop the corners nothing uses any more
  const map = new Map()
  const positions = [], normals = [], uvs = []
  const index2 = kept.map((i) => {
    if (!map.has(i)) {
      map.set(i, map.size)
      positions.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])
      normals.push(part.normals[i * 3], part.normals[i * 3 + 1], part.normals[i * 3 + 2])
      if (part.uvs) uvs.push(part.uvs[i * 2], part.uvs[i * 2 + 1])
    }
    return map.get(i)
  })
  return { ...part, positions: Float32Array.from(positions), normals: Float32Array.from(normals), uvs: part.uvs ? Float32Array.from(uvs) : null, index: Uint32Array.from(index2) }
}

export const box = (part) => {
  const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9]
  for (let i = 0; i < part.positions.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], part.positions[i + k]); max[k] = Math.max(max[k], part.positions[i + k]) }
  return { min, max }
}
