import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import content from '../src/content.data.js'
import { BOARD, FRAMES } from '../src/park/layout.js'
import { block, dots, setName } from '../src/park/lettering.js'
import { facts } from './helpers.js'

test('every project has a frame, and every frame a project with a picture', () => {
  assert.deepEqual(FRAMES.map((f) => f.id), content.projects.map((p) => p.id), 'in the same order: the order of the walk')
  assert.deepEqual(facts.frames.map((f) => f.id), FRAMES.map((f) => f.id), 'the built park was made from this layout')
  for (const p of content.projects) {
    assert.ok(existsSync(new URL(`../public${p.picture}`, import.meta.url)), p.picture)
    assert.ok(p.name && p.sign && p.kind && p.when && p.tag && p.pictureAlt && p.live.startsWith('https://') && p.source.startsWith('https://github.com/RahulJindal2006/'), p.id)
  }
})

test('his three frames stand where he put them; the four added ones stand clear of each other', () => {
  const his = FRAMES.filter((f) => !f.added)
  assert.deepEqual(his.map((f) => [f.x, f.z]), [[-42.729, 98.33], [-66.777, 98.33], [-90.363, 98.33]])
  const width = facts.frame.box[1][0] - facts.frame.box[0][0]
  const sorted = [...FRAMES].sort((a, b) => b.x - a.x)
  for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i - 1].x - sorted[i].x >= width + 1.5, `${sorted[i - 1].id} and ${sorted[i].id}`)
})

test('each name fits on its frame\'s board in letters big enough to read: one line, or two for the long ones', () => {
  const width = facts.frame.box[1][0] - facts.frame.box[0][0]
  const room = width - BOARD.margin * 2
  const set = Object.fromEntries(content.projects.map((p) => [p.sign, setName(p.sign, { room, one: BOARD.one, two: BOARD.two })]))
  assert.deepEqual(set['Property Intelligence'].lines, ['PROPERTY', 'INTELLIGENCE'])
  assert.deepEqual(set['telMAX redesign'].lines, ['TELMAX', 'REDESIGN'])
  assert.deepEqual(set['Connect 4'].lines, ['CONNECT 4'])
  for (const [sign, { lines, dot }] of Object.entries(set)) {
    const made = block(lines, { dot })
    assert.ok(lines.length <= 2 && made.width <= room + 1e-6, `${sign}: ${made.width.toFixed(1)} wide in ${room.toFixed(1)}`)
    assert.ok(made.height <= BOARD.height - 0.8, `${sign}: ${made.height.toFixed(2)} tall on a board of ${BOARD.height}`)
    assert.ok(dot >= 0.27, `${sign}: a dot of ${dot.toFixed(3)}, which is 10 pixels a letter where one walks`)
    assert.equal(made.positions.length % 72, 0, 'whole boxes')
  }
  // the short names are all set at one size
  assert.equal(new Set(Object.values(set).filter((s) => s.lines.length === 1).map((s) => s.dot)).size, 1)
})

test('the block letters know every character the names use', () => {
  for (const p of content.projects) for (const ch of p.sign.toUpperCase()) assert.ok(dots(ch).dots.length > 0 || ch === ' ', `"${ch}" in ${p.sign}`)
})

test('the files the page loads are there and small', () => {
  const size = (name) => statSync(new URL(`../public/${name}`, import.meta.url)).size
  assert.ok(size('park/park.glb') < 600_000)
  assert.ok(size('park/ground.webp') < 120_000)
  assert.ok(size('park/walk.png') < 20_000)
  const json = JSON.parse(readFileSync(new URL('../public/park/park.json', import.meta.url)))
  assert.equal(json.trees.length, 20)
  assert.equal(json.flowers.length, 72)
})
