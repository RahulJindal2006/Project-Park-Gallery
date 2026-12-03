// Where one can walk: the lawns, less whatever stands on or beside them.
//
// The park is cut into squares of CELL units seen from above. A square is lawn if the lawn lies under it, and blocked if
// any other part of the park has a triangle over it between ankle and head height (the raised paving beside a lawn
// is such a part, so one cannot walk through its edge). What is left, pulled back from every edge by the walker's
// width, is where the walker's middle may be.
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'

export const CELL = 1
export const HALF = 140 // the map covers -HALF..HALF on both axes
export const LAWN_Y = -3.2

function bvhOf(parts) {
  let nv = 0, ni = 0
  for (const p of parts) { nv += p.positions.length / 3; ni += p.index.length }
  const positions = new Float32Array(nv * 3), index = new Uint32Array(ni)
  let ov = 0, oi = 0
  for (const p of parts) { positions.set(p.positions, ov * 3); for (let i = 0; i < p.index.length; i++) index[oi + i] = p.index[i] + ov; ov += p.positions.length / 3; oi += p.index.length }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(positions, 3)); g.setIndex(new THREE.BufferAttribute(index, 1))
  return new MeshBVH(g)
}
export { bvhOf }

/** lawn[i] = 1 where the lawn is; blocked[i] = 1 where something stands. Row z, column x: i = (z + HALF) * N + (x + HALF), in cells. */
export function survey(parts, obstacles, { low = LAWN_Y + 0.6, high = LAWN_Y + 17 } = {}) {
  const N = Math.round((2 * HALF) / CELL)
  const lawn = new Uint8Array(N * N), blocked = new Uint8Array(N * N)
  const lawnBvh = bvhOf([parts.lawn])
  const ray = new THREE.Ray()
  ray.direction.set(0, -1, 0)
  for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) {
    ray.origin.set(-HALF + (ix + 0.5) * CELL, 50, -HALF + (iz + 0.5) * CELL)
    if (lawnBvh.raycastFirst(ray, THREE.DoubleSide, 0, 100)) lawn[iz * N + ix] = 1
  }
  // every triangle that passes through walking height marks the squares its box covers (its box, to be on the safe side
  // for thin things; the shapes here are all boxes along the axes, so a triangle's box is no bigger than its shape's)
  for (const part of obstacles) {
    const p = part.positions, index = part.index
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3
      const y0 = Math.min(p[a + 1], p[b + 1], p[c + 1]), y1 = Math.max(p[a + 1], p[b + 1], p[c + 1])
      if (y1 < low || y0 > high) continue
      const x0 = Math.min(p[a], p[b], p[c]), x1 = Math.max(p[a], p[b], p[c]), z0 = Math.min(p[a + 2], p[b + 2], p[c + 2]), z1 = Math.max(p[a + 2], p[b + 2], p[c + 2])
      const i0 = Math.max(0, Math.floor((x0 + HALF) / CELL)), i1 = Math.min(N - 1, Math.floor((x1 + HALF) / CELL))
      const j0 = Math.max(0, Math.floor((z0 + HALF) / CELL)), j1 = Math.min(N - 1, Math.floor((z1 + HALF) / CELL))
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) blocked[j * N + i] = 1
    }
  }
  return { N, lawn, blocked }
}

/** For every square, how far (in units) to the nearest square that is not free. Two sweeps, good to a few per cent. */
export function clearance(free, N) {
  const INF = 1e6, d = new Float32Array(N * N)
  for (let i = 0; i < N * N; i++) d[i] = free[i] ? INF : 0
  const pass = (order) => {
    for (const [j, i] of order) {
      const k = j * N + i
      if (!d[k]) continue
      for (const [dj, di, w] of [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.4142], [-1, 1, 1.4142], [1, 0, 1], [0, 1, 1], [1, 1, 1.4142], [1, -1, 1.4142]]) {
        const jj = j + dj, ii = i + di
        const other = jj < 0 || ii < 0 || jj >= N || ii >= N ? 0 : d[jj * N + ii]
        if (other + w < d[k]) d[k] = other + w
      }
    }
  }
  const forward = [], backward = []
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) forward.push([j, i])
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) backward.push([j, i])
  pass(forward); pass(backward); pass(forward); pass(backward)
  for (let i = 0; i < N * N; i++) d[i] *= CELL
  return d
}
