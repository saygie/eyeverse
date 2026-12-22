import { dream as motion } from '../universe/dream.ts'
import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { HalfFloatType, Uniform, Vector2, type WebGLRenderer } from 'three'
import {
  BlendFunction, BloomEffect, Effect, EffectAttribute, EffectComposer, EffectPass, RenderPass,
} from 'postprocessing'
import { settings, type Tier } from '../core/quality.ts'
import { session } from '../core/session.ts'
import { shared } from '../core/uniforms.ts'
import { smoothstep } from '../core/math.ts'
import { pose } from '../core/Director.tsx'

/** Lateral colour from the lens. Strongest in the corners and after a clap. */
class Prism extends Effect {
  constructor() {
    super('Prism', /* glsl */ `
      uniform float amount; uniform float twist; uniform float ending;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec2 d = uv - 0.5; vec2 o = d * dot(d, d) * amount;
        if (abs(twist) > 0.0) {
          float angle = twist * (1.0 - smoothstep(0.0, 0.5, length(d)));
          float cs = cos(angle), sn = sin(angle);
          vec2 q = 0.5 + mat2(cs,-sn,sn,cs)*d;
          if (ending > 1.5) {
            // Fold into a narrow, rippling horizontal seam.
            q = uv + vec2(0.045*sin(d.y*38.0+twist), d.y*1.6)*abs(angle);
          } else if (ending > 0.5) {
            // Separate into rotating shards along radial fractures.
            float sector = floor(atan(d.y,d.x)*2.55);
            q = uv + vec2(cos(sector*13.1),sin(sector*13.1))*angle*0.085;
          }
          outputColor = vec4(texture2D(inputBuffer,q+o).r,texture2D(inputBuffer,q).g,texture2D(inputBuffer,q-o).b,inputColor.a);
          return;
        }
        outputColor = vec4(texture2D(inputBuffer, uv + o).r, inputColor.g, texture2D(inputBuffer, uv - o).b, inputColor.a);
      }`, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map([['ending', new Uniform(0)], ['twist', new Uniform(0)], ['amount', new Uniform(0)]]),
    })
  }
}
/** Tone curve, vignette and film grain. */
class Finish extends Effect {
  constructor() {
    super('Finish', /* glsl */ `
      uniform float hue; uniform float depthMix; uniform float vanish; uniform float pinch; uniform float clock; uniform float dark; uniform float dream; uniform float hush; uniform vec2 pixels;
      float g(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + clock * 43.1) * 43758.5453); }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = inputColor.rgb; vec2 d = (uv - 0.5) * vec2(1.0, 0.86);
        c *= mix(1.0, smoothstep(0.86, 0.22, length(d)), dark);
        if (dream > 0.0) {
          float l = dot(c,vec3(0.5,0.32,0.18));
          vec3 ink = vec3(0.86,0.056,0.052) * l + vec3(0.31,0.26,0.105)*l*l/(0.65+l);
          vec3 tint = 0.53 + 0.47*cos(6.283185*(hue+vec3(0.0,0.667,0.333)));
          vec3 frost = mix(tint, tint.gbr, 0.48) * l*l/(0.8+l);
          vec3 realmColor = tint*l*0.92 + frost*0.65 + c*0.05;
          c = mix(c, mix(ink + 0.24*c, realmColor, depthMix) * hush, dream);
        }
        // Leaves everything below the shoulder as it was lit, then rolls off
        // towards white. The usual filmic toe would tint the skin.
        float peak = max(c.r, max(c.g, c.b)), shoulder = 0.72;
        if (peak > shoulder) {
          float k = 1.0 - shoulder, top = 1.0 - k * k / (peak + k - shoulder);
          c = mix(c * top / peak, vec3(top), 1.0 - 1.0 / (0.09 * (peak - top) + 1.0));
        }
        float n = g(floor(uv * pixels)) - 0.5;
        c += n * (0.006 + 0.010 * sqrt(clamp(dot(c, vec3(0.333)), 0.0, 1.0)));
        float edge = smoothstep(0.72, 1.04, length(uv - 0.5) + pinch);
        outputColor = vec4(max(c, 0.0) * (1.0 - vanish) * (1.0 - edge), inputColor.a);
      }`, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform>([['hue', new Uniform(0)], ['depthMix', new Uniform(0)], ['vanish', new Uniform(0)], ['pinch', new Uniform(0)], ['dream', new Uniform(0)], ['hush', new Uniform(1)], ['clock', new Uniform(0)], ['dark', new Uniform(0.5)], ['pixels', new Uniform(new Vector2(1, 1))]]),
    })
  }
}

