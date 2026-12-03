import { BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedBufferAttribute, InstancedMesh, MeshBasicMaterial, MeshLambertMaterial, Object3D } from 'three'
import { shared } from './materials.js'

// The park's own slow life: butterflies over the flowers, a leaf now and then from a tree, and the dust the walker
// kicks up when it lands. None of it is in the Blender file; it is all made here, in the same blocks.
//
// The butterflies and the leaves are moved on the graphics card from numbers each one is given once, so they cost
// the page nothing while they run. With "reduce motion" they are not there at all.

let seed = 20261203
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)

/** Butterflies: two square wings that beat, each wandering round a flower of its own. */
export function makeButterflies(flowers, count = 9) {
  // one wing each side of the body; the corner number says which side (-1 or 1), so the two can beat against each other
  const positions = [], sides = []
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? -0.62 : 0.04, x1 = side < 0 ? -0.04 : 0.62
    positions.push(x0, 0, -0.34, x1, 0, -0.34, x1, 0, 0.34, x0, 0, -0.34, x1, 0, 0.34, x0, 0, 0.34)
    for (let i = 0; i < 6; i++) sides.push(side)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(positions), 3))
  geometry.setAttribute('side', new BufferAttribute(Float32Array.from(sides), 1))
  const home = new Float32Array(count * 4), tint = new Float32Array(count * 3)
  const colours = ['#F6C445', '#FFFFFF', '#F28C38', '#FFE9A8']
  for (let i = 0; i < count; i++) {
    const [x, z] = flowers[Math.floor(rnd() * flowers.length)]
    home.set([x, 6.5 + rnd() * 3.5, z, rnd() * 100], i * 4)
    tint.set(new Color(colours[i % colours.length]).toArray(), i * 3)
  }
  geometry.setAttribute('home', new InstancedBufferAttribute(home, 4))
  geometry.setAttribute('tint', new InstancedBufferAttribute(tint, 3))
  const material = new MeshBasicMaterial({ side: DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float side;\nattribute vec4 home;\nattribute vec3 tint;\nvarying vec3 vTint;\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        {
          float t = uTime + home.w;
          // where it is: a slow loop round its flower, never quite the same twice
          vec3 at = home.xyz + vec3( sin( t * 0.43 ) * 5.5 + sin( t * 1.31 ) * 1.6, sin( t * 0.9 ) * 1.4 + sin( t * 2.7 ) * 0.4, cos( t * 0.37 ) * 5.0 + cos( t * 1.13 ) * 1.4 );
          // which way it faces: along the way it is going
          vec2 going = vec2( cos( t * 0.43 ) * 2.4 + cos( t * 1.31 ) * 2.1, - sin( t * 0.37 ) * 1.85 - sin( t * 1.13 ) * 1.6 );
          float turn = atan( going.x, going.y );
          float beat = sin( t * 17.0 ) * 0.95 + 0.25;           // the wings, up and down
          // each wing swings about the body: its tip rises as it folds in (side is which wing; both rise together)
          vec3 p = vec3( transformed.x * cos( beat ), abs( transformed.x ) * sin( beat ) * step( 0.0, side * transformed.x ), transformed.z );
          float ct = cos( turn ), st = sin( turn );
          transformed = vec3( p.x * ct + p.z * st, p.y, - p.x * st + p.z * ct ) * 1.25 + at;
          vTint = tint;
        }`,
      )
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vTint;')
  }
  material.customProgramCacheKey = () => 'park:butterfly'
  const mesh = new InstancedMesh(geometry, material, count)
  const still = new Object3D()
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, still.matrix)
  mesh.frustumCulled = false
  mesh.name = 'butterflies'
  return mesh
}

/** Leaves: now and then one comes down from a tree, turning as it falls, and is gone when it reaches the ground. */
export function makeLeaves(trees, lawnY, count = 26) {
  const geometry = new BoxGeometry(0.85, 0.12, 0.85)
  const from = new Float32Array(count * 4), how = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const [x, z, top] = trees[Math.floor(rnd() * trees.length)]
    from.set([x + (rnd() - 0.5) * 9, top + 2, z + (rnd() - 0.5) * 9, rnd()], i * 4)
    how.set([7 + rnd() * 6, rnd() * 6.28, rnd()], i * 3) // seconds to fall, a turn of its own, which green
  }
  geometry.setAttribute('from', new InstancedBufferAttribute(from, 4))
  geometry.setAttribute('how', new InstancedBufferAttribute(how, 3))
  const material = new MeshLambertMaterial({ color: new Color('#ffffff') })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime
    shader.uniforms.uFloor = { value: lawnY }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 from;\nattribute vec3 how;\nvarying float vGreen;\nuniform float uTime;\nuniform float uFloor;')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        {
          // most of the time a leaf is waiting its turn (and is drawn with no size); for the rest it falls
          float cycle = how.x * 3.2;
          float u = fract( uTime / cycle + from.w ) * 3.2;
          float falling = step( u, 1.0 );
          float drop = from.y - uFloor;
          vec3 at = from.xyz;
          at.y -= drop * u * ( 0.55 + 0.45 * u );
          at.x += sin( u * 9.0 + how.y ) * 2.2 + u * 5.0;
          at.z += cos( u * 7.0 + how.y ) * 1.8 - u * 2.0;
          float spin = u * 11.0 + how.y;
          float c = cos( spin ), s = sin( spin );
          vec3 p = transformed;
          p = vec3( p.x * c - p.y * s, p.x * s + p.y * c, p.z );
          p = vec3( p.x, p.y * c - p.z * s, p.y * s + p.z * c );
          float size = falling * smoothstep( 0.0, 0.06, u ) * smoothstep( 1.0, 0.9, u );
          transformed = p * size + at;
          vGreen = how.z;
        }`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGreen;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix( vec3( 0.24, 0.6, 0.3 ), vec3( 0.66, 0.74, 0.25 ), vGreen );')
  }
  material.customProgramCacheKey = () => 'park:leaf'
  const mesh = new InstancedMesh(geometry, material, count)
  const still = new Object3D()
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, still.matrix)
  mesh.frustumCulled = false
  mesh.name = 'leaves'
  return mesh
}

