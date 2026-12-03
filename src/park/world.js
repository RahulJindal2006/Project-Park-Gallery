import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Group, LinearFilter, Mesh, MeshLambertMaterial, NoColorSpace, PlaneGeometry, SRGBColorSpace, ShadowMaterial, TextureLoader } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { BOARD } from './layout.js'
import { block, setName } from './lettering.js'
import { materialFor, plain, shared } from './materials.js'
import { COLOURS, LIGHT } from './palette.js'

// Builds the park from the files tools/pipeline.mjs made out of the Blender export.
//
// What is his: every shape in park.glb (the ground, the trees, hedges and flowers, the fountain, the rocks, the
// signs, the frame, the walker). What is added here: a plinth for the park to stand on, the picture and the name
// in each frame, and copies of his frame for the projects that had none.

export const PLINTH = { reach: 5, depth: 15 } // how far it shows beyond the park's edge, and how tall it is
const EDGE = 134.34 // half the park's width, from the file

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
// a short mark of what is in the park's files, set when the site is built (vite.config.js): asked for with it, the
// four files always come from the same making
const MARK = typeof __PARK__ === 'string' ? `?v=${__PARK__}` : ''
const pictures = new TextureLoader()

/** The numbers of a grey picture (0..255), read through a canvas. */
async function grey(url) {
  const image = await new Promise((done, fail) => {
    const img = new Image()
    img.onload = () => done(img)
    img.onerror = () => fail(new Error(`${url} did not load`))
    img.src = url
  })
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.drawImage(image, 0, 0)
  const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data
  const out = new Uint8Array(canvas.width * canvas.height)
  for (let i = 0; i < out.length; i++) out[i] = rgba[i * 4]
  return { size: canvas.width, data: out }
}

export async function loadPark(base, onProgress = () => {}) {
  const [gltf, facts, ground, walk] = await Promise.all([
    loader.loadAsync(`${base}park.glb${MARK}`, (e) => e.total && onProgress(e.loaded / e.total)),
    fetch(`${base}park.json${MARK}`).then((r) => r.json()),
    pictures.loadAsync(`${base}ground.webp${MARK}`),
    grey(`${base}walk.png${MARK}`),
  ])
  ground.colorSpace = NoColorSpace
  ground.minFilter = ground.magFilter = LinearFilter
  ground.generateMipmaps = false
  ground.flipY = false // row 0 of the picture is the park's far -z edge
  shared.uGround.value = ground
  shared.uGroundSpan.value = facts.half * 2

  const park = new Group()
  park.name = 'park'
  const parts = {}
  // (the file stores each shape's corners as whole numbers on a fine grid, with the scale to undo that on the
  // shape itself: so the shapes are used as they come, scale and all)
  let frameNode = null
  const walker = new Group()
  walker.name = 'walker'
  for (const node of [...(gltf.scene.children[0]?.name === 'park' ? gltf.scene.children[0].children : gltf.scene.children)]) {
    if (node.name === 'walker') {
      for (const child of [...node.children]) {
        child.material = plain(child.name)
        child.castShadow = true
        child.receiveShadow = true
        walker.add(child)
      }
      continue
    }
    if (!node.isMesh) continue
    if (node.name === 'frame') {
      frameNode = node
      continue
    }
    if (node.name === 'water') {
      parts.water = node // given its own moving surface by water.js
      continue
    }
    const mesh = node
    mesh.material = materialFor(node.name)
    mesh.castShadow = node.name !== 'lawn' && node.name !== 'lettering'
    mesh.receiveShadow = true
    if (mesh.material.userData.depth) mesh.customDepthMaterial = mesh.material.userData.depth
    mesh.updateMatrix()
    mesh.matrixAutoUpdate = false
    parts[node.name] = mesh
    park.add(mesh)
  }

  // ---- the frames: his frame, stood once for each project
  const frames = new Group()
  frames.name = 'frames'
  const wood = materialFor('frame')
  const pic = facts.frame.picture
  const stands = facts.frames.map((spot) => {
    const stand = new Group()
    stand.name = `frame:${spot.id}`
    stand.position.set(spot.x, 0, spot.z)
    const body = new Mesh(frameNode.geometry, wood)
    body.position.copy(frameNode.position)
    body.scale.copy(frameNode.scale)
    body.castShadow = body.receiveShadow = true
    stand.add(body)
    // the picture: a sheet where his was, facing the camera's side (-z). It gives off a little light of its own, so
    // it reads in the shade of its frame.
    const sheet = new Mesh(new PlaneGeometry(pic.x1 - pic.x0, pic.y1 - pic.y0), new MeshLambertMaterial({ color: new Color('#d8d4cc'), emissive: new Color('#ffffff'), emissiveIntensity: 0.0 }))
    sheet.position.set((pic.x0 + pic.x1) / 2, (pic.y0 + pic.y1) / 2, pic.z)
    sheet.rotation.y = Math.PI
    sheet.receiveShadow = true
    sheet.name = 'picture'
    stand.add(sheet)
    frames.add(stand)
    return { id: spot.id, added: !!spot.added, stand, sheet, x: spot.x, z: spot.z, front: spot.z + facts.frame.box[0][2], title: null }
  })
  park.add(frames)

  // ---- the plinth, and the table: a sheet that shows nothing but the shadow that falls on it
  const plinth = new Mesh(new BoxGeometry((EDGE + PLINTH.reach) * 2, PLINTH.depth, (EDGE + PLINTH.reach) * 2), plain('plinth'))
  plinth.position.y = facts.lawnY - PLINTH.depth / 2 - 0.02
  plinth.castShadow = plinth.receiveShadow = true
  plinth.name = 'plinth'
  park.add(plinth)
  const table = new Mesh(new PlaneGeometry(6000, 6000), new ShadowMaterial({ color: new Color(LIGHT.shade).multiplyScalar(0.5), opacity: 0.3 }))
  table.rotation.x = -Math.PI / 2
  table.position.y = facts.lawnY - PLINTH.depth - 0.02
  table.receiveShadow = true
  table.name = 'table'
  park.add(table)

  return { park, parts, walker, stands, facts, walk, wood }
}

