import content from './content.data.js'

// The page around the park: the list of what hangs in the frames, each project's placard, the labels over the
// frames, and the keys. The park itself (src/park, and three.js with it) is fetched once this much is on screen;
// until it has drawn, and wherever it cannot, a picture of the park stands in its place and everything here works
// the same.

const $ = (id) => document.getElementById(id)
const page = $('page'), stage = $('stage'), canvas = $('park'), words = $('words'), list = $('list'), placard = $('placard'), tags = $('tags'), hud = $('hud'), status = $('status')
// (addresses are written from wherever the site is served: its own root, or a folder of some other site)
const HERE = import.meta.env.BASE_URL
const projects = content.projects.map((p) => ({ ...p, picture: HERE + p.picture.replace(/^\//, '') }))
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const narrow = matchMedia('(max-width: 859px)')
const touch = matchMedia('(hover: none)').matches
const query = new URLSearchParams(location.search)
const debug = query.has('debug')
// ?poster: nothing but the park, filling the window. tools use it to take the still picture the page opens with.
if (query.has('poster')) document.documentElement.dataset.poster = ''

let park = null // the 3D park, once it has loaded
let mode = 'wide' // 'wide': the whole park and the list. 'walk': walking. 'project': one project's placard.
let open = null // the project whose placard is showing
let near = null // the frame the walker stands at, or the pointer is on
let cameFrom = 'wide' // where closing a placard goes back to

/** Write where the page is into its address, so it can be sent to someone or come back to. */
function address(to) {
  try {
    history.replaceState(null, '', to)
  } catch {
    // (a page shown inside another can be refused this: it works the same without)
  }
}
const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const number = (id) => projects.findIndex((p) => p.id === id) + 1

// ---------- the list ----------
list.innerHTML = projects
  .map((p, i) => `<li><button type="button" class="row" data-id="${p.id}"><span class="n">${i + 1}</span><span class="name">${esc(p.name)}</span><span class="kind">${esc(p.kind)}</span></button></li>`)
  .join('')
list.addEventListener('click', (event) => {
  const row = event.target.closest('.row')
  if (row) show(row.dataset.id, row)
})
const pointAt = (id) => {
  if (near === id) return
  near = id
  for (const row of list.querySelectorAll('.row')) row.toggleAttribute('data-near', row.dataset.id === id)
  for (const tag of tags.children) tag.toggleAttribute('data-near', tag.dataset.id === id)
  if (park) park.hover(id)
}
list.addEventListener('pointerover', (event) => pointAt(event.target.closest('.row')?.dataset.id || null))
list.addEventListener('pointerleave', () => pointAt(open ? open.id : standingAt))
list.addEventListener('focusin', (event) => pointAt(event.target.closest('.row')?.dataset.id || null))
list.addEventListener('focusout', () => pointAt(open ? open.id : standingAt))

// ---------- the labels over the frames ----------
// With the whole park in view each frame carries its number from the list. Walking, the frame one stands at (or
// points at) says its name and offers to open.
// (each always holds its number, its name and "Open"; with the whole park in view only the number is shown)
tags.innerHTML = projects.map((p, i) => `<button type="button" class="tag" data-id="${p.id}" data-kind="dot" data-away><span class="n">${i + 1}</span><span class="t vh">${esc(p.name)}</span><span class="go vh">Open</span></button>`).join('')
tags.addEventListener('click', (event) => {
  const tag = event.target.closest('.tag')
  if (tag) show(tag.dataset.id, tag)
})
tags.addEventListener('pointerover', (event) => pointAt(event.target.closest('.tag')?.dataset.id || null))
tags.addEventListener('pointerleave', () => pointAt(open ? open.id : standingAt))
let standingAt = null
function placeTags() {
  if (!park) return
  // with the whole park in a small picture the numbers would sit on top of each other: they are left out there
  const a = park.labelPlace(projects[0].id), b = park.labelPlace(projects[1].id)
  const roomForNumbers = a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) > 34
  for (const tag of tags.children) {
    const id = tag.dataset.id
    const full = mode === 'walk' && (id === near || id === standingAt)
    const shown = (mode === 'wide' && roomForNumbers) || full
    const kind = full ? 'name' : 'dot'
    if (tag.dataset.kind !== kind) {
      tag.dataset.kind = kind
      tag.querySelector('.t').classList.toggle('vh', !full)
      tag.querySelector('.go').classList.toggle('vh', !full)
    }
    // a number sits over the middle of its frame; a name ends at the frame's right corner, clear of its neighbours
    const at = shown ? park.labelPlace(id, full) : null
    const inside = at && at[0] > 8 && at[1] > 8 && at[0] < stage.clientWidth - 8 && at[1] < stage.clientHeight - 8
    tag.toggleAttribute('data-away', !inside)
    if (!inside) continue
    if (full) tag.style.transform = `translate(${Math.round(Math.max(at[0], tag.offsetWidth + 8))}px, ${Math.round(Math.max(at[1], tag.offsetHeight + 8))}px) translate(-100%, -100%)`
    else tag.style.transform = `translate(${Math.round(at[0])}px, ${Math.round(at[1])}px) translate(-50%, -100%)`
  }
}

// ---------- a project's placard ----------
function placardFor(p) {
  const i = projects.indexOf(p)
  const before = projects[(i + projects.length - 1) % projects.length], after = projects[(i + 1) % projects.length]
  const facts = p.stats.map(([figure, what]) => `<div><dt>${esc(figure)}</dt><dd>${esc(what)}</dd></div>`).join('')
  return `
    <button type="button" class="quiet back" data-do="close">All projects</button>
    <p class="label meta">${number(p.id)} of ${projects.length}. ${esc(p.kind)}, ${esc(p.when)}</p>
    <h1 class="h2" id="placard-title" tabindex="-1">${esc(p.name)}</h1>
    <p class="lead">${esc(p.tag)}</p>
    <p class="actions">
      ${p.live ? `<a class="btn solid" href="${p.live}" target="_blank" rel="noopener">Open live site</a>` : ''}
      ${p.source ? `<a class="link tall" href="${p.source}" target="_blank" rel="noopener"><span>Source code</span></a>` : ''}
    </p>
    <figure class="shot"><img src="${p.picture}" alt="${esc(p.pictureAlt)}" width="960" height="600" decoding="async"></figure>
    <dl class="facts">${facts}<div class="made"><dt>Made with</dt><dd>${esc(p.stack.join(', '))}</dd></div></dl>
    <div class="turn"><button type="button" class="quiet" data-do="go" data-id="${before.id}">Previous: ${esc(before.sign)}</button><button type="button" class="quiet" data-do="go" data-id="${after.id}">Next: ${esc(after.sign)}</button></div>`
}
placard.addEventListener('click', (event) => {
  const button = event.target.closest('[data-do]')
  if (!button) return
  if (button.dataset.do === 'close') close()
  else show(button.dataset.id)
})

let returnTo = null // what to put the keyboard back on when a placard closes
let settled = 0
/** Open a project's placard. The camera goes to its frame and the walker sets off for it. */
function show(id, from = null) {
  const p = projects.find((x) => x.id === id)
  if (!p) return
  if (mode !== 'project') { cameFrom = mode; returnTo = from }
  open = p
  placard.innerHTML = placardFor(p)
  placard.hidden = false
  placard.removeAttribute('data-in')
  void placard.offsetWidth
  placard.setAttribute('data-in', '')
  clearTimeout(settled)
  settled = setTimeout(() => placard.removeAttribute('data-in'), 700) // its arriving is over: nothing is left running
  setMode('project')
  placard.scrollTop = 0
  if (narrow.matches) scrollTo({ top: 0 }) // the park stays at the top of a narrow window; the placard starts under it
  $('placard-title').focus({ preventScroll: true })
  if (park) park.visit(id)
  pointAt(id)
  if (location.hash !== `#${id}`) address(`#${id}`)
}
function close() {
  if (mode !== 'project') return
  open = null
  placard.hidden = true
  setMode(cameFrom)
  address(cameFrom === 'walk' ? '#walk' : location.pathname + location.search)
  if (returnTo && returnTo.isConnected && cameFrom === 'wide') returnTo.focus({ preventScroll: true })
  returnTo = null
}

// ---------- which of the three the page is showing ----------
function setMode(next) {
  mode = next
  page.dataset.mode = next
  hud.hidden = next !== 'walk'
  if (!park) return
  measure()
  if (next === 'wide') park.show('wide')
  else if (next === 'walk') park.show('walk')
  else park.show('frame', open.id)
  park.resize()
  placeTags()
}
/** Tell the park how much of its picture the words cover, so it can put what matters in the part left free. */
function measure() {
  const covered = mode !== 'walk' && !narrow.matches && !query.has('poster') ? words.getBoundingClientRect().right : 0
  stage.style.setProperty('--free-left', `${Math.round(covered)}px`)
  if (park) park.setSafe({ left: covered, right: 0, top: 0, bottom: 0 })
}

$('walk').addEventListener('click', () => {
  setMode('walk')
  address('#walk')
  canvas.focus?.()
})
$('whole').addEventListener('click', () => {
  setMode('wide')
  address(location.pathname + location.search)
  $('walk').focus({ preventScroll: true })
})
$('home').addEventListener('click', (event) => {
  event.preventDefault()
  if (mode === 'project') close()
  if (mode !== 'wide') $('whole').click()
})
$('keys').innerHTML = touch ? 'Tap where you want to go' : '<span class="set"><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd></span> <span>to walk, or click a spot</span>'

// ---------- sound: off until asked for ----------
let sound = null
const soundButton = $('sound')
soundButton.hidden = !(window.AudioContext || window.webkitAudioContext)
soundButton.addEventListener('click', async () => {
  if (!sound) sound = (await import('./sound.js')).makeSound()
  if (!sound) return
  if (sound.on) sound.stop()
  else {
    await sound.start()
    if (park) sound.fountain(Math.hypot(park.walker.state.x - 53.5, park.walker.state.z - 64.2))
  }
  soundButton.setAttribute('aria-pressed', String(sound.on))
  soundButton.textContent = sound.on ? 'Sound on' : 'Sound off'
})
document.addEventListener('visibilitychange', () => { if (document.hidden && sound?.on) soundButton.click() })

// ---------- keys ----------
addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return
  const key = event.key.toLowerCase()
  const typing = event.target.closest?.('input, textarea, select, [contenteditable]')
  if (key === 'escape') {
    if (mode === 'project') close()
    else if (mode === 'walk') $('whole').click()
    return
  }
  if (typing) return
  if (key === 'enter' && mode === 'walk' && standingAt && !event.target.closest?.('button, a')) return show(standingAt)
  if (!park || mode === 'project') return
  if (key === 'r' && mode === 'walk') return park.home() // back to the start, as in the first version
  // a walking key pressed on a button or a link belongs to the page (arrows scroll a list), unless one is already walking
  if (event.target.closest?.('a, button') && mode !== 'walk' && key.startsWith('arrow')) return
  if (park.key(key, true)) {
    event.preventDefault()
    if (mode === 'wide') { setMode('walk'); address('#walk') }
  }
})
addEventListener('keyup', (event) => park && park.key(event.key.toLowerCase(), false))
addEventListener('blur', () => park && park.release())

// ---------- the pointer on the park ----------
let down = null
canvas.addEventListener('pointerdown', (event) => { down = { x: event.clientX, y: event.clientY, id: event.pointerId } })
canvas.addEventListener('pointerup', (event) => {
  if (!park || !down || down.id !== event.pointerId) return
  const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y)
  down = null
  if (moved > 8) return
  const id = park.frameAt(event.clientX, event.clientY)
  if (id) return show(id)
  if (mode === 'project') close()
  if (mode === 'wide') { setMode('walk'); address('#walk') }
  park.walkTo(event.clientX, event.clientY)
})
// the park says which frame is under the pointer (the picture can move under a pointer that is at rest)
let hovering = 0
canvas.addEventListener('pointermove', (event) => {
  if (!park || event.pointerType === 'touch' || hovering) return
  hovering = requestAnimationFrame(() => {
    hovering = 0
    park.point(event.clientX, event.clientY)
  })
})
canvas.addEventListener('pointerleave', () => park && park.point())
function pointed(id) {
  stage.toggleAttribute('data-pointing', !!id)
  pointAt(id || (open ? open.id : standingAt))
}

