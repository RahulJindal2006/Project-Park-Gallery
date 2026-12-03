import { Box3, Color, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, NeutralToneMapping, OrthographicCamera, PCFShadowMap, Raycaster, RingGeometry, Scene, Vector2, Vector3, WebGLRenderer } from 'three'
import { makeGround } from './ground.js'
import { makeButterflies, makeDust, makeLeaves } from './life.js'
import { shared } from './materials.js'
import { LIGHT, PAPER } from './palette.js'
import { makePost } from './post.js'
import { makeWalker } from './walker.js'
import { makeJet, makeWater } from './water.js'
import { PLINTH, hang, loadPark, nameFrame } from './world.js'

// The park in 3D. Everything here, and three.js with it, is fetched after the page is on screen.

// The camera looks down on the park from the side Rahul chose in his first version: from the south-east, about 25
// degrees off the frames' faces, so every picture can be read. It has no perspective (things do not shrink with
// distance), which is what makes the park look like a model on a table.
const AZIMUTH = (155 * Math.PI) / 180
const ELEVATION = (40 * Math.PI) / 180
const FROM = new Vector3(Math.sin(AZIMUTH) * Math.cos(ELEVATION), Math.sin(ELEVATION), Math.cos(AZIMUTH) * Math.cos(ELEVATION))
const RIGHT = new Vector3().crossVectors(new Vector3(0, 1, 0), FROM).normalize() // toward the right of the picture
const UP = new Vector3().crossVectors(FROM, RIGHT).normalize() // toward its top
const BACK = 900 // how far back the camera stands; without perspective this changes nothing that is seen

const WALK_SPAN = 150 // what is seen from top to bottom while walking, in the park's units
const NEAR_SPAN = 128 // and while standing at a frame
const BUDGET = 2.4e6 // the most pixels drawn in a frame

