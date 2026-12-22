import { common, irisWaves, lids, studio, volume } from '../glsl/common.ts'

export const irisVertex = /* glsl */ `
${common}
uniform vec3 uEyeCam;
varying vec3 vLocal;
varying vec3 vWorld;
void main() {
  vLocal = position;
  // Without the lens the iris becomes a shallow bowl that receives the camera.
  float r = length(position.xy);
  float away = smoothstep(uPupil, uPupil + 0.5, r);
  vLocal.z += (1.0 - uLens) * 0.30 * away * away;
  vWorld = (modelMatrix * vec4(vLocal, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`

/**
 * The visible surface of the iris. Each pixel refracts its own view ray
 * through the cornea before it samples anything, so depth, magnification and
 * the ripple of a clap all follow from the optics.
 */
export const irisFragment = /* glsl */ `
${common}
${lids}
${irisWaves}
${studio}
${volume}
uniform sampler2D uIris, uIrisData, uDetail;
uniform vec3 uEyeCam;
uniform mat3 uEyeToWorld;
varying vec3 vLocal;
varying vec3 vWorld;

vec2 discUv(float a, float r) { return 0.5 + vec2(cos(a), sin(a)) * r * (0.5 / 1.05); }

/** Points of light behind the fibres, at their own depth. */
vec3 deepStars(vec2 p, float scale, float seed) {
  vec2 g = p * scale, id = floor(g), f = fract(g) - 0.5;
  vec2 h = hash22(id + seed);
  float live = step(0.80, h.x);
  vec2 o = (hash22(id + seed + 5.3) - 0.5) * 0.7;
  float d = length(f - o);
  float tw = 0.55 + 0.45 * sin(uTime * (0.6 + h.y * 2.4) + h.y * 40.0);
  tw *= 1.0 + uBands.z * 5.0 * step(0.5, h.y) + uCharge * 2.0;
  float s = exp(-d * d * 220.0) + exp(-d * 13.0) * 0.10;
  return mix(vec3(0.35, 0.8, 1.0), mix(vec3(1.0, 0.55, 0.95), vec3(1.0, 0.8, 0.5), step(0.72, h.y)), step(0.42, h.y)) * s * live * tw;
}

void main() {
  vec3 rd = normalize(vLocal - uEyeCam);
  vec3 q = vLocal;
  vec3 inside = rd;
  vec4 lensWave = vec4(0.0);
  float surface = length(vLocal.xy); // where the ray enters the eye
  vec3 oc = uEyeCam - vec3(0.0, 0.0, CORNEA_Z);
  float b = dot(oc, rd), disc = b * b - dot(oc, oc) + CORNEA_R * CORNEA_R;
  if (uLens > 0.001 && disc > 0.0) {
    float t = -b - sqrt(disc);
    vec3 hit = uEyeCam + rd * t;
    float hr = length(hit.xy);
    if (t > 0.0 && hr < 1.05) {
      surface = hr;
      vec3 n = (hit - vec3(0.0, 0.0, CORNEA_Z)) / CORNEA_R;
      lensWave = irisWaves(hr);
      n = normalize(n + vec3(hit.xy / max(hr, 1e-3), 0.0) * lensWave.w * 5.0 * uLens);
      inside = refract(rd, n, 1.0 / mix(1.0, 1.336, uLens));
      q = hit + inside * ((IRIS_Z - hit.z) / inside.z);
    }
  }
  float rho = length(q.xy);
  // Undo the magnification of a resting cornea, which the source map includes.
  float r = rho * (1.117 - 0.097 * min(rho * rho, 1.2));
  float a = atan(q.y, q.x);
  float edge = texture2D(uDetail, vec2(a / TAU * 3.0, 0.21)).r - 0.5;
  float rp = aperture(a) * (1.0 + edge * mix(0.05, 0.009, uSnake));
  if (r < rp) discard;

  vec4 wave = irisWaves(r);
  float s = sat((r - rp) / (1.0 - rp));
  float body = s * (1.0 - s) * 4.0;
  // Muscle fibres tremble with the voice, each one at its own pace.
  float drift = texture2D(uDetail, vec2(a / TAU * 2.0, s * 0.35 - uFlow * 0.11)).b - 0.5;
  float a2 = a + drift * body * (0.006 + 0.050 * uLevel + 0.055 * uLoud);
  float s2 = sat(s - wave.w * 1.6 + drift * body * 0.03 * uLevel);
  float ref = mix(REST_PUPIL, 1.0, s2);

  vec2 slope = inside.xy / max(0.25, -inside.z);
  vec2 uv = discUv(a2, ref);
  float h = texture2D(uIrisData, uv).g;
  #if RELIEF > 0
  // Parallax on the photographed relief.
  vec2 stepUv = slope * 0.085 / float(RELIEF) * (0.5 / 1.05);
  float layer = 1.0;
  for (int i = 0; i < RELIEF; i++) {
    if (h >= layer) break;
    uv += stepUv; layer -= 1.0 / float(RELIEF);
    h = texture2D(uIrisData, uv).g;
  }
  #endif
  vec3 base = texture2D(uIris, uv).rgb;
  vec3 data = texture2D(uIrisData, uv).rgb;
  float gold = data.r, crystal = data.b;

  // Fibre detail in three octaves. Mipmaps bring each one in with distance.
  float turn = a2 / TAU;
  vec4 d1 = texture2D(uDetail, vec2(turn * 2.0, ref * 0.55 + 0.1));
  vec4 d2 = texture2D(uDetail, vec2(turn * 5.0 + 0.13, ref * 1.7));
  vec4 d3 = texture2D(uDetail, vec2(turn * 13.0 + 0.41, ref * 5.0));
  float close = 1.0 - uLens;
  float fibre = (d1.r - 0.45) * 0.9 + (d2.r - 0.45) * 0.8 + (d3.r - 0.45) * (0.5 + 0.7 * close);
  float dark = smoothstep(1.02, 0.35, ref);
  base *= 1.0 + fibre * mix(0.30, 1.25, close) * dark;
  float net = max(d2.g * 0.9, d3.g * 0.75) * smoothstep(0.97, 0.55, ref);
  vec3 goldTint = mix(vec3(1.0, 0.36, 0.05), vec3(1.0, 0.70, 0.28), d2.b);
  base += goldTint * net * (0.05 + gold * 0.30) * (0.35 + 2.1 * close);

  // Bump from relief and fibres, lit by the window, a warm fill and the voice.
  float e = 0.0035;
  float hx = texture2D(uIrisData, uv + vec2(e, 0.0)).g - texture2D(uIrisData, uv - vec2(e, 0.0)).g;
  float hy = texture2D(uIrisData, uv + vec2(0.0, e)).g - texture2D(uIrisData, uv - vec2(0.0, e)).g;
  float fx = texture2D(uDetail, vec2(turn * 5.0 + 0.133, ref * 1.7)).r - d2.r;
  vec2 around = vec2(-sin(a), cos(a));
  vec3 n = normalize(vec3(-vec2(hx, hy) * 2.6 - around * fx * 1.3, 1.0));
  n = uEyeToWorld * n;
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 key = normalize(vec3(0.62, 0.42, 0.66)), fill = normalize(vec3(-0.7, -0.35, 0.6));
  float lit = 0.62 + 0.52 * max(dot(n, key), 0.0) + 0.18 * max(dot(n, fill), 0.0);
  // Light entering a real cornea pools on the far side of the iris.
  float caustic = smoothstep(-0.2, 0.9, dot(normalize(q.xy + 1e-4), -key.xy)) * smoothstep(0.25, 0.75, r) * 0.22 * uLens;
  vec3 color = base * (lit + caustic);

  // Facets glint one at a time as the eye turns.
  vec3 facet = normalize(n + (vec3(d1.b, d2.b, d3.b) - 0.5) * 0.9);
  float glint = pow(max(dot(reflect(-v, facet), key), 0.0), 38.0) + 0.6 * pow(max(dot(reflect(-v, facet), fill), 0.0), 30.0);
  color += (base * 1.6 + 0.12) * glint * (crystal * 1.5 + gold * 0.5) * (1.0 + uBands.y * 2.2 + uLoud * 2.0);

  // The outer iris is a window onto something deeper.
  float gap = smoothstep(0.42, 0.80, ref) * (1.0 - smoothstep(0.93, 1.02, ref)) * (1.0 - sat(crystal * 1.5)) * (1.0 - gold);
  vec2 deep = q.xy + slope * 0.42;
  vec4 mist = noise3(vec3(deep * 0.55, uTime * 0.012 + uFlow * 0.02));
  vec3 nebula = mix(vec3(0.02, 0.20, 0.30), vec3(0.42, 0.06, 0.62), smoothstep(0.42, 0.66, mist.g)) * smoothstep(0.42, 0.78, mist.r);
  color += nebula * gap * (0.025 + 0.55 * uBands.z + 0.35 * uCharge + 0.5 * close);
  color += (deepStars(deep, 21.0, 1.0) + deepStars(q.xy + slope * 0.75, 34.0, 9.0) * 0.6) * gap * 0.75;

  // Low sounds feed the golden collar, middle ones the crystal, high ones the rim.
  float collar = exp(-pow(s / 0.20, 2.0)), mid = exp(-pow((s - 0.42) / 0.24, 2.0));
  float pulse = pow(0.5 + 0.5 * sin(s * 21.0 - uFlow * 9.0 + d1.b * 7.0), 5.0);
  vec3 energy = uGoldLight * uGoldLight * 1.35 * gold * (uBands.x * collar * 1.3 + uLevel * pulse * 0.95 + uLoud * (0.20 + pulse * 1.05));
  energy += base * crystal * mid * (uBands.y * 0.9 + uLoud * 0.75 * (0.4 + 0.6 * pulse));
  energy += goldTint * net * (uLevel * 0.10 + uLoud * 0.45) * (0.4 + pulse);
  energy += base * smoothstep(0.55, 0.9, s) * uBands.z * 1.1;
  color += energy;

  // Snap: a concentrated golden flash that starts at the collar.
  color += uGoldLight * uGoldLight * uSnap * (gold * 1.5 + collar * 0.22 + net * 0.4);
  color += uPunch * base * (0.12 + 0.35 * crystal);
  // A wave is seen by what it lights: fibres, gold and the colours below it.
  color += wave.rgb * (0.035 + data.g * 0.26 + gold * 0.48 + net * 0.34) + base * dot(wave.rgb, vec3(0.42));

  if (uSnake > 0.5) {
    // Broken ochre ribs with islands of nearly black pigment between them.
    vec2 tissue = vec2(cos(a2), sin(a2)) * (0.6 + r * 0.4);
    vec4 folds = noise3(vec3(tissue * 1.8, r * 0.48));
    float vein = sin(a2 * 109.0 + 9.0 * folds.g + 4.0 * d1.b + 2.2 * sin(29.0 * r + a * 11.0));
    float pigment = 0.49 * folds.r + 0.28 * d2.b + 0.23 * data.g + 0.065 * vein;
    vec4 freckles = noise3(vec3(tissue * 6.0 + folds.rg * 0.28, r * 1.7));
    float islands = folds.b * 0.62 + freckles.g * 0.38;
    float scales = smoothstep(0.405, 0.535, pigment + 0.077 * (1.0 - r));
    scales *= 1.0 - 0.95 * smoothstep(0.51, 0.64, islands) * smoothstep(0.18, 0.62, r);
    float ridge = sat(0.44 + fibre * 0.65 + 0.19 * vein + 0.5 * (d3.b - 0.5));
    vec3 amber = mix(vec3(0.15, 0.041, 0.002), vec3(1.12, 0.74, 0.014), ridge);
    amber += vec3(0.31, 0.4, 0.048) * smoothstep(0.48, 0.85, ridge);
    color = mix(vec3(0.012,0.005,0.001), amber, scales) * (lit + caustic);
    color *= (1.0 - 0.68 * smoothstep(0.13, 0.73, q.y));
    color *= 1.0 - 0.82 * smoothstep(0.66, 0.95, r);
    color += vec3(1.0,0.54,0.07) * (glint * 0.38 + net * 0.23 + exp(-s * 34.0) * 0.46);
    color += (color + vec3(0.2,0.09,0.0)) * (uLevel * 0.32 + uSnap * 0.45 + dot(wave.rgb, vec3(0.35)));
  }

  // The iris comes apart into light on the way in.
  float grain = noise3(vec3(q.xy * 1.7, 0.31)).b * 0.62 + d2.b * 0.38;
  float front = uDissolve * 1.10 - 0.10 + (0.5 - s) * 0.22 * uDissolve;
  if (uDissolve > 0.001) {
    if (grain < front) discard;
    float ember = 1.0 - smoothstep(0.0, 0.055, grain - front);
    color += mix(uGoldLight, vec3(0.25, 0.9, 1.0), smoothstep(0.3, 0.8, s)) * ember * 2.2 * sat(uDissolve * 5.0);
  }
  color *= 1.0 + uCrystal * 0.25;

  color *= mix(0.55, 1.0, smoothstep(0.0, 0.045, s));        // thickness at the pupil
  // Limbal ring. It belongs to the surface, so it keeps its width as the eye turns
  // and meets the ring of the sclera without a step.
  float ringed = 1.0 - smoothstep(0.80, 0.965, surface);
  color *= mix(1.0 - smoothstep(0.93, 1.03, r), ringed, uLens);
  color += vec3(0.010, 0.016, 0.022) * (1.0 - ringed) * uLens;
  color *= mix(1.0, lidShade(vWorld), uLens);
  gl_FragColor = finite(vec4(color, 1.0));
}
`
