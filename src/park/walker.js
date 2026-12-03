// The walker: the small figure Rahul modelled, and how it gets about.
//
// It goes where it is steered (the keys, or a thumb on the screen) or along a way it has been given (a place that
// was clicked, or a frame that was asked for). It hops as it goes, as it did in the first version, and squashes a
// little each time it lands.

export const SPEED = 34 // units a second
export const HOPS = 3.3 // hops a second while moving
export const HEIGHT = 2.1 // how high a hop goes
const TURN = 14 // how briskly it turns to face where it is going

/** The shortest turn from one direction to another, between -half a turn and +half a turn. */
export const shortest = (from, to) => ((((to - from + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI

/**
 * `figure` is what is moved (anything with position, scale and rotation, as a three.js object has); `ground` says
 * where one can stand and finds ways (ground.js); `facts` gives where it starts and how high the lawn is.
 * `flat`: no hopping, for whoever asked their device for less motion.
 */
export function makeWalker(figure, ground, facts, { flat = false } = {}) {
  const state = {
    x: facts.start.x, z: facts.start.z,
    yaw: -Math.PI / 2, // faces along -x at the start, as in the Blender file
    hop: 0, // where in a hop it is: 0 on the ground, 0.5 at the top
    speed: 0,
    moving: false,
    way: null, // corners still to walk to, when it is following a way
    arrived: null, // called once when a way has been walked
    facing: null, // a direction it is turning to while standing
    still: true, // true while nothing about it is changing (so nothing needs drawing for its sake)
    landed: 0, // goes up by one at every landing, for whoever wants to make dust or a sound
  }
  figure.rotation.order = 'YXZ'
  const lawn = facts.lawnY

  function place() {
    const u = state.hop
    const height = flat ? 0 : HEIGHT * 4 * u * (1 - u)
    // squash where it meets the ground, stretch as it leaves it
    const near = Math.min(u, 1 - u)
    const squash = !flat && (state.moving || u > 0) ? 0.13 * Math.exp(-((near / 0.13) ** 2)) : 0
    const stretch = flat ? 0 : 0.07 * Math.sin(Math.PI * u)
    figure.position.set(state.x, lawn + height, state.z)
    figure.scale.set(1 + squash * 0.6 - stretch * 0.4, 1 - squash + stretch, 1 + squash * 0.6 - stretch * 0.4)
    figure.rotation.y = state.yaw
    figure.rotation.x = state.speed > 1 ? 0.07 * (state.speed / SPEED) : 0
  }

  function stop() {
    state.way = null
    state.arrived = null
  }

  /** Walk to a place by the shortest way round whatever is between. Returns false if there is no way. */
  function walkTo(x, z, arrived = null) {
    const way = ground.path(state.x, state.z, x, z)
    if (!way) return false
    state.facing = null
    if (!way.length) {
      if (arrived) arrived() // already there
      return true
    }
    state.way = way
    state.arrived = arrived
    return true
  }

  /** Turn, where it stands, to look at a place. */
  function face(x, z) {
    state.facing = Math.atan2(x - state.x, z - state.z)
  }

  /** One step of time. `steer` is [x, z] in the park's own directions (not longer than 1), or null. */
  function step(dt, steer) {
    let dx = 0, dz = 0
    if (steer && (steer[0] || steer[1])) {
      stop() // steering by hand takes over from a way being followed
      state.facing = null
      ;[dx, dz] = steer
    } else if (state.way) {
      const [tx, tz] = state.way[0]
      if (Math.hypot(tx - state.x, tz - state.z) < Math.max(0.6, SPEED * dt)) state.way.shift()
      if (!state.way.length) {
        const done = state.arrived
        stop()
        if (done) done()
      } else {
        const [nx, nz] = state.way[0]
        const l = Math.hypot(nx - state.x, nz - state.z) || 1
        dx = (nx - state.x) / l
        dz = (nz - state.z) / l
      }
    }
    const wants = dx !== 0 || dz !== 0
    const yawBefore = state.yaw

    const target = wants ? SPEED * Math.min(1, Math.hypot(dx, dz)) : 0
    state.speed += (target - state.speed) * (1 - Math.exp(-dt * (wants ? 16 : 22)))
    if (state.speed < 0.2 && !wants) state.speed = 0
    if (wants) {
      const l = Math.hypot(dx, dz)
      const [nx, nz] = ground.move(state.x, state.z, (dx / l) * state.speed * dt, (dz / l) * state.speed * dt)
      state.x = nx
      state.z = nz
      state.yaw += shortest(state.yaw, Math.atan2(dx, dz)) * (1 - Math.exp(-dt * TURN))
    } else if (state.facing !== null) {
      const turn = shortest(state.yaw, state.facing)
      if (Math.abs(turn) < 0.01) {
        state.yaw = state.facing
        state.facing = null
      } else state.yaw += turn * (1 - Math.exp(-dt * TURN))
    }
    // the hop: keeps going while it moves; when it stops, the hop in the air is finished and no new one begun
    if (wants || state.hop > 0) {
      const next = state.hop + dt * HOPS
      if (next >= 1) {
        state.landed++
        state.hop = wants ? next - 1 : 0
      } else state.hop = next
    }
    state.moving = wants
    state.still = !wants && state.hop === 0 && state.speed === 0 && yawBefore === state.yaw
    place()
    return state
  }

  /** Put it somewhere at once (used by the checks). */
  function put(x, z, yaw = state.yaw) {
    Object.assign(state, { x, z, yaw, hop: 0, speed: 0, moving: false, facing: null })
    stop()
    place()
  }

  place()
  return { state, step, walkTo, stop, put, face }
}