export function Post({ tier }: { tier: Tier }) {
  const { gl, scene, camera, size, viewport } = useThree()
  const quality = settings[tier]
  const chain = useMemo(() => {
    const composer = new EffectComposer(gl as WebGLRenderer, {
      frameBufferType: HalfFloatType,
      multisampling: quality.samples,
      stencilBuffer: false,
    })
    const bloom = new BloomEffect({
      mipmapBlur: true, levels: quality.bloom, intensity: 0.5, radius: 0.6,
      luminanceThreshold: 0.82, luminanceSmoothing: 0.28,
    })
    const prism = new Prism()
    const finish = new Finish()
    composer.addPass(new RenderPass(scene, camera))
    composer.addPass(new EffectPass(camera, prism, bloom, finish))
    return { composer, bloom, prism, finish }
  }, [gl, scene, camera, quality.samples, quality.bloom])
  useEffect(() => () => chain.composer.dispose(), [chain])
  useEffect(() => {
    chain.composer.setSize(size.width, size.height, false)
    ;(chain.finish.uniforms.get('pixels')!.value as Vector2).set(size.width * viewport.dpr, size.height * viewport.dpr)
  }, [chain, size, viewport.dpr])

  useFrame((_, delta) => {
    const { reactor } = session
    const speed = smoothstep(0.42, 0.56, session.progress) * (1 - smoothstep(0.58, 0.74, session.progress))
    // The iris itself gets brighter with a loud voice. Its glow must not follow,
    // or a grey veil would settle over the black of the pupil.
    chain.bloom.intensity =
      0.42 + 0.12 * pose.cosmos + 0.45 * pose.tunnel * (1 - pose.cosmos) + 0.12 * reactor.snap - 0.16 * reactor.loud * (1 - pose.cosmos)
    chain.prism.uniforms.get('amount')!.value = session.calm ? 0.004 : 0.008 + 0.09 * reactor.punch + 0.022 * speed
    const { end, hue, spin } = motion.realm
    const distortion = motion.scatter ** 3 * (motion.time - 7.8) * spin
    chain.prism.uniforms.get('ending')!.value = motion.scatter > 0 ? end : 0
    chain.prism.uniforms.get('twist')!.value = motion.surge * 0.36 + distortion * (end === 0 ? 2.5 : 1.2)
    chain.finish.uniforms.get('hue')!.value = hue
    chain.finish.uniforms.get('depthMix')!.value = motion.depth
    chain.finish.uniforms.get('vanish')!.value = motion.darkness
    chain.finish.uniforms.get('pinch')!.value = motion.collapse
    chain.finish.uniforms.get('clock')!.value = shared.uTime.value % 10
    chain.finish.uniforms.get('dark')!.value = 0.28 + 0.3 * pose.cosmos
    const dream = shared.uSnake.value * smoothstep(0.2, 0.47, session.progress)
    chain.finish.uniforms.get('dream')!.value = dream
    chain.finish.uniforms.get('hush')!.value = 0.64 / (1 + 4 * reactor.level + 2 * reactor.loud + reactor.snap)
    chain.bloom.intensity *= 1 - 0.7 * dream
    chain.composer.render(delta)
  }, 1)
  return null
}
