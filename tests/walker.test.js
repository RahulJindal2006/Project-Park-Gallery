import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HEIGHT, HOPS, SPEED, makeWalker, shortest } from '../src/park/walker.js'
import { facts, figure, loadGround } from './helpers.js'

const ground = await loadGround()
const DT = 1 / 60
const run = (walker, seconds, steer = null) => { let s; for (let t = 0; t < seconds; t += DT) s = walker.step(DT, steer); return s }

test('steered, it gets up to speed, hops, and faces where it is going', () => {
  const body = figure()
  const walker = makeWalker(body, ground, facts)
  const z0 = walker.state.z
  let top = 0
  for (let t = 0; t < 0.5; t += DT) { walker.step(DT, [0, 1]); top = Math.max(top, body.position.y - facts.lawnY) }
  assert.ok(walker.state.z - z0 > SPEED * 0.5 * 0.8, `went ${(walker.state.z - z0).toFixed(1)} units north in half a second`)
  assert.ok(Math.abs(top - HEIGHT) < 0.1, `the hop reached ${top.toFixed(2)}`)
  assert.ok(Math.abs(shortest(walker.state.yaw, 0)) < 0.05, 'facing north')
  assert.equal(walker.state.landed, Math.floor(0.5 * HOPS))
})

test('let go, it finishes the hop it is in and then stands quite still', () => {
  const body = figure()
  const walker = makeWalker(body, ground, facts)
  run(walker, 0.4, [0, 1]) // let go in mid air
  assert.ok(walker.state.hop > 0)
  const s = run(walker, 0.6)
  assert.equal(s.hop, 0)
  assert.equal(s.speed, 0)
  assert.equal(body.position.y, facts.lawnY)
  assert.deepEqual([body.scale.x, body.scale.y, body.scale.z], [1, 1, 1])
  assert.ok(run(walker, 0.1).still, 'nothing about it changes any more')
})

test('it walks a way it is given, round what is between, and says when it is there', () => {
  const walker = makeWalker(figure(), ground, facts)
  let there = false
  assert.ok(walker.walkTo(14, 64, () => (there = true)), 'a way to the far side of the fountain')
  for (let t = 0; t < 12 && !there; t += DT) {
    const s = walker.step(DT, null)
    assert.ok(ground.room(s.x, s.z) >= 2.6, `on the lawn at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`)
  }
  assert.ok(there)
  assert.ok(Math.hypot(walker.state.x - 14, walker.state.z - 64) < 1)
  walker.face(14, 100)
  run(walker, 0.6)
  assert.ok(Math.abs(shortest(walker.state.yaw, 0)) < 0.02, 'turned to look north')
})

test('taking the keys while it follows a way puts it back in one\'s own hands', () => {
  const walker = makeWalker(figure(), ground, facts)
  walker.walkTo(14, 64)
  run(walker, 0.3)
  walker.step(DT, [1, 0])
  assert.equal(walker.state.way, null)
})

test('asked for less motion, it goes without hopping', () => {
  const body = figure()
  const walker = makeWalker(body, ground, facts, { flat: true })
  for (let t = 0; t < 0.5; t += DT) {
    walker.step(DT, [0, 1])
    assert.equal(body.position.y, facts.lawnY)
    assert.equal(body.scale.y, 1)
  }
})

test('the same walk takes the same time whatever the frame rate', () => {
  const at = (hz) => { const w = makeWalker(figure(), ground, facts); for (let i = 0; i < hz; i++) w.step(1 / hz, [-1, 0]); return w.state.x }
  const [slow, fast] = [at(30), at(120)]
  assert.ok(Math.abs(slow - fast) < 1.2, `after one second: ${slow.toFixed(2)} at 30 a second, ${fast.toFixed(2)} at 120`)
})
