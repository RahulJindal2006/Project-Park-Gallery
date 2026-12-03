import { HalfFloatType, Vector2, WebGLRenderTarget } from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'

// What makes the park read as a small model: only a band across the picture is sharp, and above and below it the
// picture softens, as it does when a real miniature is photographed up close. The blur is done twice, once along
// each direction, which costs far less than doing it in one go.

const Soften = {
  name: 'Soften',
  uniforms: {
    tDiffuse: { value: null },
    uStep: { value: new Vector2() }, // one pixel, along the direction of this pass
    uFocus: { value: 0.5 }, // where the sharp band is, from the bottom (0) to the top (1) of the picture
    uBand: { value: 0.16 }, // how far from there the picture stays sharp
    uMost: { value: 7 }, // the most blur, in pixels
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uStep;
    uniform float uFocus;
    uniform float uBand;
    uniform float uMost;
    varying vec2 vUv;
    void main() {
      float away = abs( vUv.y - uFocus );
      float radius = uMost * smoothstep( uBand, uBand + 0.36, away );
      if ( radius < 0.35 ) { gl_FragColor = texture2D( tDiffuse, vUv ); return; }
      vec4 sum = vec4( 0.0 );
      float total = 0.0;
      for ( int i = -5; i <= 5; i ++ ) {
        float w = exp( - float( i * i ) / 12.5 );
        sum += texture2D( tDiffuse, vUv + uStep * ( float( i ) * radius / 5.0 ) ) * w;
        total += w;
      }
      gl_FragColor = sum / total;
    }`,
}

// The last step: the picture's colours are set for the screen. Where the park is not, the picture is clear and the
// page shows through; at the soft edge of a shadow it is partly clear. A colour there is kept apart from how clear
// it is while its tone is set, or shadows would come out pale.
const Finish = {
  name: 'Finish',
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D( tDiffuse, vUv );
      float there = texel.a;
      gl_FragColor = vec4( there > 0.0001 ? texel.rgb / there : vec3( 0.0 ), 1.0 );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor = vec4( gl_FragColor.rgb * there, there );
    }`,
}

export function makePost(renderer, scene, camera) {
  const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 })
  const composer = new EffectComposer(renderer, target)
  const first = new RenderPass(scene, camera)
  first.clearAlpha = 0 // nothing is drawn where the park is not: the page shows through
  composer.addPass(first)
  const across = new ShaderPass(Soften)
  const down = new ShaderPass(Soften)
  composer.addPass(across)
  composer.addPass(down)
  composer.addPass(new ShaderPass(Finish))
  return {
    composer,
    size(width, height, ratio) {
      composer.setPixelRatio(ratio)
      composer.setSize(width, height)
      across.uniforms.uStep.value.set(1 / (width * ratio), 0)
      down.uniforms.uStep.value.set(0, 1 / (height * ratio))
    },
    /** focus: where the sharp band sits (0 bottom .. 1 top); band: its half height; most: the most blur in CSS pixels */
    set({ focus, band, most }, ratio) {
      for (const pass of [across, down]) {
        if (focus !== undefined) pass.uniforms.uFocus.value = focus
        if (band !== undefined) pass.uniforms.uBand.value = band
        if (most !== undefined) pass.uniforms.uMost.value = most * ratio
      }
    },
    render() {
      composer.render()
    },
    dispose() {
      composer.dispose()
      target.dispose()
    },
  }
}
