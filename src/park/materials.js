import { Color, MeshDepthMaterial, MeshLambertMaterial, RGBADepthPacking, Vector3 } from 'three'
import { COLOURS, LIGHT, SWAY, VARIETY } from './palette.js'

// One kind of surface for the whole park: matte, lit by the sun and the sky, with three things added to what
// three.js draws by itself:
//
//   shade     every corner of the park carries how shut in it is (worked out once, by tools/pipeline.mjs). Corners
//             deep between things are tinted toward a cool grey. The ground reads the same from a picture of the
//             park seen from above, which is how the soft shade under a hedge or a tree gets there.
//   variety   each leaf block, bush and flower carries a number of its own, and is drawn a little lighter, darker,
//             yellower or bluer by it, so a hedge is not forty copies of one green.
//   wind      leaves and flowers lean with a slow wave that crosses the park. How far depends on how high above the
//             ground a point is, so trunks stay planted.

export const shared = {
  uTime: { value: 0 },
  uWind: { value: 1 }, // 0: still (asked for by "reduce motion")
  uGround: { value: null }, // the picture of the ground's shade
  uGroundSpan: { value: 280 },
  uShade: { value: new Color(LIGHT.shade) },
  uShadeStrength: { value: LIGHT.shadeStrength },
}

// The park is laid out on squares of 6.1 units (the file's own grid). The paving shows them as slabs with a fine
// joint between; the lawns as a mown pattern, one square a shade lighter than the next. Both fade out from far
// away, where they would only flicker.
const SQUARE = '6.10638'
const PAVING = /* glsl */ `
  if ( vUp > 0.5 ) {
    vec2 inSquare = abs( fract( vPlace.xz / ${SQUARE} ) - 0.5 );
    float toJoint = ( 0.5 - max( inSquare.x, inSquare.y ) ) * ${SQUARE};
    float grain = fwidth( toJoint );
    float joint = 1.0 - smoothstep( 0.05, 0.05 + max( 0.06, grain * 1.5 ), toJoint );
    diffuseColor.rgb *= 1.0 - 0.085 * joint * clamp( 0.35 / max( grain, 0.001 ), 0.0, 1.0 );
    vec2 slab = floor( vPlace.xz / ${SQUARE} );
    diffuseColor.rgb *= 1.0 + 0.03 * ( fract( sin( dot( slab, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 );
  }`
const MOWN = /* glsl */ `
  if ( vUp > 0.5 ) {
    vec2 square = floor( vPlace.xz / ${SQUARE} );
    diffuseColor.rgb *= 1.0 + 0.045 * ( mod( square.x + square.y, 2.0 ) - 0.5 );
  }`

const WIND = /* glsl */ `
  // a point's lean in the wind: two slow waves that travel across the park, scaled by height above the ground
  vec3 windLean( vec3 p, vec3 sway ) {
    float h = clamp( ( p.y - sway.z ) / ( sway.y - sway.z ), 0.0, 1.0 );
    float amount = sway.x * uWind * h * h;
    float a = sin( uTime * 0.9 + p.x * 0.045 + p.z * 0.03 );
    float b = sin( uTime * 1.7 + p.x * 0.11 - p.z * 0.07 + 1.3 );
    return vec3( ( a + b * 0.35 ) * amount, 0.0, ( a * 0.6 - b * 0.3 ) * amount );
  }
`

function extend(material, { sway = null, variety = 0, ground = false, pattern = 0, depth = false }) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared)
    shader.uniforms.uSway = { value: sway ? new Vector3(sway.reach, sway.top, sway.foot) : new Vector3() }
    shader.uniforms.uVariety = { value: variety }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        attribute float _ao;
        attribute float _v;
        varying float vAo;
        varying float vV;
        varying vec3 vPlace;
        varying float vUp;
        uniform float uTime;
        uniform float uWind;
        uniform vec3 uSway;
        ${WIND}`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        ${sway ? '// (the lean is in the park\'s units; the shape\'s own corners may be stored at another scale)\n        transformed += inverse( mat3( modelMatrix ) ) * windLean( ( modelMatrix * vec4( position, 1.0 ) ).xyz, uSway );' : ''}
        ${depth ? '' : 'vAo = _ao; vV = _v; vPlace = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vUp = normal.y;'}`,
      )
    if (depth) return
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying float vAo;
        varying float vV;
        varying vec3 vPlace;
        varying float vUp;
        uniform sampler2D uGround;
        uniform float uGroundSpan;
        uniform vec3 uShade;
        uniform float uShadeStrength;
        uniform float uVariety;
        uniform float uTime;
        float parkHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
        float parkNoise( vec2 p ) {
          vec2 i = floor( p ), f = fract( p );
          f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( parkHash( i ), parkHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( parkHash( i + vec2( 0.0, 1.0 ) ), parkHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
        }`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          float open = vAo;
          ${ground ? 'if ( vUp > 0.5 ) open = texture2D( uGround, vPlace.xz / uGroundSpan + 0.5 ).r;' : ''}
          ${pattern === 1 ? PAVING : pattern === 2 ? MOWN : ''}
          open = pow( clamp( open, 0.0, 1.0 ), 1.25 );
          // lighter or darker by its own number, and a little toward yellow or toward blue
          float v = vV - 0.5;
          diffuseColor.rgb *= 1.0 + v * uVariety * 1.3;
          diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 1.1, 1.04, 0.86 ), clamp( v * 2.0, 0.0, 1.0 ) * uVariety * 1.6 );
          diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.9, 0.98, 1.1 ), clamp( -v * 2.0, 0.0, 1.0 ) * uVariety * 1.6 );
          diffuseColor.rgb *= mix( mix( vec3( 1.0 ), uShade, uShadeStrength ), vec3( 1.0 ), open );
          // the shade of slow clouds, drifting across the park
          vec2 sky = vPlace.xz * 0.0085 + vec2( uTime * 0.016, uTime * 0.007 );
          float cloud = parkNoise( sky ) * 0.65 + parkNoise( sky * 2.3 + 7.0 ) * 0.35;
          diffuseColor.rgb *= 1.0 - 0.11 * smoothstep( 0.5, 0.74, cloud );
        }`,
      )
  }
  material.customProgramCacheKey = () => `park:${sway ? 's' : ''}${variety ? 'v' : ''}${ground ? 'g' : ''}${pattern}${depth ? 'd' : ''}`
  return material
}

/** The material for one kind of thing in the park ("hedge", "sand", ...). */
export function materialFor(role) {
  const options = { sway: SWAY[role] || null, variety: VARIETY[role] || 0, ground: role === 'sand' || role === 'lawn' || role === 'basin', pattern: role === 'sand' ? 1 : role === 'lawn' ? 2 : 0 }
  const material = extend(new MeshLambertMaterial({ color: new Color(COLOURS[role] || '#ff00ff') }), options)
  material.name = role
  // what casts the shadow has to lean with the wind too
  if (options.sway) material.userData.depth = extend(new MeshDepthMaterial({ depthPacking: RGBADepthPacking }), { ...options, depth: true })
  return material
}

/** A plain matte surface in one of the palette's colours, for things the site adds (the plinth, the walker). */
export function plain(name) {
  const material = new MeshLambertMaterial({ color: new Color(COLOURS[name] || name) })
  material.name = name
  return material
}
