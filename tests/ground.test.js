import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RADIUS } from '../src/park/ground.js'
import { facts, loadGround } from './helpers.js'

const ground = await loadGround()

test('one can stand where the walker starts, and not in a hedge, on the paving or off the park', () => {
  assert.ok(ground.open(facts.start.x, facts.start.z))
  assert.ok(!ground.open(60, 114), 'the hedge north of the fountain lawn')
  assert.ok(!ground.open(53.5, 64), 'the fountain')
  assert.ok(!ground.open(0, -50), 'the flower bed, which is raised')
  assert.ok(!ground.open(200, 200), 'off the park')
  assert.equal(ground.room(500, 0), 0)
})

test('walking into a hedge stops at it, and walking along one slides', () => {
  // north from the start: the lawn ends at z = 103.8
  let [x, z] = [facts.start.x, facts.start.z]
  for (let i = 0; i < 200; i++) [x, z] = ground.move(x, z, 0, 0.5)
  assert.ok(z > 98 && z < 103.8 - RADIUS + 0.6, `stopped at z = ${z.toFixed(2)}`)
  assert.ok(ground.open(x, z))
  // pushing north-west against that edge moves west along it
  const [x2, z2] = ground.move(x, z, 3, 3)
  assert.ok(x2 > x + 2 && Math.abs(z2 - z) < 0.7, `slid to ${x2.toFixed(2)}, ${z2.toFixed(2)}`)
})

test('however one pushes, one stays where one can stand', () => {
  let [x, z] = [facts.start.x, facts.start.z]
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 4000; i++) {
    const a = rnd() * Math.PI * 2, d = rnd() * 2.4
    ;[x, z] = ground.move(x, z, Math.cos(a) * d, Math.sin(a) * d)
    assert.ok(ground.room(x, z) >= RADIUS - 0.05, `step ${i}: at ${x.toFixed(2)}, ${z.toFixed(2)} with ${ground.room(x, z).toFixed(2)} of room`)
  }
})

test('there is a way from the start to the lawn in front of every frame, and it never leaves the lawn', () => {
  for (const frame of facts.frames) {
    const spot = ground.nearest(frame.x - 9, frame.z + facts.frame.box[0][2] - 10)
    assert.ok(spot, frame.id)
    const way = ground.path(facts.start.x, facts.start.z, spot[0], spot[1])
    assert.ok(way && way.length, `a way to ${frame.id}`)
    let [x, z] = [facts.start.x, facts.start.z]
    let length = 0
    for (const [nx, nz] of way) {
      const steps = Math.ceil(Math.hypot(nx - x, nz - z))
      for (let i = 1; i <= steps; i++) {
        const px = x + ((nx - x) * i) / steps, pz = z + ((nz - z) * i) / steps
        assert.ok(ground.room(px, pz) >= RADIUS, `${frame.id}: the way leaves the lawn at ${px.toFixed(1)}, ${pz.toFixed(1)}`)
      }
      length += Math.hypot(nx - x, nz - z)
      ;[x, z] = [nx, nz]
    }
    assert.ok(Math.hypot(x - spot[0], z - spot[1]) < 0.01, 'it ends at the spot')
    // not much longer than walking the same way square by square would be
    assert.ok(length < 700, `${frame.id}: ${length.toFixed(0)} units`)
  }
})

test('a way to somewhere one cannot stand goes to the nearest place one can', () => {
  const way = ground.path(facts.start.x, facts.start.z, 53.5, 64) // the middle of the fountain
  assert.ok(way && way.length)
  const [x, z] = way[way.length - 1]
  assert.ok(ground.open(x, z))
  assert.ok(Math.hypot(x - 53.5, z - 64) < 30)
})

test('the straightened way is not far off the shortest one', () => {
  // round the fountain plaza: from its west side to its east side
  const way = ground.path(90, 64, 14, 64)
  let [x, z] = [90, 64], length = 0
  for (const [nx, nz] of way) { length += Math.hypot(nx - x, nz - z); [x, z] = [nx, nz] }
  // straight across is 76, but the plaza is in the way: going round its nearer end is about 76 + 2 * 25
  assert.ok(length > 76 && length < 140, `${length.toFixed(1)} units, ${way.length} corners`)
  assert.ok(way.length <= 6, 'a few straight stretches, not one for every square')
})
