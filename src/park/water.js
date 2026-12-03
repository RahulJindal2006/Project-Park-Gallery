import { BoxGeometry, Color, InstancedBufferAttribute, InstancedMesh, MeshBasicMaterial, MeshLambertMaterial, Object3D } from 'three'
import { shared } from './materials.js'

// The fountain's water. The shape is his (a low mound of water running down from the statue to the basin's rim).
// What is added is how it is drawn: rings that travel outward from the statue in squares, the way the park is
// built in blocks, a paler edge where the water meets stone, and glints that come and go. And a jet: small blocks
// of water thrown up from the top of the statue that fall back in arcs.

const DEEP = '#3F9FCB'
const SHALLOW = '#7CCBE6'
const POOL = { x0: 37.1, x1: 70.0, z0: 51.0, z1: 77.3 } // the water's edge, from the file
const STATUE = { x: 53.55, z: 64.15, top: 16.3, half: [2.6, 2.2] }

export function makeWater(mesh) {
  const material = new MeshLambertMaterial({ color: new Color('#ffffff') })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime
    shader.uniforms.uWind = shared.uWind
    shader.uniforms.uDeep = { value: new Color(DEEP) }
    shader.uniforms.uShallow = { value: new Color(SHALLOW) }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = ( modelMatrix * vec4( position, 1.0 ) ).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vPlace;
        uniform float uTime;
        uniform float uWind;
        uniform vec3 uDeep;
        uniform vec3 uShallow;
        float hash21( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          // the water is drawn in squares of this size, like everything else here
          vec2 cell = floor( vPlace.xz / 0.82 );
          vec2 p = ( cell + 0.5 ) * 0.82;
          vec2 fromStatue = abs( p - vec2( ${STATUE.x.toFixed(2)}, ${STATUE.z.toFixed(2)} ) ) - vec2( ${STATUE.half[0].toFixed(1)}, ${STATUE.half[1].toFixed(1)} );
          float away = max( fromStatue.x, fromStatue.y );           // square rings
          float edge = min( min( p.x - ${POOL.x0.toFixed(1)}, ${POOL.x1.toFixed(1)} - p.x ), min( p.y - ${POOL.z0.toFixed(1)}, ${POOL.z1.toFixed(1)} - p.y ) ); // p.y is the park's z
          float t = uTime * uWind;
          float ring = sin( away * 0.95 - t * 2.4 );
          float ripple = smoothstep( 0.72, 0.98, ring ) * smoothstep( 16.0, 2.0, away );
          vec3 water = mix( uDeep, uShallow, smoothstep( 9.0, 0.0, edge ) * 0.55 + smoothstep( 6.0, 0.0, away ) * 0.3 );
          water = mix( water, uShallow * 1.12, ripple * 0.75 );
          // a paler line of foam against the stone, that breathes
          float foam = step( edge, 0.82 + 0.5 * step( 0.55, hash21( cell + floor( t * 1.5 ) ) ) );
          foam = max( foam, step( away, 0.5 ) );
          water = mix( water, vec3( 0.93, 0.98, 1.0 ), foam * 0.8 );
          // glints: a few squares light up for a moment
          float glint = step( 0.988, hash21( cell + floor( t * 3.0 ) * 7.0 ) );
          water = mix( water, vec3( 1.0 ), glint * 0.9 );
          diffuseColor.rgb = water;
        }`,
      )
  }
  material.customProgramCacheKey = () => 'park:water'
  mesh.material = material
  mesh.receiveShadow = true
  mesh.castShadow = false
  mesh.name = 'water'
  return mesh
}

/** The jet: blocks of water that leave the statue's top and fall into the pool. All of it is worked out on the
 *  graphics card from each block's own starting numbers, so it costs the page nothing as it runs. */
export function makeJet(count = 44) {
  const geometry = new BoxGeometry(0.62, 0.62, 0.62)
  const seed = new Float32Array(count * 4)
  let s = 7
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < count; i++) seed.set([rnd(), rnd() * Math.PI * 2, 0.55 + rnd() * 0.45, rnd()], i * 4)
  geometry.setAttribute('seed', new InstancedBufferAttribute(seed, 4))
  const material = new MeshBasicMaterial({ color: new Color('#EAF7FF'), transparent: true, opacity: 0.95 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime
    shader.uniforms.uWind = shared.uWind
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 seed;\nuniform float uTime;\nuniform float uWind;')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        {
          float life = 1.55;                                   // seconds from leaving the top to reaching the water
          float u = fract( uTime * uWind / life + seed.x );
          float tt = u * life;
          vec2 dir = vec2( cos( seed.y ), sin( seed.y ) );
          float out_ = 5.2 * seed.z;                           // how fast it leaves sideways
          float up = 11.5 + 3.0 * seed.w;
          vec3 at = vec3( ${STATUE.x.toFixed(2)}, ${STATUE.top.toFixed(1)}, ${STATUE.z.toFixed(2)} );
          at.xz += dir * out_ * tt;
          at.y += up * tt - 0.5 * 21.0 * tt * tt;
          float size = mix( 1.0, 0.45, u ) * step( 0.02, u ) * ( uWind > 0.0 ? 1.0 : 0.0 );
          transformed = transformed * size + at;
        }`,
      )
  }
  material.customProgramCacheKey = () => 'park:jet'
  const jet = new InstancedMesh(geometry, material, count)
  const still = new Object3D()
  for (let i = 0; i < count; i++) jet.setMatrixAt(i, still.matrix)
  jet.frustumCulled = false
  jet.name = 'jet'
  return jet
}
