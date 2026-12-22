import { blackHole } from '../core/journey.ts'
import { common, irisWaves, spaceWaves, studio, volume } from '../glsl/common.ts'

export const starVertex = /* glsl */ `
#define HOLE_R ${blackHole.radius.toFixed(1)}
${common}
${spaceWaves}
uniform float uPixel;
uniform vec3 uHole;
attribute vec4 aStar; // position, random
varying vec3 vColor;
varying float vAlpha;
varying float vFlare;
void main() {
  float h = aStar.w;
  vec3 p = aStar.xyz;
  vec3 away = p - uWaveOrigin;
  float d = length(away);
  vec4 w = spaceWaves(d);
  p += away / max(d, 1.0) * w.w * 1.5;
  float band = fract(h * 7.0);
  float voice = band < 0.33 ? uBands.x : band < 0.66 ? uBands.y : uBands.z;
  float tw = 0.75 + 0.25 * sin(uTime * (0.4 + fract(h * 31.0) * 2.0) + h * 90.0);
  float t = fract(h * 13.0);
  vColor = t < 0.45 ? vec3(0.62, 0.86, 1.0) : t < 0.72 ? vec3(1.0, 0.93, 0.84) : t < 0.86 ? vec3(1.0, 0.70, 0.34) : t < 0.94 ? vec3(0.95, 0.52, 1.0) : vec3(0.25, 0.95, 0.90);
  float mag = pow(fract(h * 101.0), 7.0);
  float bright = (0.35 + 5.0 * mag) * tw * (1.0 + voice * 2.6 + uLoud * 1.4 + uCharge * 0.7);
  vColor = vColor * bright + w.rgb * (0.7 + 3.0 * mag);
  if (uSnake > 0.5) {
    vColor = mix(vec3(0.45,0.045,0.016), vec3(0.44,0.29,0.17), t) * (0.1 + mag * 2.5) * tw;
    p -= away / max(d, 1.0) * w.w * 3.0;
  }
  // Nothing shines out of the hole, and behind it the lens draws the sky.
  vec3 ray = p - cameraPosition, sight = uHole - cameraPosition;
  float reach = length(ray), along = dot(sight, ray / reach);
  float miss = length(sight - ray / reach * along) / HOLE_R;
  float clear = along < 0.0 ? 1.0 : reach > along ? smoothstep(8.6, 10.0, miss) : smoothstep(2.4, 3.4, miss);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  if (uRealm.w > 0.0) {
    mv.xy = rot(uRealm.x * uRealm.w) * mv.xy;
    float count = 2.0 + uRealm.y;
    float seed = fract(h * 137.0 + uRealm.x);
    float az = floor(seed*count)*TAU/count + uRealm.x + uTime*uRealm.z*0.05;
    float reachArm = fract(h*311.0);
    az += reachArm * (1.0 + uRealm.y) + (t-0.5)*0.26;
    vec3 cluster = vec3(vec2(cos(az),sin(az))*(18.0+reachArm*150.0), -220.0-70.0*t);
    float grouped = uRealm.w * (1.0-step(0.09,fract(h*89.0)));
    mv.xyz = mix(mv.xyz,cluster,grouped);
    clear = mix(clear,0.85,grouped);
  }
  if (uDream.y > 0.0) {
    float r = fract(h*431.0);
    float angle = floor(h*(2.0+uRealm.y))*TAU/(2.0+uRealm.y) + uRealm.x + uDream.x*uRealm.z + r*(2.0+6.0*uKnot)
                + (t-0.5)*(0.24+uDream.z*10.0);
    vec3 arm = vec3(vec2(cos(angle), sin(angle))*(12.0+110.0*r), -145.0-140.0*t);
    float drawn = uDream.y * (1.0-step(0.16,fract(h*73.0)));
    mv.xyz = mix(mv.xyz, arm, drawn);
    clear = mix(clear, 0.65, drawn);
    mv.xy = rot(uDream.w*(3.0+r)) * mv.xy * (1.0-uDream.w);
    vColor *= 1.0-uDream.w;
  }
  float near = -mv.z;
  float px = uPixel * (0.055 + 0.50 * mag) * (1.0 + voice * 0.45 + sat(w.w) * 0.5) / max(near, 0.1);
  float floorPx = 1.15 + 2.6 * mag;
  vAlpha = smoothstep(0.4, 4.0, near) * uCosmos * min(1.0, 0.25 + px) * clear;
  vFlare = step(0.55, mag);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(max(px, floorPx) * (1.0 + vFlare * 3.0), 64.0);
}
`
export const starFragment = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vFlare;
void main() {
  vec2 q = (gl_PointCoord - 0.5) * 2.0;
  float d = length(q);
  float s = exp(-d * d * mix(4.0, 34.0, vFlare)) + exp(-d * 4.5) * 0.12 * vFlare;
  // Diffraction spikes on the few brightest ones.
  s += vFlare * 0.30 * (exp(-abs(q.x) * 34.0) + exp(-abs(q.y) * 34.0)) * exp(-d * 3.6);
  gl_FragColor = finite(vec4(vColor * s * vAlpha * smoothstep(1.0, 0.8, d), 0.0));
}
`

/** Ray-marched gas, rendered small and laid behind everything else. */
export const nebulaFragment = /* glsl */ `
${common}
${spaceWaves}
${volume}
uniform vec3 uCam, uRight, uUp, uForward, uHole;
uniform vec2 uView; // tan half fov, aspect
varying vec2 vUv;
/** n: broad shapes. m: folds within them. */
float gas(vec3 p, out vec4 n, out vec4 m) {
  vec3 q = p * 0.0031 + vec3(0.13, uTime * 0.0005, uFlow * 0.0010);
  n = noise3(q);
  m = noise3(q * 2.7 + n.rgb * 0.30);
  float body = n.r * 0.70 + m.g * 0.30;
  // Keep the route open and the black hole in the clear.
  float axis = length(p.xy - vec2(0.0, 6.0));
  body -= 0.13 * exp(-axis * axis / 1500.0) + 0.20 * exp(-dot(p - uHole, p - uHole) / 12000.0);
  return smoothstep(0.490, 0.655, body);
}
void main() {
  vec2 q = (vUv * 2.0 - 1.0) * vec2(uView.x * uView.y, uView.x);
  vec3 rd = normalize(uForward + uRight * q.x + uUp * q.y);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 sum = vec3(0.0);
  float through = 1.0, last = 3.0;
  for (int i = 0; i < STEPS; i++) {
    float k = (float(i) + jitter) / float(STEPS);
    float t = 3.0 + 620.0 * k * k;
    float dt = t - last; last = t;
    vec3 p = uCam + rd * t;
    vec4 n, m;
    float d = gas(p, n, m);
    if (d > 0.004) {
      vec4 fine = noise3(p * 0.027 + m.rgb * 0.22);
      // Ridges carve the body into folds and filaments.
      float fold = m.b * 0.62 + fine.b * 0.38;
      d *= smoothstep(0.50, 0.90, fold + d * 0.14);
      vec3 toHole = uHole - p;
      float dist = length(toHole);
      // One sample towards the light is enough to give the clouds a dark side.
      vec4 n2, m2;
      float shade = exp(-gas(p + toHole / dist * 26.0, n2, m2) * 2.6);
      float hue = n.g * 0.7 + m.r * 0.3;
      vec3 c = mix(vec3(0.004, 0.115, 0.150), vec3(0.075, 0.018, 0.200), smoothstep(0.43, 0.56, hue));
      c = mix(c, vec3(0.330, 0.022, 0.170), smoothstep(0.545, 0.66, hue));
      // Dust: the same gas, unlit, in front of what glows.
      float dust = smoothstep(0.52, 0.66, m.g * 0.55 + n.b * 0.32 + 0.02);
      float lit = shade * (0.35 + 1.65 * smoothstep(0.62, 0.93, fold));
      c *= 0.10 + 2.3 * lit * (1.0 - dust * 0.88);
      c += vec3(1.0, 0.40, 0.11) * shade * shade * smoothstep(0.70, 0.96, fold) * exp(-dist * 0.0088) * 1.5 * (1.0 - dust * 0.7);
      c += vec3(0.25, 0.85, 1.0) * pow(sat(fine.b * m.b * 1.18), 9.0) * 0.35 * (1.0 - dust);
      c *= 1.0 + uLevel * 0.8 * (0.4 + fine.b) + uLoud * 1.3 + uBands.x * 0.6 + uCharge * 0.35;
      // The shell is seen by the gas it lights, so the folds stay visible.
      vec3 w = spaceWaves(length(p - uWaveOrigin)).rgb;
      c += (c * 2.6 + w * 0.05 * fold * fold) * dot(w, vec3(0.45)) + w * c * 1.5;
      float a = 1.0 - exp(-d * dt * (0.017 + 0.020 * dust));
      sum += c * a * through;
      through *= 1.0 - a;
      if (through < 0.03) break;
    }
  }
  vec3 back = mix(vec3(0.0016, 0.0040, 0.0085), vec3(0.0050, 0.0026, 0.0110), smoothstep(-0.6, 0.6, rd.y));
  if (uSnake > 0.5) {
    // Fold the sky across a moving horizon. Empty space becomes a vein of red fog.
    vec2 sky = rot(uRealm.x*uRealm.w)*rd.xy;
    float vein = abs(sky.y + 0.12*sin(sky.x*(9.0+uRealm.y*uRealm.w*4.0) + uTime*0.09) + 0.08*sin(sky.x*19.0));
    float arc = abs(length(sky) - 0.28 - 0.09*cos(atan(sky.y,sky.x)*(3.0+uRealm.y)+uRealm.x));
    vein = mix(vein,min(vein,arc),uRealm.w*0.85);
    vec3 smoke = vec3(0.11, 0.003, 0.013) * exp(-vein*7.0);
    sum = vec3(0.32,0.011,0.028) * dot(sum,vec3(0.75,0.48,0.35)) + smoke * (0.18 + through);
    back = vec3(0.003,0.0004,0.002);
  }
  gl_FragColor = finite(vec4(sum + back * through, 1.0));
}
`
/** Removes the dither of the march before it is enlarged. */
export const softenFragment = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
void main() {
  vec2 e = 1.35 / vec2(textureSize(uMap, 0));
  vec3 c = texture2D(uMap, vUv).rgb * 0.25;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i < 2 ? -e.x : e.x, i % 2 == 0 ? -e.y : e.y);
    c += texture2D(uMap, vUv + o).rgb * 0.0625 + texture2D(uMap, vUv + vec2(i < 2 ? o.x : 0.0, i < 2 ? 0.0 : o.y) * 1.2).rgb * 0.125;
  }
  gl_FragColor = finite(vec4(c, 1.0));
}
`
export const screenVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.9999, 1.0); }
`
export const backdropFragment = /* glsl */ `
uniform sampler2D uMap;
uniform float uCosmos;
varying vec2 vUv;
void main() { gl_FragColor = finite(vec4(texture2D(uMap, vUv).rgb * uCosmos, 1.0)); }
`

/**
 * Light bent by a Schwarzschild black hole, integrated per pixel. The disc
 * wears the iris: from the front, the universe looks back.
 */
export const holeVertex = /* glsl */ `
uniform vec3 uHole;
uniform float uReach;
varying vec3 vWorld;
void main() {
  vec3 f = cameraPosition - uHole;
  float away = length(f);
  f /= away;
  vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f)), u = cross(f, r);
  // Seen from nearby, a sphere covers more than its diameter.
  float cover = uReach / sqrt(max(0.05, 1.0 - uReach * uReach / (away * away)));
  vWorld = uHole + (r * position.x + u * position.y) * cover * 1.06;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  if (away < uReach * 1.08) {
    // Within its reach the lens is all around: cover the screen instead.
    vec4 q = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
    vWorld = cameraPosition + mat3(inverse(viewMatrix)) * (q.xyz / q.w);
    vec4 h = projectionMatrix * viewMatrix * vec4(uHole, 1.0);
    gl_Position = vec4(position.xy, h.w > 0.0 ? clamp(h.z / h.w, -1.0, 0.9999) : 0.9999, 1.0);
  }
}
`
export const holeFragment = /* glsl */ `
${common}
${irisWaves}
uniform sampler2D uIris, uDetail, uMap;
uniform vec3 uHole;
uniform float uScale;   // world size of the horizon
uniform mat3 uDisc;     // world to disc
uniform mat4 uSpace;    // world direction to clip
varying vec3 vWorld;
const float INNER = 2.35, OUTER = 7.6, BOUND = 10.0;
vec3 sky(vec3 d) {
  vec4 c = uSpace * vec4(d, 0.0);
  // Off screen the picture is folded back, so the gas never smears.
  vec2 at = abs(mod(c.xy / max(abs(c.w), 1e-3) * 0.5 + 1.5, 2.0) - 1.0);
  vec3 map = texture2D(uMap, at).rgb;
  vec3 g = floor(d * 90.0), o = hash33(g);
  float s = step(0.985, o.x) * exp(-dot(fract(d * 90.0) - 0.5, fract(d * 90.0) - 0.5) * 26.0);
  return map + vec3(0.7, 0.88, 1.0) * s * 2.0 * o.y;
}
vec4 disc(vec3 p, vec3 v) {
  float r = length(p.xz), k = (r - INNER) / (OUTER - INNER);
  if (k < 0.0 || k > 1.0) return vec4(0.0);
  float a = atan(p.z, p.x);
  float swirl = a + (1.0 - 2.0*uSnake) * (uTime * 0.045 + uFlow * 0.05) - 0.55 * log(r);
  float ref = mix(0.245, 0.96, k);
  vec4 wave = irisWaves(ref);
  vec3 c = texture2D(uIris, 0.5 + vec2(cos(swirl), sin(swirl)) * (ref - wave.w) * 0.476).rgb;
  vec4 d = texture2D(uDetail, vec2(k * 0.9, a / TAU + uTime * 0.02 / pow(r, 1.5) * 8.0));
  float streak = texture2D(uDetail, vec2(r * 0.55, a / TAU * 1.0 - uTime * 0.012)).r;
  c = c * (0.45 + c) * (0.75 + 1.7 * streak) + uGoldLight * uGoldLight * pow(1.0 - k, 5.0) * (0.25 + 1.5 * d.r * d.r);
  c *= 1.0 + uLevel * 0.7 + uLoud * 1.5 + uSnap * 0.8;
  c += wave.rgb * 0.9;
  // Matter coming towards us is brighter.
  vec3 spin = normalize(vec3(-p.z, 0.0, p.x));
  float beam = pow(1.0 / (1.0 - 0.42 * dot(spin, -normalize(v))), 2.4);
  c *= mix(vec3(1.0, 0.80, 0.62), vec3(0.86, 0.96, 1.10), sat(beam - 0.55)) * beam;
  float alpha = smoothstep(0.0, 0.05, k) * (1.0 - smoothstep(0.58, 1.0, k)) * (0.55 + 0.45 * streak);
  return vec4(c, alpha);
}
void main() {
  vec3 dir = normalize(vWorld - cameraPosition);
  vec3 p = uDisc * ((cameraPosition - uHole) / uScale), v = uDisc * dir;
  float b = dot(p, v), e = b * b - dot(p, p) + BOUND * BOUND;
  if (e < 0.0) discard;
  float miss = sqrt(max(0.0, dot(p, p) - b * b));
  p += v * max(0.0, -b - sqrt(e));
  float h2 = dot(cross(p, v), cross(p, v));
  vec3 light = vec3(0.0);
  float through = 1.0, fell = 0.0, closest = 99.0;
  for (int i = 0; i < STEPS; i++) {
    float r2 = dot(p, p), r = sqrt(r2);
    closest = min(closest, r);
    if (r < 1.0) { fell = 1.0; break; }
    if (r > BOUND + 0.2 && dot(p, v) > 0.0) break;
    float h = clamp(r * 0.20, 0.05, 0.85) * (56.0 / float(STEPS));
    vec3 q = p;
    v += -1.5 * h2 * p / (r2 * r2 * r) * h;
    p += v * h;
    if (q.y * p.y < 0.0) {
      vec3 x = mix(q, p, q.y / (q.y - p.y));
      vec4 d = disc(x, v);
      light += d.rgb * d.a * through;
      through *= 1.0 - d.a * 0.92;
    }
  }
  vec3 c = light;
  vec3 out3 = transpose(uDisc) * normalize(v);
  if (fell < 0.5) c += sky(out3) * through;
  // The photon ring.
  c += vec3(1.0, 0.80, 0.52) * exp(-pow((closest - 1.5) * 7.0, 2.0)) * (1.0 - fell) * 0.55 * (1.0 + uLoud * 2.0);
  if (uSnake > 0.5) {
    // Project the eclipse into the plane perpendicular to the observer.
    vec3 axis = normalize(uHole - cameraPosition);
    vec3 right = normalize(cross(axis,vec3(0.0,1.0,0.0)));
    vec2 gaze = vec2(dot(dir,right),dot(dir,cross(right,axis))) * length(uHole-cameraPosition) / uScale;
    gaze = rot(uRealm.w*uRealm.x) * gaze;
    float a = atan(gaze.y, gaze.x);
    float r = length(gaze) / 2.68;
    r *= 1.0 + uRealm.w * 0.13 * sin(a*(3.0+uRealm.y) + uTime*uRealm.z);
    float veins = texture2D(uDetail,vec2(a/TAU*3.0,r*0.5-uTime*0.012)).r;
    float slit = abs(gaze.x) * (2.0 + 4.0*uLevel) + gaze.y*gaze.y*0.19;
    vec3 fire = vec3(0.88,0.13,0.009) * (0.09 + veins*veins*2.3) * smoothstep(0.99,1.04,slit);
    fire += vec3(1.0,0.50,0.06)*exp(-abs(r-0.98)*41.0);
    // Each sky has its own central silhouette: iris, eclipse, crown or spiral.
    float shape = uRealm.y;
    vec3 core = fire;
    if (shape == 1.0) {
      core = vec3(2.1,0.43,0.1) * exp(-abs(r-0.83)*24.0) * (0.7+veins);
    } else if (shape == 2.0) {
      float rays = pow(0.5 + 0.5*cos(a*12.0 + uTime*0.3), 5.0);
      core = fire * (0.25 + 3.0*rays) + vec3(0.8,0.09,0.03)*exp(-abs(r-0.52)*38.0);
    } else if (shape == 3.0) {
      float spiral = pow(0.5 + 0.5*cos(3.0*a + 17.0*r - uTime*1.4), 4.0);
      core = vec3(1.6,0.23,0.02)*spiral*(veins+0.38)*smoothstep(0.15,0.32,r);
    }
    c = mix(mix(fire,core,uRealm.w),c, smoothstep(0.98,1.05,r));
  }
  float alpha = (1.0 - smoothstep(BOUND * 0.72, BOUND * 0.99, miss)) * smoothstep(0.0, 3.0, -b);
  gl_FragColor = finite(vec4(c * alpha * uCosmos, alpha));
}
`

export const planetVertex = /* glsl */ `
${common}
uniform sampler2D uHistory;
uniform float uHead;
varying vec3 vObject;
varying vec3 vWorld;
varying vec3 vNormalW;
varying float vTrace;
varying float vBright;
void main() {
  vec3 p = position;
  vObject = normalize(position);
  vTrace = vBright = 0.0;
  #if KIND == 4
  // Recent speech wraps the planet, newest at the north pole.
  float lat = acos(clamp(vObject.y, -1.0, 1.0)) / 3.14159265;
  vec4 h = texture2D(uHistory, vec2(fract(uHead - lat * 0.94), 0.5));
  vTrace = h.r;
  vBright = h.g;
  p *= 1.0 + h.r * 0.10 * smoothstep(0.0, 0.10, lat) * smoothstep(1.0, 0.9, lat);
  #endif
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`
export const planetFragment = /* glsl */ `
${common}
${spaceWaves}
${studio}
${volume}
uniform vec3 uHole, uAir;
uniform float uHover;
varying vec3 vObject;
varying vec3 vWorld;
varying vec3 vNormalW;
varying float vTrace;
varying float vBright;
#if KIND == 2
uniform vec3 uRingAxis, uCentreP;
uniform float uSize;
#endif
/** Height with its gradient, for bumps that hold up close to the ground. */
vec4 slope(vec3 p, float scale, float e) {
  vec3 q = p * scale;
  float h = noise3(q).r * 0.62 + noise3(q * 3.7 + 0.31).g * 0.27 + noise3(q * 11.0 + 0.7).r * 0.11;
  vec3 d = vec3(
    noise3(q + vec3(e, 0.0, 0.0)).r * 0.62 + noise3((q + vec3(e, 0.0, 0.0)) * 3.7 + 0.31).g * 0.27 + noise3((q + vec3(e, 0.0, 0.0)) * 11.0 + 0.7).r * 0.11,
    noise3(q + vec3(0.0, e, 0.0)).r * 0.62 + noise3((q + vec3(0.0, e, 0.0)) * 3.7 + 0.31).g * 0.27 + noise3((q + vec3(0.0, e, 0.0)) * 11.0 + 0.7).r * 0.11,
    noise3(q + vec3(0.0, 0.0, e)).r * 0.62 + noise3((q + vec3(0.0, 0.0, e)) * 3.7 + 0.31).g * 0.27 + noise3((q + vec3(0.0, 0.0, e)) * 11.0 + 0.7).r * 0.11);
  return vec4((d - h) / e, h);
}
vec3 facets(vec3 p, out float edge) {
  // Nearest of a set of jittered directions gives large flat faces.
  float a = -9.0, b = -9.0; vec3 best = p;
  vec3 g = floor(p * 2.6);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 c = g + vec3(x, y, z); vec3 s = normalize((c + hash33(c)) / 2.6);
    float d = dot(s, p);
    if (d > a) { b = a; a = d; best = s; } else if (d > b) b = d;
  }
  edge = 1.0 - smoothstep(0.0, 0.0035, a - b);
  return best;
}
uniform mat3 uBody; // object to world
void main() {
  vec3 p = normalize(vObject), n = normalize(vNormalW), smooth3 = n, v = normalize(cameraPosition - vWorld);
  vec3 l = normalize(uHole - vWorld + vec3(0.0, 80.0, 150.0));
  vec3 c = vec3(0.0), glow = vec3(0.0);
  float spec = 0.0;
  #if KIND == 0
    vec4 h = slope(p, 0.62, 0.012);
    vec4 warp = noise3(p * 0.9 + 0.2);
    // Plates of cooled rock. Between them the ridges are open.
    float r1 = noise3(p * 0.55 + warp.rgb * 0.16).b, r2 = noise3(p * 1.7 + warp.gbr * 0.12).b, r3 = noise3(p * 5.0 + warp.rgb * 0.1).b;
    float crack = smoothstep(0.835, 0.915, r1 * 0.80 + r2 * 0.20);
    float vein = smoothstep(0.835, 0.925, r2 * 0.72 + r3 * 0.28) * (0.25 + 0.75 * smoothstep(0.62, 0.9, r1));
    float heat = smoothstep(0.66, 0.94, r1);
    n = normalize(n - uBody * h.xyz * 0.34 * (1.0 - crack));
    c = mix(vec3(0.016, 0.013, 0.014), vec3(0.105, 0.060, 0.045), smoothstep(0.36, 0.62, h.w)) * (0.55 + 0.9 * r3);
    float beat = 0.62 + 0.22 * sin(uTime * 0.7 + warp.r * 14.0) + uBands.x * 2.2 + uLoud * 1.6;
    glow = vec3(1.0, 0.13, 0.012) * (crack + vein * 0.55 + heat * heat * 0.05) * beat * 1.7;
    glow += vec3(1.0, 0.56, 0.16) * (pow(crack, 3.0) * 2.2 + pow(vein, 3.0) * 0.5) * beat;
  #elif KIND == 1
    vec4 h = slope(p, 0.50, 0.010);
    float coast = h.w + (noise3(p * 7.0).b - 0.7) * 0.030;
    float land = smoothstep(0.512, 0.522, coast);
    vec3 sea = mix(vec3(0.002, 0.020, 0.042), vec3(0.006, 0.175, 0.185), smoothstep(0.43, 0.518, coast));
    float high = smoothstep(0.52, 0.64, coast);
    vec3 ground = mix(vec3(0.020, 0.110, 0.045), vec3(0.260, 0.195, 0.095), smoothstep(0.1, 0.6, high));
    ground = mix(ground, vec3(0.62, 0.66, 0.66), smoothstep(0.62, 0.95, high + abs(p.y) * 0.45));
    c = mix(sea, ground, land);
    n = normalize(n - uBody * h.xyz * 0.42 * land);
    vec3 drift = vec3(uTime * 0.0030, 0.0, uTime * 0.0018);
    vec4 k = noise3(p * 0.8 + drift);
    vec4 k2 = noise3(p * vec3(2.3, 3.4, 2.3) + k.rgb * 0.55 + drift * 1.5), k3 = noise3(p * 8.0 + k2.rgb * 0.4);
    float cloud = smoothstep(0.515, 0.66, k.r * 0.46 + k2.r * 0.38 + k3.g * 0.16);
    c = mix(c, vec3(0.74, 0.80, 0.82) * (0.7 + 0.5 * k3.g), cloud * 0.92);
    spec = (1.0 - land) * (1.0 - cloud) * 1.4;
    float night = smoothstep(0.18, -0.22, dot(smooth3, l));
    float reef = smoothstep(0.030, 0.0, abs(coast - 0.505)) * smoothstep(0.45, 0.8, noise3(p * 6.0).b);
    glow = vec3(0.06, 0.95, 0.72) * reef * (1.0 - cloud * 0.8) * night * (0.35 + uLevel * 2.6 + uLoud * 2.4);
  #elif KIND == 2
    vec4 a = noise3(vec3(p.x, p.y * 2.2, p.z) * 0.40 + vec3(uTime * 0.0016, 0.0, 0.0));
    vec4 b = noise3(p * vec3(1.3, 5.0, 1.3) + a.rgb * 0.45), d = noise3(p * vec3(4.5, 15.0, 4.5) + b.rgb * 0.5);
    float lat = p.y + (a.r - 0.5) * 0.15 + (b.g - 0.5) * 0.055 + (d.r - 0.5) * 0.020;
    float band = sin(lat * 19.0) * 0.5 + 0.5, thin = sin(lat * 61.0 + a.g * 5.0) * 0.5 + 0.5;
    c = mix(vec3(0.105, 0.032, 0.210), vec3(0.560, 0.360, 0.560), smoothstep(0.15, 0.85, band));
    c = mix(c, vec3(0.86, 0.55, 0.36), smoothstep(0.55, 1.0, thin) * 0.32);
    c = mix(c, vec3(0.050, 0.130, 0.260), smoothstep(0.50, 0.95, abs(p.y)));
    vec2 st = vec2(atan(p.z, p.x), lat + 0.30) * vec2(1.6, 6.5);
    float storm = exp(-dot(st, st));
    c = mix(c, vec3(0.95, 0.42, 0.26) * (0.6 + 0.8 * smoothstep(0.3, 0.7, noise3(vec3(rot(storm * 5.0) * st, 0.3)).r)), storm * 0.85);
    c *= 0.72 + 0.5 * d.g;
    glow = vec3(0.6, 0.3, 1.0) * band * (uBands.y * 0.22 + uLoud * 0.2);
    // The ring drops its shadow across the clouds.
    vec3 axis = uRingAxis;
    float s = dot(axis, -(vWorld - uCentreP)) / dot(axis, l);
    float at = length(vWorld + l * s - uCentreP) / uSize;
    c *= s > 0.0 ? 1.0 - 0.62 * smoothstep(1.42, 1.55, at) * smoothstep(2.55, 2.35, at) : 1.0;
  #elif KIND == 3
    float edge; vec3 f = facets(p, edge);
    vec3 fw = normalize(uBody * f);
    vec3 fn = normalize(mix(n, fw, 0.86) + (hash33(floor(f * 91.0)) - 0.5) * 0.34);
    vec4 a = noise3(f * 0.9 + 0.3);
    vec3 tint = mix(vec3(0.008, 0.150, 0.180), vec3(0.120, 0.040, 0.260), smoothstep(0.40, 0.60, a.r));
    tint = mix(tint, vec3(0.360, 0.170, 0.050), smoothstep(0.60, 0.68, a.g));
    float fr = pow(1.0 - sat(dot(fn, v)), 4.0);
    vec3 bent = refract(-v, fn, 0.62);
    vec3 at = p + bent * 0.9;
    vec4 inside = noise3(at * 0.85), deep = noise3(at * 2.6 + inside.rgb * 0.3);
    glow = studio(reflect(-v, fn)) * (0.16 + 0.84 * fr) * 1.7;
    glow += tint * (0.10 + 1.5 * inside.r * smoothstep(0.55, 0.92, deep.b)) * (0.8 + uBands.y * 1.6 + uLoud * 1.4);
    glow += studio(normalize(bent + (deep.rgb - 0.5) * 0.5)) * tint * 1.5;
    glow += uGoldLight * edge * (0.04 + 0.30 * fr + uLevel * 0.9 + uSnap * 1.6);
    c = tint * 0.25; n = fn; spec = 1.2;
  #else
    vec4 a = noise3(p * 0.8), b = noise3(p * 3.1);
    float lat = acos(clamp(p.y, -1.0, 1.0)) / 3.14159265;
    float turns = lat * 46.0 + (b.r - 0.5) * 0.10, wide = fwidth(turns);
    // A groove for every moment, as on a record.
    float groove = mix(1.0 - smoothstep(0.0, 0.16 + wide, abs(fract(turns) - 0.5)), 0.25, smoothstep(0.4, 1.0, wide));
    c = mix(vec3(0.006, 0.008, 0.016), vec3(0.036, 0.026, 0.030), smoothstep(0.35, 0.65, a.r)) * (0.6 + b.g);
    n = normalize(n + uBody * vec3(0.0, 1.0, 0.0) * (fract(turns) - 0.5) * 0.35 * (1.0 - smoothstep(0.4, 1.0, wide)));
    spec = 0.9;
    vec3 tone = mix(vec3(1.0, 0.46, 0.11), mix(vec3(0.95, 0.30, 0.85), vec3(0.20, 0.88, 1.0), smoothstep(0.35, 0.7, vBright)), smoothstep(0.12, 0.4, vBright));
    glow = tone * vTrace * (0.10 + 2.4 * groove) + uGoldLight * groove * (0.030 + 0.05 * smoothstep(0.7, 0.95, b.b));
  #endif
  float day = max(dot(n, l), 0.0) * smoothstep(-0.12, 0.10, dot(smooth3, l)), soft = sat(dot(smooth3, l) * 0.5 + 0.5);
  float rim = pow(1.0 - sat(dot(smooth3, v)), 3.4);
  // The hole's golden light on one side, the gas and its colours on the other.
  vec3 lit = c * (vec3(1.0, 0.86, 0.70) * day * 3.1 + mix(vec3(0.090, 0.020, 0.100), vec3(0.010, 0.090, 0.110), n.x * 0.5 + 0.5) * 0.75);
  lit += vec3(1.0, 0.86, 0.66) * pow(max(dot(reflect(-v, n), l), 0.0), 42.0) * spec * 1.2;
  lit += uAir * rim * (0.03 + 1.25 * soft * soft) * (1.0 + uLevel * 0.8);
  vec4 w = spaceWaves(length(vWorld - uWaveOrigin));
  lit += w.rgb * (0.02 + rim * 1.1 + c * 1.5);
  lit += uAir * uHover * rim * 0.7;
  if (uSnake > 0.5) {
    // Orbiting eyelids always face the viewer, even when the planet is dragged.
    vec3 eyeN = mat3(viewMatrix) * smooth3;
    vec2 at = rot(0.26*sin(float(KIND)*4.0)) * eyeN.xy;
    float blink = pow(max(0.0,cos(uTime*0.73 + float(KIND)*1.8)), 92.0);
    float lid = (1.0 - at.x*at.x*1.32) * (0.41 - 0.38*blink) * (1.0 - 0.86*sat(uLevel)) - abs(at.y);
    vec2 offset = at - vec2(0.1*sin(uTime*0.42 + float(KIND)),0.0);
    float rad = length(offset);
    float angle = atan(offset.y,offset.x);
    float strand = 0.5+0.5*sin(angle*77.0+8.0*noise3(p*2.0).g);
    float opening = abs(offset.x)*15.0 + offset.y*offset.y*8.5;
    vec3 red = mix(vec3(0.7,0.055,0.015),vec3(1.1,0.52,0.045),float(KIND)/4.0);
    vec3 pupil = red*(0.25+strand*0.52)*smoothstep(0.94,1.04,opening)*(1.0-smoothstep(0.29,0.41,rad));
    pupil += vec3(0.74)*exp(-length(offset-vec2(-0.10,0.15))*46.0);
    vec3 shell = (lit+glow)*0.19 + vec3(0.35,0.037,0.012)*(rim+0.38*exp(-abs(lid)*35.0));
    lit = mix(shell,pupil,smoothstep(0.0,0.025,lid));
    glow = vec3(0.0);
  }
  gl_FragColor = finite(vec4((lit + glow) * smoothstep(0.0, 0.6, uCosmos), 1.0));
}
`
export const airFragment = /* glsl */ `
${common}
uniform vec3 uAir, uHole;
uniform float uHover;
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  vec3 v = normalize(cameraPosition - vWorld), n = normalize(vNormalW);
  float d = max(dot(-n, v), 0.0);
  float halo = pow(d * 2.05, 3.0);
  float soft = sat(dot(n, normalize(uHole - vWorld + vec3(0.0, 80.0, 150.0))) * 0.5 + 0.55);
  gl_FragColor = finite(vec4(uAir * halo * soft * soft * (0.30 + 0.4 * uLevel + 0.45 * uHover) * uCosmos, 0.0));
}
`
export const ringFragment = /* glsl */ `
${common}
${spaceWaves}
${volume}
uniform vec3 uHole;
uniform float uInner, uOuter;
varying vec3 vObject;
varying vec3 vWorld;
void main() {
  float r = length(vObject.xy), k = (r - uInner) / (uOuter - uInner);
  float a = atan(vObject.y, vObject.x);
  float lanes = noise3(vec3(k * 2.3, 0.37, 0.61)).r * 0.6 + noise3(vec3(k * 9.0, 0.13, 0.27)).g * 0.55;
  float grain = noise3(vec3(vObject.xy * 0.9, 0.4)).b;
  float gap = smoothstep(0.012, 0.03, abs(k - 0.62));
  float alpha = smoothstep(0.0, 0.06, k) * smoothstep(1.0, 0.86, k) * smoothstep(0.28, 0.72, lanes) * gap;
  vec3 c = mix(vec3(0.24, 0.13, 0.36), vec3(0.92, 0.62, 0.38), smoothstep(0.35, 0.75, lanes)) * (0.35 + grain * 0.6);
  // A snap runs once around the ring.
  for (int i = 0; i < WAVES; i++) {
    vec4 w = uWaves[i];
    if (w.x < 0.0) continue;
    float at = abs(fract((a / TAU) - w.x * 0.75 + 0.5) - 0.5);
    c += waveTint(w.z) * exp(-at * at * 900.0) * w.y * (1.0 - w.x / w.w) * 3.0;
  }
  c += c * (uLevel * 0.4 + uLoud * 0.8);
  vec4 s = spaceWaves(length(vWorld - uWaveOrigin));
  c += s.rgb * 0.5;
  gl_FragColor = finite(vec4(c * alpha * uCosmos, alpha * 0.85 * uCosmos));
}
`
/** A ring of points written by the visitor's voice, sample by sample. */
export const traceVertex = /* glsl */ `
${common}
uniform float uPixel, uRadius;
attribute vec4 aTrace; // angle, level, brightness, time written (negative: empty)
attribute float aSpread;
varying vec3 vColor;
void main() {
  float age = uTime - aTrace.w;
  float live = step(0.0, aTrace.w);
  float level = aTrace.y;
  float side = aSpread * 2.0 - 1.0;
  // Mirrored around a base line, like a waveform bent into an orbit.
  float r = uRadius * (1.85 + side * level * 0.55) + (1.0 - live) * (hash11(aTrace.x * 91.0) - 0.5) * 1.6;
  float a = aTrace.x + uTime * 0.02;
  vec3 p = vec3(cos(a) * r, (hash11(aTrace.x * 57.0 + aSpread) - 0.5) * 0.5, sin(a) * r);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float fresh = live * exp(-age * 0.9);
  vec3 tone = mix(vec3(1.0, 0.52, 0.16), mix(vec3(0.95, 0.35, 0.95), vec3(0.25, 0.92, 1.0), smoothstep(0.45, 0.85, aTrace.z)), smoothstep(0.22, 0.55, aTrace.z));
  vColor = mix(vec3(0.35, 0.28, 0.22) * 0.35, tone * (0.55 + level * 1.5), live) * (1.0 + fresh * 5.0) * uCosmos;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uPixel * (0.13 + 0.26 * live * level + fresh * 0.45) / -mv.z, 1.4, 26.0);
}
`
export const traceFragment = /* glsl */ `
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = finite(vec4(vColor * exp(-d * d * 4.0) * smoothstep(1.0, 0.7, d), 0.0));
}
`
/** Great graduated bands, as on an armillary sphere. Radius runs 0.956 to 1. */
export const armillaryFragment = /* glsl */ `
${common}
${spaceWaves}
uniform vec3 uHole;
#define HOLE_R ${blackHole.radius.toFixed(1)}
varying vec3 vLocal;
varying vec3 vWorld;
varying vec3 vNormalW;
float line(float v, float at, float w, float e) { return 1.0 - smoothstep(w, w + e, abs(v - at)); }
void main() {
  float k = (length(vLocal.xy) - 0.956) / 0.044;
  float a = atan(vLocal.y, vLocal.x) / TAU + 0.5;
  float ek = fwidth(k) * 1.2, ea = min(fwidth(a), fwidth(fract(a + 0.5)));
  float rims = line(k, 0.05, 0.018, ek) + line(k, 0.95, 0.018, ek) + line(k, 0.62, 0.006, ek) * 0.6;
  float marks = 0.0;
  for (int i = 0; i < 3; i++) {
    float n = i == 0 ? 720.0 : i == 1 ? 144.0 : 24.0;
    float reach = i == 0 ? 0.62 : i == 1 ? 0.40 : 0.05;
    float c = abs(fract(a * n + 0.5) - 0.5), e = ea * n, w = 0.07 * n / 720.0;
    // Marks merge into an even tone before they can shimmer.
    marks = max(marks, mix(1.0 - smoothstep(w, w + e * 1.3, c), 0.14, smoothstep(0.25, 0.7, e)) * step(reach, k) * step(k, 0.95));
  }
  vec3 n = normalize(vNormalW), v = normalize(cameraPosition - vWorld), l = normalize(uHole - vWorld);
  float sheen = 0.35 + 0.65 * pow(1.0 - abs(dot(n, v)), 2.0) + pow(sat(dot(reflect(-v, dot(n, v) < 0.0 ? -n : n), l)), 6.0);
  // Light travels along the band. A voice sends it faster.
  float run = pow(0.5 + 0.5 * cos((a - uTime * 0.02 - uFlow * 0.05) * TAU), 24.0);
  float ink = sat(rims + marks);
  vec3 c = vec3(1.0, 0.62, 0.27) * ink * (0.35 + 0.9 * run + uLevel * 0.8 + uSnap * 1.5) * sheen * 1.3 + vec3(0.09, 0.05, 0.02) * sheen * step(0.0, k) * 0.35;
  c += spaceWaves(length(vWorld - uWaveOrigin)).rgb * (0.15 + ink) * 0.6;
  // Nothing may cross the pupil of the other eye.
  vec3 ray = normalize(vWorld - cameraPosition), sight = uHole - cameraPosition;
  float miss = length(sight - ray * dot(sight, ray)) / HOLE_R;
  float fade = smoothstep(18.0, 60.0, length(cameraPosition - vWorld)) * uCosmos * mix(0.0, 1.0, smoothstep(6.0, 10.5, miss));
  gl_FragColor = finite(vec4(c * fade, (0.16 + ink * 0.5) * fade));
}
`