// ---------- the park itself ----------
function fail(error) {
  console.error('The park could not be drawn in 3D:', error)
  status.textContent = 'A picture of the park: this browser could not draw it in 3D. The list still works.'
  $('walk').hidden = true
  if (mode === 'walk') { // (the address asked for a walk)
    setMode('wide')
    address(location.pathname + location.search)
  }
}
async function load() {
  status.textContent = 'Loading the park'
  try {
    const { startPark } = await import('./park/index.js')
    park = await startPark({
      canvas, projects, still,
      base: `${HERE}park/`,
      onProgress: (part) => { status.textContent = `Loading the park, ${Math.round(part * 100)}%` },
      onNear: (id) => { standingAt = id; pointAt(open ? open.id : id); placeTags() },
      onPoint: pointed,
      onDraw: placeTags,
      onLand: (s) => { if (sound?.on) { sound.step(); sound.fountain(Math.hypot(s.x - 53.5, s.z - 64.2)) } },
    })
  } catch (error) {
    return fail(error)
  }
  status.textContent = ''
  measure()
  park.show(mode === 'project' ? 'frame' : mode, open?.id)
  park.resize()
  park.jump()
  if (open) park.visit(open.id)
  stage.setAttribute('data-live', '')
  // the still picture is put away once the park has faded in over it (or after a while, if the fade is never reported)
  const cover = () => stage.setAttribute('data-covered', '')
  if (still) cover()
  else {
    canvas.addEventListener('transitionend', cover, { once: true })
    setTimeout(cover, 2500)
  }
  addEventListener('resize', () => { measure(); park.resize() })
  narrow.addEventListener('change', () => { measure(); park.resize() })
  document.addEventListener('visibilitychange', () => (document.hidden ? park.pause() : park.resume()))
  // the graphics card can drop the page's pictures (a laptop waking, too many tabs): the still picture comes back
  // until it has them again
  canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); park.pause(); stage.removeAttribute('data-live'); stage.removeAttribute('data-covered') })
  canvas.addEventListener('webglcontextrestored', () => { park.resume(); park.redraw(); stage.setAttribute('data-live', ''); stage.setAttribute('data-covered', '') })
  if (debug) window.__park = park
  window.__ready = true
}

// the page's arriving (the heading rising, the rest fading up) happens once; after it nothing is left running
setTimeout(() => document.documentElement.classList.add('arrived'), 1500)

// where the page opens: a project (#optima), walking (#walk), or the whole park
const wanted = decodeURIComponent(location.hash.slice(1))
measure()
if (projects.some((p) => p.id === wanted)) show(wanted)
else if (wanted === 'walk') setMode('walk')
addEventListener('resize', measure)
// the 3D part is fetched once the page itself is on screen
requestAnimationFrame(() => requestAnimationFrame(load))
if (debug) window.__page = { show, close, setMode, get mode() { return mode }, get open() { return open?.id || null } }