export async function startPark({ canvas, base = '/park/', projects = [], onProgress, onNear = () => {}, onPoint = () => {}, onDraw = () => {}, onLand = () => {}, still = false }) {
  // Only the park is drawn. Everywhere else the canvas is clear and the page's own paper shows through it, so the
  // table the park stands on and the page are one colour whatever is done to the picture afterwards.
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 1
  renderer.setClearColor(new Color(PAPER), 0)

  const scene = new Scene()
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 3000)

  scene.add(new HemisphereLight(new Color(LIGHT.sky), new Color(LIGHT.bounce), LIGHT.skyStrength))
  const sun = new DirectionalLight(new Color(LIGHT.sun), LIGHT.sunStrength)
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096)
  sun.shadow.radius = 3.5
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.35
  scene.add(sun, sun.target)
  const sunFrom = new Vector3(...LIGHT.sunFrom).normalize()

  const made = await loadPark(base, onProgress)
  const { facts } = made
  scene.add(made.park, made.walker)
  made.park.add(makeWater(made.parts.water), makeJet())
  const ground = makeGround(made.walk, facts)
  const walker = makeWalker(made.walker, ground, facts, { flat: still })
  const post = makePost(renderer, scene, camera)
  const dust = makeDust()
  // where the walker has been sent: a square on the lawn that is there until it arrives
  const mark = new Mesh(new RingGeometry(1.9, 2.5, 4, 1), new MeshBasicMaterial({ color: new Color('#ffffff'), transparent: true, opacity: 0.9, depthWrite: false }))
  mark.rotation.set(-Math.PI / 2, 0, Math.PI / 4)
  mark.visible = false
  mark.renderOrder = 2
  scene.add(mark)
  if (!still) made.park.add(makeButterflies(facts.flowers), makeLeaves(facts.trees, facts.lawnY), dust.mesh)
  let landings = 0

  // ---- the frames: each is told its project
  const byId = new Map(projects.map((p) => [p.id, p]))
  for (const stand of made.stands) {
    const project = byId.get(stand.id)
    if (!project) continue
    nameFrame(stand, facts, project.sign || project.name)
    if (project.picture) hang(stand, project.picture, renderer).then(() => (dirty = true))
    // where one stands to look at it: on the lawn in front, a few steps back and to one side, so the walker is
    // not between the camera and the picture
    stand.spot = ground.nearest(stand.x - 9, stand.front - 10)
  }

  // ---- what the camera shows. `view` is what is on screen now; `goal` is where it is heading.
  const view = { x: 0, y: 0, z: 0, span: 400 }
  const goal = { ...view }
  let mode = 'wide' // 'wide': the whole park. 'walk': following the walker. 'frame': standing at a frame.
  let focusOn = null // the frame being looked at, in 'frame' mode
  let width = 1, height = 1, ratio = 1
  let safe = { left: 0, right: 0, top: 0, bottom: 0 } // parts of the picture that the page covers, in CSS pixels
  let dirty = true
  let motion = still ? 0 : 1 // 0: nothing moves by itself (asked for by "reduce motion")
  shared.uWind.value = motion

  // the park's half width and half height as the camera sees it, for fitting it into the picture
  const extent = (() => {
    let w = 0, top = -Infinity, bottom = Infinity
    const e = 134.34 + PLINTH.reach
    for (const x of [-e, e]) for (const z of [-e, e]) for (const y of [facts.lawnY - PLINTH.depth, 26]) {
      const p = new Vector3(x, y, z)
      w = Math.max(w, Math.abs(p.dot(RIGHT)))
      top = Math.max(top, p.dot(UP))
      bottom = Math.min(bottom, p.dot(UP))
    }
    return { half: w, top, bottom }
  })()

  /** Moves a view so that what it looks at sits in the middle of the part of the picture the page leaves free. */
  function inFree(g, lift = 0) {
    const perPixel = g.span / height
    const cx = ((safe.right - safe.left) / 2) * perPixel // the picture's middle is this far right of the free part's middle
    const cy = ((safe.top - safe.bottom) / 2) * perPixel + lift
    return { x: g.x + RIGHT.x * cx + UP.x * cy, y: g.y + UP.y * cy, z: g.z + RIGHT.z * cx + UP.z * cy, span: g.span }
  }
  function wideGoal() {
    // fit the park into what the page leaves free
    const freeW = Math.max(120, width - safe.left - safe.right), freeH = Math.max(120, height - safe.top - safe.bottom)
    const perPixel = Math.max((extent.half * 2 * 1.06) / freeW, ((extent.top - extent.bottom) * 1.08) / freeH)
    return inFree({ x: 0, y: 0, z: 0, span: perPixel * height }, (extent.top + extent.bottom) / 2)
  }
  function walkGoal() {
    const s = walker.state
    // a narrow window is given enough width to see where one is going
    const span = Math.max(WALK_SPAN, 104 / (width / height))
    const ahead = s.moving ? 7 : 0
    return inFree({ x: s.x + Math.sin(s.yaw) * ahead, y: 4, z: s.z + Math.cos(s.yaw) * ahead, span })
  }
  function frameGoal(stand) {
    const free = Math.max(0.3, (width - safe.left - safe.right) / height)
    return inFree({ x: stand.x, y: 5, z: stand.z - 12, span: Math.max(NEAR_SPAN, 70 / free) })
  }
  const currentGoal = () => (mode === 'wide' ? wideGoal() : mode === 'frame' && focusOn ? frameGoal(focusOn) : walkGoal())

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    width = w
    height = h
    ratio = Math.max(1, Math.min(window.devicePixelRatio || 1, quality.ratio, Math.sqrt(BUDGET / (w * h))))
    renderer.setPixelRatio(ratio)
    renderer.setSize(w, h, false)
    post.size(w, h, ratio)
    dirty = true
  }

  function aim() {
    const aspect = width / height
    camera.top = view.span / 2
    camera.bottom = -view.span / 2
    camera.left = (-view.span * aspect) / 2
    camera.right = (view.span * aspect) / 2
    camera.updateProjectionMatrix()
    camera.position.set(view.x + FROM.x * BACK, view.y + FROM.y * BACK, view.z + FROM.z * BACK)
    camera.lookAt(view.x, view.y, view.z)
    // the sun's shadow covers what is in view, and a margin for the tall things just outside it. It moves in whole
    // steps of its own grain, so that the shadows' edges do not swim as the camera follows the walker.
    const reach = Math.hypot(camera.top, camera.right) * 1.08 + 36
    const grain = (reach * 2) / sun.shadow.mapSize.x
    sun.target.position.set(Math.round(view.x / grain) * grain, 0, Math.round(view.z / grain) * grain)
    sun.position.copy(sun.target.position).addScaledVector(sunFrom, 600)
    const box = sun.shadow.camera
    if (Math.abs(box.right - reach) > reach * 0.02) {
      box.left = box.bottom = -reach
      box.right = box.top = reach
      box.near = 100
      box.far = 1300
      box.updateProjectionMatrix()
    }
    // sharp where the walker is; when the whole park is in view, sharp across its middle and softer at the near and far edges
    // (the frames stand along the park's far edge, so that edge stays the sharper one)
    const wide = Math.min(1, Math.max(0, (view.span - WALK_SPAN) / 160))
    post.set({ focus: 0.5 + 0.1 * wide, band: 0.2 + 0.04 * wide, most: quality.soften * (0.8 + 0.3 * wide) }, ratio)
  }

  // ---- how good a picture this machine is given. It starts at the best and steps down if frames come slowly.
  const LEVELS = [
    { name: 'full', ratio: 2, shadow: 4096, soften: 6, post: true },
    { name: 'plain', ratio: 1.5, shadow: 2048, soften: 0, post: false },
    { name: 'light', ratio: 1, shadow: 1024, soften: 0, post: false },
  ]
  let level = 0
  let quality = LEVELS[0]
  function setLevel(next) {
    level = Math.max(0, Math.min(LEVELS.length - 1, next))
    quality = LEVELS[level]
    if (sun.shadow.mapSize.x !== quality.shadow) {
      sun.shadow.mapSize.set(quality.shadow, quality.shadow)
      sun.shadow.map?.dispose()
      sun.shadow.map = null
    }
    resize()
  }

  function draw() {
    aim()
    if (quality.post) post.render()
    else renderer.render(scene, camera)
    drawn++
    onDraw()
  }
  let drawn = 0

  // ---- steering
  const keys = new Set()
  const AXES = { w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1], a: [1, 0], arrowleft: [1, 0], d: [-1, 0], arrowright: [-1, 0] }
  let stick = null // a direction held on the screen, [x, z], or null
  function steer() {
    let x = 0, z = 0
    for (const key of keys) { x += AXES[key][0]; z += AXES[key][1] }
    if (stick) { x += stick[0]; z += stick[1] }
    const l = Math.hypot(x, z)
    return l > 0.01 ? [x / Math.max(1, l), z / Math.max(1, l)] : null
  }

  // ---- which frame is under the pointer, and which one the walker is standing at
  const ray = new Raycaster()
  const pointer = new Vector2()
  const hitAt = new Vector3()
  // each frame's outline as a box, name board and all
  for (const stand of made.stands) {
    const [low, high] = facts.frame.box
    stand.box = new Box3(new Vector3(stand.x + low[0], low[1], stand.z + low[2] - 0.6), new Vector3(stand.x + high[0], stand.top ?? high[1], stand.z + high[2]))
  }
  function frameAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect()
    pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    ray.setFromCamera(pointer, camera)
    let best = null, bestD = Infinity
    for (const stand of made.stands) {
      if (!ray.ray.intersectBox(stand.box, hitAt)) continue
      const d = hitAt.distanceToSquared(ray.ray.origin)
      if (d < bestD) { bestD = d; best = stand }
    }
    return best
  }
  /** The place on the lawn's level under a point of the picture. */
  function placeAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect()
    pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    ray.setFromCamera(pointer, camera)
    const t = (facts.lawnY - ray.ray.origin.y) / ray.ray.direction.y
    return [ray.ray.origin.x + ray.ray.direction.x * t, ray.ray.origin.z + ray.ray.direction.z * t]
  }
  let near = null
  let hot = null // the frame the page says is being pointed at
  let pointerAt = null // where the pointer is over the picture, if it is
  let pointed = null // the frame under it
  function findPointed() {
    const stand = pointerAt ? frameAt(pointerAt[0], pointerAt[1]) : null
    const id = stand ? stand.id : null
    if (id !== pointed) { pointed = id; onPoint(id) }
  }
  for (const stand of made.stands) stand.glow = 0
  function findNear() {
    const s = walker.state
    let best = null, bestD = 19
    for (const stand of made.stands) {
      if (s.z > stand.front - 1) continue // behind it
      const d = Math.hypot(stand.x - s.x, (stand.front - s.z) * 0.8)
      if (d < bestD) { bestD = d; best = stand }
    }
    if (best !== near) {
      near = best
      onNear(near ? near.id : null)
      dirty = true
    }
  }

  /** Where a point of the park is in the picture, in CSS pixels from the canvas's top left. */
  const projected = new Vector3()
  function onScreen(x, y, z) {
    projected.set(x, y, z).project(camera)
    return [((projected.x + 1) / 2) * width, ((1 - projected.y) / 2) * height]
  }

  // ---- the loop. A frame is drawn when something has changed; when nothing has but the park's own slow life
  // (water, wind), frames are drawn at half pace.
  let last = performance.now(), lastDraw = 0, lastBusy = 0, running = true, slow = 0, timed = 0
  function frame(now) {
    if (!running) return
    requestAnimationFrame(frame)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    const s = walker.step(dt, mode === 'wide' ? null : steer())
    if (!s.still) {
      dirty = true
      findNear()
    }
    if (s.landed !== landings) {
      landings = s.landed
      if (motion) dust.puff(s.x, facts.lawnY, s.z)
      onLand(s)
    }
    if (motion && dust.step(dt)) dirty = true
    if (mark.visible) {
      if (!s.way) mark.visible = false
      else if (motion) mark.scale.setScalar(1 + 0.12 * Math.sin(now / 160))
      dirty = true
    }
    // the camera eases toward where it should be
    const g = currentGoal()
    const k = motion ? 1 - Math.exp(-dt * (mode === 'walk' ? 5.5 : 3.2)) : 1
    let gliding = false
    for (const key of ['x', 'y', 'z', 'span']) {
      const d = g[key] - view[key]
      if (Math.abs(d) > (key === 'span' ? 0.05 : 0.02)) { view[key] += d * k; gliding = true } else view[key] = g[key]
    }
    if (gliding) {
      dirty = true
      if (pointerAt) findPointed() // the picture has moved under the pointer
    }
    // the frame that is pointed at, or stood at, comes forward a little
    for (const stand of made.stands) {
      const want = stand.id === hot ? 1 : 0
      if (stand.glow === want) continue
      stand.glow = motion ? stand.glow + (want - stand.glow) * (1 - Math.exp(-dt * 12)) : want
      if (Math.abs(stand.glow - want) < 0.01) stand.glow = want
      stand.stand.scale.setScalar(1 + 0.035 * stand.glow)
      stand.sheet.material.emissiveIntensity = stand.sheet.material.map ? 0.42 + 0.3 * stand.glow : 0
      dirty = true
    }
    const busy = dirty
    if (!busy && (!motion || now - lastDraw < 31)) return
    shared.uTime.value += motion ? Math.min(0.1, (now - (lastDraw || now)) / 1000) : 0
    const t0 = performance.now()
    draw()
    lastDraw = now
    dirty = false
    // a machine that cannot keep up is given a plainer picture: judged on frames drawn one after another while
    // something moves (under 24 a second, for a second or so on end)
    if (busy && lastBusy && timed++ > 20) {
      if (now - lastBusy > 42) slow++
      else slow = Math.max(0, slow - 1)
      if (slow > 24 && level < LEVELS.length - 1 && !api.pinned) {
        slow = 0
        timed = 0
        setLevel(level + 1)
      }
    }
    lastBusy = busy ? now : 0
    api.cost = performance.now() - t0
  }

  // ---- what the page can ask of the park
  const api = {
    facts, stands: made.stands, walker, ground, view, goal, cost: 0, pinned: false,
    /** The shape of the whole park as the camera sees it (width over height, with the margins it is given). */
    wideShape: (extent.half * 2 * 1.06) / ((extent.top - extent.bottom) * 1.08),
    get mode() { return mode },
    get near() { return near ? near.id : null },
    get level() { return quality.name },
    get drawn() { return drawn },
    /** 'wide' shows the whole park; 'walk' follows the walker. */
    show(next, id = null) {
      mode = next
      focusOn = next === 'frame' ? made.stands.find((s) => s.id === id) || null : null
      dirty = true
    },
    /** Send the walker to a frame; `then` is called when it gets there. */
    visit(id, then) {
      const stand = made.stands.find((s) => s.id === id)
      if (!stand || !stand.spot) return false
      if (mode === 'wide') mode = 'walk'
      mark.visible = false
      return walker.walkTo(stand.spot[0], stand.spot[1], () => { walker.face(stand.x, stand.front); then && then(stand) })
    },
    walkTo(clientX, clientY) {
      const [x, z] = placeAt(clientX, clientY)
      const to = ground.open(x, z) ? [x, z] : ground.nearest(x, z)
      if (!to || !walker.walkTo(to[0], to[1])) return false
      if (walker.state.way) {
        mark.position.set(to[0], facts.lawnY + 0.12, to[1])
        mark.visible = true
      }
      return true
    },
    frameAt(clientX, clientY) { const s = frameAt(clientX, clientY); return s ? s.id : null },
    /** Tell the park where the pointer is over its picture (or, with nothing, that it has left). It answers through
     *  onPoint whenever the frame under the pointer changes, be it the pointer or the picture that moved. */
    point(clientX, clientY) { pointerAt = clientX === undefined ? null : [clientX, clientY]; findPointed() },
    hover(id) { if (hot !== id) { hot = id; dirty = true } },
    key(name, down) {
      if (!(name in AXES)) return false
      if (down) keys.add(name)
      else keys.delete(name)
      if (down && mode !== 'walk') { mode = 'walk'; focusOn = null }
      return true
    },
    stick(direction) { stick = direction; if (direction && mode !== 'walk') { mode = 'walk'; focusOn = null } },
    release() { keys.clear(); stick = null },
    setSafe(next) { safe = { ...safe, ...next }; dirty = true },
    setMotion(on) { motion = on ? 1 : 0; shared.uWind.value = motion; dirty = true },
    setLevel(name) { api.pinned = true; setLevel(LEVELS.findIndex((l) => l.name === name)) },
    /** Where a frame's label goes in the picture: over the middle of its name board, or ending at its corner. */
    labelPlace(id, corner = false) {
      const s = made.stands.find((f) => f.id === id)
      if (!s) return null
      const top = s.top ?? facts.frame.box[1][1]
      // `corner`: the board's top corner on the picture's right, which is the frame's low-x end. A label that ends
      // there lies over the hedge behind and covers neither neighbour (they step down to the left and up to the right).
      return corner ? onScreen(s.x + facts.frame.box[0][0], top + 0.9, s.front) : onScreen(s.x, top + 1.6, s.front)
    },
    walkerPlace() { return onScreen(walker.state.x, facts.lawnY + 18, walker.state.z) },
    /** Where any point of the park is in the picture, in CSS pixels from the picture's top left. */
    project: (x, y, z) => [...onScreen(x, y, z)],
    jump() { Object.assign(view, currentGoal()); dirty = true }, // go straight to where the camera is heading
    /** Put the walker back where it starts, by the fountain (the R key, as in the first version). */
    home() { mark.visible = false; walker.put(facts.start.x, facts.start.z, -Math.PI / 2); findNear(); dirty = true },
    resize, redraw() { dirty = true },
    pause() { running = false },
    resume() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame) } },
    dispose() { running = false; post.dispose(); renderer.dispose() },
    three: { renderer, scene, camera, sun },
  }

  resize()
  Object.assign(view, currentGoal())
  findNear()
  draw()
  requestAnimationFrame(frame)
  return api
}
