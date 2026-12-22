import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BufferAttribute, BufferGeometry, type Points } from 'three'
import { mulberry } from '../core/math.ts'
import { glow, useGeometry, useMaterial } from '../fx/useMaterial.ts'
import { common } from '../glsl/common.ts'
import { dream } from './dream.ts'

/** Five moving anchors, linked by twisted strands that break into individual sparks. */
const vertex = /* glsl */ `
${common}
uniform vec3 uAnchors[5];
uniform float uPixel;
varying vec3 light;
void main() {
  float seed = position.z;
  int i = int(position.x);
  float t = position.y;
  float clock = uDream.x;
  float scatter = uDream.z;
  float pinch = uDream.w;
  float span = sin(t * 3.141593);
  int stepSize = 1 + int(uRealm.y);
  vec3 a = uAnchors[i], b = uAnchors[(i+stepSize)%5];
  vec3 dir = normalize(b-a+vec3(0.0001));
  vec3 axis = normalize(cross(dir,vec3(0.001,0.0,1.0)));
  vec3 normal = cross(dir,axis);
  float strand = floor(seed*7.0);
  float phase = strand*2.39996 + uRealm.x + clock*uRealm.z*3.0 + t*(5.0+uKnot*(9.0+6.0*uRealm.y));
  vec3 jitter = hash33(position*123.43)-0.5;
  vec3 p = mix(a,b,t);
  float arch = sin(t*6.283185 + float(i)*1.25 + clock*uRealm.z + uRealm.x);
  p += span * (axis*arch*19.0 + normal*12.0*cos(clock+float(i)));
  p += span * (axis*cos(phase)+normal*sin(phase))*(1.2+4.8*uKnot+0.35*strand);
  p += jitter*(0.36 + pow(fract(seed*7.0),6.0)*3.5 + scatter*63.0);
  p += span * scatter * vec3(cos(phase), sin(phase), arch) * (12.0 + 9.0*uRealm.y);
  vec3 eye = (viewMatrix*vec4(p,1.0)).xyz;
  eye.xy = rot(scatter*(clock-7.8)*(0.7+0.3*jitter.x)+pinch*4.0) * eye.xy;
  eye.xy *= 1.0-pinch;
  eye.z = mix(eye.z,-120.0,pinch);
  float pulse = pow(0.5+0.5*cos(t*19.0-clock*6.0+strand),5.0);
  light = mix(vec3(1.1,0.085,0.018),vec3(1.0,0.71,0.35),fract(strand*0.618));
  light *= uDream.y*(0.35+1.3*pulse+uLevel)*(1.0-pinch)*smoothstep(1.0,26.0,-eye.z);
  gl_Position = projectionMatrix*vec4(eye,1.0);
  gl_PointSize = clamp(uPixel*(0.43+0.36*pulse)/max(1.0,-eye.z),1.0,7.0);
}
`
const fragment = /* glsl */ `
varying vec3 light;
void main(){
  vec2 p = gl_PointCoord-0.5;
  gl_FragColor = finite(vec4(light*exp(-dot(p,p)*19.0),0.0));
}
`
export function Filaments({ count }: { count: number }) {
  const ref = useRef<Points>(null)
  const material = useMaterial(() => ({ vertexShader: vertex, fragmentShader: fragment, ...glow }))
  const geometry = useGeometry(() => {
    const random = mulberry(413)
    const data = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) data.set([i % 5, random(), random()], i * 3)
    return new BufferGeometry().setAttribute('position', new BufferAttribute(data, 3))
  }, [count])
  useFrame(() => { if (ref.current) ref.current.visible = dream.weave > 0.001 })
  return <points geometry={geometry} ref={ref} material={material} renderOrder={6} frustumCulled={false} />
}