/** Dust: a few small blocks thrown out from under the walker's feet at each landing. Moved by the page (there are
 *  never more than a handful). `puff(x, y, z)` starts one; `step(dt)` moves them and says whether any are left. */
export function makeDust(count = 18) {
  const mesh = new InstancedMesh(new BoxGeometry(0.5, 0.5, 0.5), new MeshLambertMaterial({ color: new Color('#DCE9C4') }), count)
  mesh.frustumCulled = false
  mesh.name = 'dust'
  const bits = Array.from({ length: count }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }))
  const o = new Object3D()
  const hide = () => { o.scale.setScalar(0); o.updateMatrix() }
  hide()
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, o.matrix)
  let next = 0
  function puff(x, y, z, n = 5) {
    for (let k = 0; k < n; k++) {
      const b = bits[next++ % count]
      const a = rnd() * Math.PI * 2, v = 3 + rnd() * 4
      Object.assign(b, { life: 1, x, y: y + 0.3, z, vx: Math.cos(a) * v, vy: 2.5 + rnd() * 3, vz: Math.sin(a) * v })
    }
  }
  function step(dt) {
    let alive = false
    bits.forEach((b, i) => {
      if (b.life <= 0) return
      b.life -= dt / 0.42
      b.vy -= 16 * dt
      b.x += b.vx * dt
      b.y += b.vy * dt
      b.z += b.vz * dt
      if (b.life > 0) {
        alive = true
        o.position.set(b.x, b.y, b.z)
        o.scale.setScalar(Math.max(0, b.life))
        o.updateMatrix()
      } else hide()
      mesh.setMatrixAt(i, o.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    return alive
  }
  return { mesh, puff, step }
}
