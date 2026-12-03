// Where one can walk, and how to get from one place to another.
//
// tools/pipeline.mjs works out, for every square unit of the park, how far it is from the nearest thing in the way
// (a hedge, a tree, the edge of a lawn). That comes here as a grey picture. The walker is a circle: it may stand
// wherever that distance is at least its own radius. Nothing else is needed for bumping into things, because all
// the walking is on one level.

export const RADIUS = 2.7 // the walker's half width, with a little to spare
const STEP = 0.05 // one grey level of the picture, in units

export function makeGround(walk, facts) {
  const { size, data } = walk
  const half = facts.half, cell = facts.cell

  /** How far (units) the nearest thing in the way is from a place. 0 where one cannot stand at all. */
  function room(x, z) {
    const fx = (x + half) / cell - 0.5, fz = (z + half) / cell - 0.5
    const ix = Math.floor(fx), iz = Math.floor(fz)
    if (ix < 0 || iz < 0 || ix >= size - 1 || iz >= size - 1) return 0
    const tx = fx - ix, tz = fz - iz
    const a = data[iz * size + ix], b = data[iz * size + ix + 1], c = data[(iz + 1) * size + ix], d = data[(iz + 1) * size + ix + 1]
    return ((a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz) * STEP
  }
  const open = (x, z, r = RADIUS) => room(x, z) >= r

  /** Moves from a place by (dx, dz) as far as nothing is in the way, sliding along whatever is. */
  function move(x, z, dx, dz) {
    const length = Math.hypot(dx, dz)
    const steps = Math.max(1, Math.ceil(length / 0.6))
    for (let i = 0; i < steps; i++) {
      const sx = dx / steps, sz = dz / steps
      if (open(x + sx, z + sz)) { x += sx; z += sz } else if (sx && open(x + sx, z)) x += sx
      else if (sz && open(x, z + sz)) z += sz
      else break
    }
    return [x, z]
  }

  // ---- finding a way. The park is searched on squares of GRID units; the way found is then straightened.
  const GRID = 2
  const n = Math.floor((half * 2) / GRID)
  const centre = (i) => -half + (i + 0.5) * GRID
  const at = (v) => Math.max(0, Math.min(n - 1, Math.floor((v + half) / GRID)))
  const free = new Uint8Array(n * n)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) free[j * n + i] = open(centre(i), centre(j), RADIUS + 0.35) ? 1 : 0

  /** The nearest square one can stand on to a place (which may be in a hedge, or off the park). */
  function nearest(x, z, reach = 60) {
    const ci = at(x), cj = at(z)
    let best = -1, bestD = Infinity
    const r = Math.ceil(reach / GRID)
    for (let j = Math.max(0, cj - r); j <= Math.min(n - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(n - 1, ci + r); i++) {
      if (!free[j * n + i]) continue
      const d = (centre(i) - x) ** 2 + (centre(j) - z) ** 2
      if (d < bestD) { bestD = d; best = j * n + i }
    }
    return best
  }

  /** Whether one can walk in a straight line between two places. */
  function clear(x0, z0, x1, z1) {
    const length = Math.hypot(x1 - x0, z1 - z0)
    const steps = Math.ceil(length / 0.8)
    for (let i = 1; i < steps; i++) {
      const t = i / steps
      if (!open(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, RADIUS + 0.1)) return false
    }
    return true
  }

  const NEIGHBOURS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]]
  /**
   * A way from one place to another, as a list of [x, z] corners (the start is not in it). Null if there is none.
   * A* over the squares, then every corner that can be skipped is skipped.
   */
  function path(x0, z0, x1, z1) {
    const start = nearest(x0, z0, 12), goal = nearest(x1, z1)
    if (start < 0 || goal < 0) return null
    if (start === goal) return [[x1, z1]].filter(([x, z]) => open(x, z))
    const cost = new Float32Array(n * n).fill(Infinity), from = new Int32Array(n * n).fill(-1), done = new Uint8Array(n * n)
    const gi = goal % n, gj = Math.floor(goal / n)
    const guess = (k) => Math.hypot((k % n) - gi, Math.floor(k / n) - gj)
    // a small heap of [estimate, square]
    const heap = []
    const push = (f, k) => {
      heap.push([f, k])
      let i = heap.length - 1
      while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p }
    }
    const pop = () => {
      const top = heap[0], last = heap.pop()
      if (heap.length) {
        heap[0] = last
        let i = 0
        for (;;) {
          const l = i * 2 + 1, r = l + 1
          let m = i
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r
          if (m === i) break
          ;[heap[m], heap[i]] = [heap[i], heap[m]]
          i = m
        }
      }
      return top
    }
    cost[start] = 0
    push(guess(start), start)
    while (heap.length) {
      const [, k] = pop()
      if (done[k]) continue
      done[k] = 1
      if (k === goal) break
      const i = k % n, j = Math.floor(k / n)
      for (const [di, dj, w] of NEIGHBOURS) {
        const ii = i + di, jj = j + dj
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue
        const kk = jj * n + ii
        if (!free[kk] || done[kk]) continue
        if (di && dj && (!free[j * n + ii] || !free[jj * n + i])) continue // no cutting a corner
        const c = cost[k] + w
        if (c < cost[kk]) { cost[kk] = c; from[kk] = k; push(c + guess(kk), kk) }
      }
    }
    if (!done[goal]) return null
    const squares = []
    for (let k = goal; k !== -1 && k !== start; k = from[k]) squares.push(k)
    const corners = squares.reverse().map((k) => [centre(k % n), centre(Math.floor(k / n))])
    if (open(x1, z1)) corners.push([x1, z1])
    // straighten: from where one stands, go for the furthest corner that can be reached in a straight line
    const way = []
    let [x, z] = [x0, z0]
    let i = 0
    while (i < corners.length) {
      let far = i
      for (let j = corners.length - 1; j > i; j--) if (clear(x, z, corners[j][0], corners[j][1])) { far = j; break }
      way.push(corners[far])
      ;[x, z] = corners[far]
      i = far + 1
    }
    return way
  }

  return { room, open, move, path, nearest: (x, z) => { const k = nearest(x, z); return k < 0 ? null : [centre(k % n), centre(Math.floor(k / n))] } }
}
