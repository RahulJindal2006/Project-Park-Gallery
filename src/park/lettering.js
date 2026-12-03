// Block letters for the park's signs: each dot of a 5 by 7 letter becomes a small box, the way the park itself is
// built. Capitals, figures and a little punctuation.
const ROWS = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110', C: '01111 10000 10000 10000 10000 10000 01111',
  D: '11110 10001 10001 10001 10001 10001 11110', E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01111 10000 10000 10011 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001', I: '111 010 010 010 010 010 111',
  J: '00111 00001 00001 00001 00001 10001 01110', K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 10101 10011 10001 10001 10001', O: '01110 10001 10001 10001 10001 10001 01110',
  P: '11110 10001 10001 11110 10000 10000 10000', Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100', U: '10001 10001 10001 10001 10001 10001 01110',
  V: '10001 10001 10001 10001 10001 01010 00100', W: '10001 10001 10001 10101 10101 11011 10001', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
  0: '01110 10001 10011 10101 11001 10001 01110', 1: '010 110 010 010 010 010 111', 2: '01110 10001 00001 00010 00100 01000 11111',
  3: '11110 00001 00001 01110 00001 00001 11110', 4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
  6: '01110 10000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000', 8: '01110 10001 10001 01110 10001 10001 01110',
  9: '01110 10001 10001 01111 00001 00001 01110', ' ': '000 000 000 000 000 000 000', '.': '0 0 0 0 0 0 1', '-': '000 000 000 111 000 000 000',
  '&': '01100 10010 10100 01000 10101 10010 01101', "'": '1 1 0 0 0 0 0', '(': '01 10 10 10 10 10 01', ')': '10 01 01 01 01 01 10', '+': '000 000 010 111 010 000 000',
}
export const HEIGHT = 7

/** The dots of a line of text: [column, row from the top] for each, and how many columns the line takes. */
export function dots(text) {
  const out = []
  let x = 0
  for (const ch of text.toUpperCase()) {
    const rows = (ROWS[ch] || ROWS[' ']).split(' ')
    rows.forEach((row, r) => [...row].forEach((bit, c) => bit === '1' && out.push([x + c, r])))
    x += rows[0].length + 1
  }
  return { dots: out, columns: Math.max(0, x - 1) }
}

/**
 * Boxes for a line of text, centred on the origin, facing -z (toward the park's camera), standing in the x-y plane.
 * `dot` is the size of one dot, `depth` how far the letters stand out. Returns flat arrays for a geometry.
 * x runs to the left as the camera sees it, so the text reads left to right from there.
 */
export function letters(text, { dot = 0.22, depth = 0.25, maxWidth = Infinity } = {}) {
  const { dots: list, columns } = dots(text)
  if (columns * dot > maxWidth) dot = maxWidth / columns
  const positions = [], normals = [], index = []
  const w = columns * dot, h = HEIGHT * dot
  // run together the dots that sit side by side in a row, so a letter is a few bars and not dozens of boxes
  const rows = new Map()
  for (const [c, r] of list) rows.set(r, (rows.get(r) || []).concat(c))
  for (const [r, cols] of rows) {
    cols.sort((a, b) => a - b)
    let start = cols[0], prev = cols[0]
    const bar = (c0, c1) => {
      const x0 = w / 2 - c0 * dot, x1 = w / 2 - (c1 + 1) * dot // reads left to right from the camera's side
      const y1 = h / 2 - r * dot, y0 = y1 - dot
      boxInto(positions, normals, index, Math.min(x0, x1), y0, -depth, Math.max(x0, x1), y1, 0)
    }
    for (let i = 1; i <= cols.length; i++) {
      if (i === cols.length || cols[i] !== prev + 1) { bar(start, prev); start = cols[i] }
      prev = cols[i]
    }
  }
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), index: Uint32Array.from(index), width: w, height: h, dot }
}

/**
 * A name set for a board: on one line, or on two when one line would not fit at a size that can be read.
 * `room` is the width there is; `one` and `two` are the sizes of a dot wanted on one line and on two.
 * Returns the lines and the size of a dot for them.
 */
export function setName(text, { room, one, two }) {
  const whole = text.toUpperCase().trim().replace(/\s+/g, ' ')
  const words = whole.split(' ')
  const columns = dots(whole).columns
  if (columns * one <= room || words.length < 2) return { lines: [whole], dot: Math.min(one, room / columns) }
  // break where the two lines come out most alike in width
  let best = null
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
    const widest = Math.max(...lines.map((line) => dots(line).columns))
    if (!best || widest < best.widest) best = { lines, widest }
  }
  return { lines: best.lines, dot: Math.min(two, room / best.widest) }
}

/** Lines of block letters one under the other, the whole centred on the origin. `gap` is in dots. */
export function block(lines, { dot, depth = 0.25, gap = 2 } = {}) {
  const positions = [], normals = [], index = []
  const height = (lines.length * HEIGHT + (lines.length - 1) * gap) * dot
  let width = 0
  lines.forEach((line, i) => {
    const made = letters(line, { dot, depth })
    const lift = height / 2 - (HEIGHT * dot) / 2 - i * (HEIGHT + gap) * dot
    const base = positions.length / 3
    for (let k = 0; k < made.positions.length; k += 3) positions.push(made.positions[k], made.positions[k + 1] + lift, made.positions[k + 2])
    for (const n of made.normals) normals.push(n)
    for (const n of made.index) index.push(n + base)
    width = Math.max(width, made.width)
  })
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), index: Uint32Array.from(index), width, height, dot }
}

const FACES = [
  [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]], [[-1, 0, 0], [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]]],
  [[0, 1, 0], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]]], [[0, -1, 0], [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]]],
  [[0, 0, 1], [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]]], [[0, 0, -1], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]]],
]
export function boxInto(positions, normals, index, x0, y0, z0, x1, y1, z1) {
  for (const [n, corners] of FACES) {
    const base = positions.length / 3
    for (const [a, b, c] of corners) { positions.push(a ? x1 : x0, b ? y1 : y0, c ? z1 : z0); normals.push(...n) }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
}
