import anatomy from '../eye/anatomy.json' with { type: 'json' }
import { WAVES } from '../core/reactor.ts'

const f = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v))
/** Corneal sphere: its centre sits on the gaze axis so both surfaces meet at the limbus. */
export const limbusZ = Math.sqrt(anatomy.eyeRadius ** 2 - anatomy.limbus ** 2)
export const corneaZ = limbusZ - Math.sqrt(anatomy.corneaRadius ** 2 - anatomy.limbus ** 2)

/** Uniforms fed once per frame by the director and shared by every material. */
export const common = /* glsl */ `
#define WAVES ${WAVES}
#define IRIS_Z ${f(anatomy.irisZ)}
#define EYE_R ${f(anatomy.eyeRadius)}
#define CORNEA_R ${f(anatomy.corneaRadius)}
#define CORNEA_Z ${f(corneaZ)}
#define REST_PUPIL 0.2229
#define TAU 6.28318530718
uniform float uTime, uLevel, uLoud, uBright, uSnap, uPunch, uFlow, uCharge;
uniform vec3 uBands;
uniform vec4 uWaves[WAVES]; // age, strength, kind, life
uniform vec4 uRealm; // phase, path, signed speed, depth
uniform vec4 uDream; // clock, weave, scatter, collapse
uniform float uKnot, uSurge;
uniform float uSnake, uPupil, uLens, uCrystal, uDissolve, uTunnel, uCosmos;
uniform vec3 uGoldLight;

float sat(float v) { return clamp(v, 0.0, 1.0); }
// Intersection of a radial ray with the pointed aperture |x|/w + (y/h)^2 = 1.
float aperture(float angle) {
  if (uSnake < 0.5) return uPupil;
  float width = clamp(0.078 + (uPupil - REST_PUPIL) * 0.82, 0.035, 0.5);
  float height = 0.74 + 0.26 * (uPupil - REST_PUPIL);
  float x = abs(cos(angle)) / width, y = sin(angle) / height;
  return 2.0 / (x + sqrt(x*x + 4.0*y*y));
}
float throatRadius(float angle, float depth) {
  float mouth = mix(aperture(angle), uPupil, smoothstep(0.0, 1.6, depth));
  return mouth * 1.18 + 0.12 * pow(depth, 0.8) + 0.018 * depth * depth;
}
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
vec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec3 waveTint(float kind) {
  return kind < 0.5 ? vec3(0.30, 0.95, 0.92) : kind < 1.5 ? vec3(1.0, 0.66, 0.20)
    : kind < 2.5 ? vec3(1.0, 0.86, 0.62) : kind < 3.5 ? vec3(0.62, 0.45, 1.0) : vec3(0.55, 0.85, 1.0);
}
`

/** Eyelid margins, shared by the lids, the lashes and everything they shade. */
export const lids = /* glsl */ `
uniform sampler2D uMargins;
uniform vec3 uRest;
uniform float uBlink, uLidUp, uLidLow;
vec2 lidEdges(float x) {
  vec2 m = texture2D(uMargins, vec2((x + 3.0) / 6.0, 0.5)).rg;
  float open = smoothstep(0.0, 0.55, m.x - m.y);
  float low = m.y + (uLidLow + 0.055 * uBlink) * open;
  float up = m.x + uLidUp * open;
  // The viper brow slopes down toward the inner corner.
  float brow = uSnake * smoothstep(0.0, 1.35, m.x - m.y);
  up -= brow * (0.242 - 0.245*clamp(x,-1.25,1.25));
  low += brow * 0.088;
  // Past the lower margin and its film of tears, or a strip of the eye stays visible.
  up = mix(up, low - 0.060 * open, uBlink);
  return vec2(up, low);
}
/** Projects a point from the portrait camera onto the plane of the iris. */
vec2 toPlane(vec3 p) {
  return uRest.xy + (p.xy - uRest.xy) * (uRest.z - IRIS_Z) / (uRest.z - p.z);
}
/** Ambient occlusion and contact shadow under the lids and lashes. */
float lidShade(vec3 world) {
  vec2 q = toPlane(world);
  vec2 e = lidEdges(q.x);
  float up = smoothstep(-0.01, 0.40, e.x - q.y);
  float down = smoothstep(-0.03, 0.17, q.y - e.y);
  float comb = sin(q.x * 61.0 + sin(q.x * 23.0) * 2.0) * 0.5 + 0.5;
  up *= 1.0 - 0.10 * (1.0-uSnake) * comb * (1.0 - smoothstep(0.1, 0.5, e.x - q.y));
  // Close to the edge of the lid hardly any light gets in: here it touches the eye.
  float touch = mix(0.22, 1.0, smoothstep(0.02, 0.17, e.x - q.y));
  return mix(0.10, 1.0, up) * touch * mix(0.42, 1.0, down);
}
`