// Each frame's name is on a board fixed across its head, in the park's own block letters: on one line where the name
// is short and on two where it is long, so that every name can be read from where one walks. The board covers the
// frame's head rail and stands a little above it.

/** Sets a frame's name on a board across its head. */
export function nameFrame(stand, facts, text) {
  const [low, high] = facts.frame.box
  const width = high[0] - low[0]
  const foot = facts.frame.picture.y1 + BOARD.lift // it leaves a strip of the head rail showing over the picture
  const face = low[2] - BOARD.proud // the board's face, a little in front of the frame's
  const set = setName(text, { room: width - BOARD.margin * 2, one: BOARD.one, two: BOARD.two })
  const made = block(set.lines, { dot: set.dot, depth: 0.2 })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(made.positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(made.normals, 3))
  geometry.setIndex(new BufferAttribute(made.index, 1))
  const name = new Group()
  name.name = 'name'
  const board = new Mesh(new BoxGeometry(width, BOARD.height, BOARD.proud + BOARD.back), plain('board'))
  // the frames face away from the sun: the board gives off a little light of its own, as the pictures do, so that
  // it reads as the pale thing it is
  board.material.emissive.set(COLOURS.board)
  board.material.emissiveIntensity = 0.3
  board.position.set((low[0] + high[0]) / 2, foot + BOARD.height / 2, face + (BOARD.proud + BOARD.back) / 2)
  board.castShadow = board.receiveShadow = true
  const lettering = new Mesh(geometry, plain('boardLetters'))
  lettering.position.set((low[0] + high[0]) / 2, foot + BOARD.height / 2, face)
  name.add(board, lettering)
  if (stand.title) {
    stand.title.traverse((o) => o.geometry?.dispose())
    stand.stand.remove(stand.title)
  }
  stand.title = name
  stand.lines = set.lines
  stand.top = foot + BOARD.height
  stand.stand.add(name)
}

/** Puts a picture in a frame. The picture fills the sheet; whatever does not fit its shape is cut off evenly. */
export function hang(stand, url, renderer) {
  return pictures.loadAsync(url).then((texture) => {
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
    const sheet = stand.sheet.geometry.parameters
    const want = sheet.width / sheet.height, have = texture.image.width / texture.image.height
    if (have > want) { texture.repeat.x = want / have; texture.offset.x = (1 - texture.repeat.x) / 2 } else { texture.repeat.y = have / want; texture.offset.y = (1 - texture.repeat.y) / 2 }
    const material = stand.sheet.material
    material.map = texture
    material.emissiveMap = texture
    material.emissiveIntensity = 0.42
    material.color.set('#ffffff')
    material.needsUpdate = true
    return texture
  })
}

export { COLOURS }
