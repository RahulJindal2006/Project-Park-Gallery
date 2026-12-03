// The park's sound, made in the browser as it plays (there is no sound file): a breeze, the fountain when one is
// near it, a bird now and then, the walker's steps, and a slow tune of plucked notes, like a music box left
// somewhere in the park. It is off until asked for, and this file is not fetched until then.

const SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51] // C, D, E, G, A over two octaves

export function makeSound() {
  const Audio = window.AudioContext || window.webkitAudioContext
  if (!Audio) return null
  const ctx = new Audio()
  const out = ctx.createGain()
  out.gain.value = 0
  out.connect(ctx.destination)

  // two seconds of hiss, used for the breeze, the water and the steps
  const hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const data = hiss.getChannelData(0)
  let last = 0
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1
    last = (last + 0.04 * white) / 1.04 // tilted toward the low notes, which is what wind and water sound like
    data[i] = last * 6
  }
  const loop = (filterType, frequency, q = 0.7) => {
    const source = ctx.createBufferSource()
    source.buffer = hiss
    source.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = filterType
    filter.frequency.value = frequency
    filter.Q.value = q
    const gain = ctx.createGain()
    gain.gain.value = 0
    source.connect(filter).connect(gain).connect(out)
    source.start()
    return gain
  }
  const breeze = loop('lowpass', 480)
  const water = loop('bandpass', 2600, 0.6)

  // the tune's notes ring on a little: each is fed back into itself, quieter, a third of a second later
  const echo = ctx.createDelay(1)
  echo.delayTime.value = 0.36
  const again = ctx.createGain()
  again.gain.value = 0.32
  echo.connect(again).connect(echo)
  echo.connect(out)

  function pluck(frequency, when, loud = 0.07) {
    for (const [multiple, level] of [[1, 1], [2, 0.3], [3.01, 0.08]]) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = frequency * multiple
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0, when)
      gain.gain.linearRampToValueAtTime(loud * level, when + 0.006)
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 1.4 / multiple)
      osc.connect(gain)
      gain.connect(out)
      gain.connect(echo)
      osc.start(when)
      osc.stop(when + 1.5)
    }
  }
  function chirp(when) {
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    const from = 2600 + Math.random() * 1400
    osc.frequency.setValueAtTime(from, when)
    osc.frequency.exponentialRampToValueAtTime(from * (0.72 + Math.random() * 0.2), when + 0.09)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, when)
    gain.gain.linearRampToValueAtTime(0.028, when + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.11)
    osc.connect(gain).connect(out)
    osc.start(when)
    osc.stop(when + 0.13)
  }

  // the tune: it wanders up and down the scale a step or two at a time, and rests about one beat in three
  let note = 3, beatAt = 0, birdAt = 0, timer = 0, playing = false
  function ahead() {
    const now = ctx.currentTime
    while (beatAt < now + 0.6) {
      if (Math.random() > 0.36) {
        note = Math.max(0, Math.min(SCALE.length - 1, note + [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)]))
        pluck(SCALE[note], Math.max(now, beatAt))
      }
      beatAt += 0.58
    }
    while (birdAt < now + 0.6) {
      const n = 2 + Math.floor(Math.random() * 3)
      for (let i = 0; i < n; i++) chirp(Math.max(now, birdAt) + i * (0.13 + Math.random() * 0.05))
      birdAt += 5 + Math.random() * 7
    }
  }

  return {
    get on() { return playing },
    async start() {
      await ctx.resume()
      playing = true
      beatAt = ctx.currentTime + 0.3
      birdAt = ctx.currentTime + 2
      out.gain.setTargetAtTime(0.9, ctx.currentTime, 0.4)
      breeze.gain.setTargetAtTime(0.05, ctx.currentTime, 1)
      timer = setInterval(ahead, 200)
      ahead()
    },
    stop() {
      playing = false
      clearInterval(timer)
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.12)
    },
    /** A landing: a soft tap. */
    step() {
      if (!playing) return
      const now = ctx.currentTime
      const source = ctx.createBufferSource()
      source.buffer = hiss
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 700
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.16, now)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07)
      source.connect(filter).connect(gain).connect(out)
      source.start(now, Math.random() * 1.5, 0.08)
    },
    /** How far the walker is from the fountain, in the park's units: the water is heard from about 70 away. */
    fountain(distance) {
      if (!playing) return
      const close = Math.max(0, 1 - distance / 70)
      water.gain.setTargetAtTime(0.085 * close * close, ctx.currentTime, 0.25)
    },
  }
}