/** Rings that travel over the iris. Radius is in iris units from the pupil. */
export const irisWaves = /* glsl */ `
/** xyz: light. w: signed radial displacement. */
vec4 irisWaves(float r) {
  vec4 sum = vec4(0.0);
  for (int i = 0; i < WAVES; i++) {
    vec4 w = uWaves[i];
    if (w.x < 0.0) continue;
    float clap = step(1.5, w.z) * step(w.z, 2.5);
    float snap = step(0.5, w.z) * step(w.z, 1.5);
    float speed = 0.62 + 0.75 * snap + 0.55 * clap;
    float width = 0.075 + 0.075 * clap - 0.042 * snap + w.x * 0.05;
    float fade = pow(1.0 - w.x / w.w, 1.6) * w.y;
    float d = (r - REST_PUPIL - w.x * speed) / width;
    float ring = exp(-d * d);
    float tail = exp(-abs(d) * 0.55) * step(d, 0.0) * 0.32;
    sum.rgb += waveTint(w.z) * (ring * (1.0 + clap * 0.6 + snap * 0.8) + tail) * fade * (0.50 + 0.45 * snap + 0.35 * clap);
    sum.w += -d * ring * fade * (0.010 + 0.030 * clap + 0.004 * snap);
    // A clap rings: a second, weaker crest follows the first.
    float e = d + 3.4;
    sum.w += -e * exp(-e * e) * fade * 0.014 * clap;
    sum.rgb += waveTint(w.z) * vec3(0.5, 0.8, 1.2) * exp(-e * e) * fade * 0.4 * clap;
  }
  return sum;
}
`

/** The same waves seen from inside, as shells around a point in space. */
export const spaceWaves = /* glsl */ `
uniform vec3 uWaveOrigin;
float shellSpeed(float kind) { return kind > 1.5 && kind < 2.5 ? 120.0 : kind > 0.5 && kind < 1.5 ? 150.0 : kind > 3.5 ? 90.0 : 80.0; }
/** xyz: light. w: outward push. */
vec4 spaceWaves(float dist) {
  vec4 sum = vec4(0.0);
  for (int i = 0; i < WAVES; i++) {
    vec4 w = uWaves[i];
    if (w.x < 0.0) continue;
    float clap = step(1.5, w.z) * step(w.z, 2.5);
    float width = 5.0 + 10.0 * clap + w.x * 10.0;
    float d = (dist - w.x * shellSpeed(w.z)) / width;
    float ring = exp(-d * d) * w.y * pow(1.0 - w.x / w.w, 1.2);
    sum.rgb += waveTint(w.z) * ring * (0.8 + 1.4 * clap);
    sum.w += ring * (0.6 + 3.4 * clap);
  }
  return sum;
}
`

export const volume = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uNoise;
/** r, g: independent fbm. b: ridged. a: cellular. All tile every unit. */
vec4 noise3(vec3 p) { return texture(uNoise, p); }
`

/** Studio light seen in wet and crystalline surfaces. */
export const studio = /* glsl */ `
uniform sampler2D uEnv;
vec3 studio(vec3 d) {
  vec2 uv = vec2(atan(d.x, d.z) / TAU + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5);
  vec3 c = textureGrad(uEnv, uv, vec2(0.0006, 0.0), vec2(0.0, 0.0006)).rgb;
  return c * c * 7.0 + c * 0.35;
}
`
