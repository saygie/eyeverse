import { scales } from './scales.glsl.ts'
import { common, irisWaves, lids, studio, volume } from '../glsl/common.ts'

export const ballVertex = /* glsl */ `
varying vec3 vLocal;
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  vLocal = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`

export const scleraFragment = /* glsl */ `
${common}
${lids}
${volume}
uniform sampler2D uSclera;
varying vec3 vLocal;
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  vec3 p = normalize(vLocal);
  float phi = acos(clamp(p.z, -1.0, 1.0));
  vec2 dir = p.xy / max(length(p.xy), 1e-4);
  vec2 uv = 0.5 + dir * phi / 3.14159265;
  vec3 c = texture2D(uSclera, uv).rgb;
  // Blood sits below the surface, so red scatters furthest around the ball.
  vec3 n = normalize(vNormalW);
  vec3 key = normalize(vec3(0.62, 0.42, 0.66)), fill = normalize(vec3(-0.75, -0.30, 0.55));
  float k = dot(n, key);
  vec3 wrap = vec3(0.62, 0.42, 0.34);
  vec3 lit = max((k + wrap) / (1.0 + wrap), 0.0) * vec3(0.95, 0.96, 0.99);
  lit += max((dot(n, fill) + wrap) / (1.0 + wrap), 0.0) * vec3(0.40, 0.21, 0.12);
  float shade = lidShade(vWorld);
  // Light that reaches the corners has passed through skin.
  lit *= mix(vec3(shade * 0.9 + 0.1, shade, shade), vec3(shade), smoothstep(0.2, 0.9, shade));
  c = pow(c, vec3(1.08)) * lit * 0.92;
  float corner = smoothstep(1.28, 1.62, length(toPlane(vWorld)));
  c *= mix(vec3(1.0), vec3(0.42, 0.17, 0.12), corner);
  if (uSnake > 0.5) {
    float cloud = noise3(vLocal*1.5).g;
    c = vec3(0.012,0.009,0.004) * shade * (0.5+cloud);
  }
  // Subconjunctival glow from whatever happens inside the eye.
  float near = exp(-(phi - 0.52) * 5.5);
  c += uGoldLight * near * (uSnap * 0.34 + uLoud * 0.10 + uPunch * 0.22) * shade;
  // The limbus is a soft gradient. The sclera overlaps the iris there.
  float ring = smoothstep(0.500, 0.580, phi + (noise3(vec3(dir * 0.8, 0.2)).r - 0.5) * 0.03);
  c *= mix(vec3(0.62, 0.72, 0.80), vec3(1.0), smoothstep(0.54, 0.66, phi));
  c = mix(vec3(0.010, 0.016, 0.022) * shade, c, ring);
  gl_FragColor = finite(vec4(c, 1.0));
}
`

/** The tear film: one continuous wet surface over cornea and sclera. */
export const filmFragment = /* glsl */ `
uniform float uMembrane;
${common}
${lids}
${irisWaves}
${studio}
${volume}
varying vec3 vLocal;
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vNormalW);
  float r = length(vLocal.xy);
  float white = smoothstep(0.96, 1.10, r);
  // The conjunctiva is uneven. The cornea is nearly perfect.
  vec3 wob = noise3(vLocal * 0.62 + vec3(0.0, uTime * 0.004, 0.0)).rgb - 0.45;
  vec3 fine = noise3(vLocal * 2.7).rgb - 0.45;
  n = normalize(n + wob * mix(0.012, 0.22, white) + fine * mix(0.0, 0.16, white));
  vec4 w = irisWaves(r);
  n = normalize(n + vec3(vLocal.xy / max(r, 1e-3), 0.0) * w.w * 2.2 * (1.0 - white));
  vec2 q = toPlane(vWorld);
  vec2 e = lidEdges(q.x);
  // Tears collect along the lower lid and bend the surface upwards.
  float pool = exp(-pow((q.y - e.y - 0.012) / 0.020, 2.0));
  n = normalize(n + vec3(0.0, 0.85, 0.15) * pool);
  float fres = 0.026 + 0.974 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
  vec3 env = studio(reflect(-v, n));
  float open = smoothstep(0.0, 0.10, e.x - q.y) * smoothstep(-0.02, 0.01, q.y - e.y);
  // The lashes hang into the light and leave their pattern in the reflection.
  float lash = 1.0 - 0.6 * (1.0 - smoothstep(0.08, 0.34, e.x - q.y));
  vec3 c = env * fres * mix(3.1, 2.1, white) * open * lash;
  float key = pow(max(dot(reflect(-v, n), normalize(vec3(0.62, 0.42, 0.66))), 0.0), 240.0);
  c += vec3(1.0, 0.95, 0.88) * key * white * 0.9 * open;
  c += vec3(0.75, 0.86, 1.0) * pool * open * 0.045;
  c += uGoldLight * uSnap * 0.05 * open;
  if (uSnake > 0.5) {
    // Replace the rectangular studio reflection with a broken patch of sky.
    vec3 sky = reflect(-v,n);
    float cloud = noise3(sky*1.7).r;
    vec2 at = (sky.xy-vec2(-0.42,0.45))*vec2(4.9,10.8);
    float glint = 1.0-smoothstep(0.49,0.83,length(at)+0.98*(cloud-0.5));
    c = (vec3(0.83,0.90,1.0)*glint*(0.18+cloud)) * open;
    c += vec3(0.38,0.31,0.16)*pool*open*0.085;
    c += vec3(0.025,0.032,0.038)*fres*open;
  }
  float near = smoothstep(0.02, 0.5, length(cameraPosition - vWorld));
  float fade = near * smoothstep(0.0, 0.35, uLens);
  float alpha = sat(fres * 0.8) * open;
  // The translucent film sweeps from the inner corner across the curved cornea.
  if (uMembrane > 0.0) {
    // Fan out from the inner canthus. The thicker leading fold bows over the iris.
    float reach = max(0.05, 4.0*uMembrane);
    float depth = reach - 1.84 - q.x + q.y*0.39 - q.y*q.y*0.56;
    float cover = smoothstep(-0.008,0.012,depth);
    float fan = (q.y+0.17)/(2.38+q.x);
    vec3 silk = noise3(vec3(depth*0.31,fan*3.6,0.23)).rgb;
    float arc = fan + 0.018*silk.r + 0.006*sin(depth*8.0+fan*14.0);
    float strands = pow(sat(0.5+0.5*sin(arc*289.0+silk.b*6.0)),7.0);
    float veins = exp(-abs(sin(arc*42.0+silk.g*2.6))*18.0)*smoothstep(0.08,0.62,depth);
    float fold = exp(-abs(depth-0.035)*16.0);
    float density = sat(0.69+0.21*silk.g+0.035*strands+0.15*fold+0.1*veins)*cover;
    vec3 film = mix(vec3(0.001,0.003,0.005),vec3(0.023,0.043,0.035),silk.r);
    film *= (1.0-0.78*veins)*(0.72+0.35*strands);
    film += vec3(0.026,0.038,0.021)*fold;
    float lip = exp(-abs(depth)*93.0)*(0.3+0.85*silk.b);
    c = c*(1.0-density*0.91) + film*density + vec3(0.105,0.145,0.09)*lip;
    alpha = mix(alpha,1.0,density);
  }
  gl_FragColor = finite(vec4(c * fade, alpha * fade));
}
`

/** Places points on the closed skin around the eye. Shared with the lashes. */
export const lidGeometry = /* glsl */ `
uniform mat3 uGaze;
/**
 * Ray from the portrait camera through q, lifted onto the lid surface. The skin
 * rests on the eye as it stands now: when the eye turns, the bulge of the
 * cornea travels below the lid and lifts it somewhere else.
 */
vec3 onLid(vec2 q, float thick, float floorZ) {
  vec3 o = uRest, d = normalize(vec3(q, IRIS_Z) - uRest);
  float R = EYE_R + thick;
  float b = dot(o, d), k = b * b - dot(o, o) + R * R;
  float zBall = k > 0.0 ? (o + d * (-b - sqrt(k))).z : -1.0;
  vec3 axis = uGaze[2];
  vec3 oc = o - axis * CORNEA_Z;
  float Rc = CORNEA_R + thick;
  float bc = dot(oc, d), kc = bc * bc - dot(oc, oc) + Rc * Rc;
  float zCornea = kc > 0.0 ? (o + d * (-bc - sqrt(kc))).z : -1.0;
  // Skin drapes over the bulge of the cornea without showing its rim.
  float z = mix(zBall, max(zBall, zCornea), 1.0 - smoothstep(0.72, 1.30, length(q - axis.xy * IRIS_Z)));
  float s = 0.18, h = sat(0.5 + 0.5 * (z - floorZ) / s);
  z = mix(floorZ, z, h) + s * h * (1.0 - h);
  return o + d * ((z - o.z) / d.z);
}
`

export const lidVertex = /* glsl */ `
${common}
${lids}
${lidGeometry}
attribute vec3 aLid; // plane y at rest, v (0 at the margin), side
varying vec2 vPlane;
varying vec3 vWorld;
varying vec3 vNormalW;
varying float vV;
varying float vSide;
vec3 place(vec2 q0, float v, float side) {
  vec2 rest = texture2D(uMargins, vec2((q0.x + 3.0) / 6.0, 0.5)).rg;
  vec2 now = lidEdges(q0.x);
  float moved = side > 0.0 ? now.x - rest.x : now.y - rest.y;
  float rest1 = 1.0 - sat(v) * sat(v);
  float hold = rest1 * rest1 * rest1;
  vec2 q = q0 + vec2(0.0, moved * hold);
  vPlane = q;
  float thick = 0.045 + 0.13 * smoothstep(0.0, 0.35, v) + 0.02 * sin(sat(v * 6.0) * 3.14159);
  // Beyond the corners the lids are one skin, so there they lie equally deep.
  float apart = smoothstep(0.0, 0.32, rest.x - rest.y);
  // Closed, the upper lid lies over the lower one.
  thick += 0.030 * uBlink * apart * step(0.0, side) * (1.0 - smoothstep(0.0, 0.3, v));
  vec3 p = onLid(q, thick, 1.12 + 0.10 * side * mix(apart, 1.0, smoothstep(0.0, 0.5, v)) + 0.25 * smoothstep(0.1, 0.9, v));
  // The rim turns inwards and rests on the eye.
  p.z -= max(-v, 0.0) * 0.16 * apart;
  // Skin takes the shock a moment after the eye.
  p.z += uPunch * 0.012 * sin(v * 14.0 - uTime * 26.0) * exp(-v * 2.0) * step(0.0, v);
  return p;
}
void main() {
  vec2 q = vec2(position.x, aLid.x);
  vec3 p = place(q, aLid.y, aLid.z);
  float e = 0.02;
  vec3 px = place(q + vec2(e, 0.0), aLid.y, aLid.z);
  vec3 py = place(q + vec2(0.0, e * aLid.z), aLid.y + e, aLid.z);
  place(q, aLid.y, aLid.z);
  vec3 n = normalize(cross(px - p, py - p)) * aLid.z;
  vNormalW = n.z < 0.0 ? -n : n;
  vWorld = p;
  vV = aLid.y;
  vSide = aLid.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`

export const lidFragment = /* glsl */ `
${common}
${lids}
${volume}
${scales}
uniform sampler2D uSkin, uLidSkin, uLidTone, uCorner;
uniform mat3 uGaze;
varying vec2 vPlane;
varying vec3 vWorld;
varying vec3 vNormalW;
varying float vV;
varying float vSide;
const vec3 GREY = vec3(0.3, 0.55, 0.15);
vec2 photo(vec2 q) { return vec2((q.x * PHOTO_PX + PHOTO_X) / PHOTO_W, 1.0 - (PHOTO_Y - q.y * PHOTO_PX) / PHOTO_H); }
/** The crease of the upper lid, traced in the photograph and continued above it. */
float creaseLine(float x) { float d = x - 0.1; return 1.30 - (d < 0.0 ? 0.2426 : 0.139) * d * d; }
/** The photograph under moving lights. */
vec3 photographed(vec2 uv, vec3 ng, vec3 v) {
  vec3 c = texture2D(uSkin, uv).rgb;
  float l = dot(c, GREY);
  vec2 e = vec2(0.0011, 0.0018);
  float gx = dot(texture2D(uSkin, uv + vec2(e.x, 0.0)).rgb - texture2D(uSkin, uv - vec2(e.x, 0.0)).rgb, GREY);
  float gy = dot(texture2D(uSkin, uv + vec2(0.0, e.y)).rgb - texture2D(uSkin, uv - vec2(0.0, e.y)).rgb, GREY);
  vec3 micro = noise3(vWorld * vec3(3.1, 3.1, 1.7)).rga - 0.5;
  vec3 n = normalize(ng + vec3(-gx, -gy, 0.0) * 1.7 + micro * 0.22);
  // The photograph carries the exposure. These lights add what moves.
  vec3 key = normalize(vec3(0.55, 0.62, 0.56)), rim = normalize(vec3(-0.85, 0.12, 0.42));
  vec3 color = c * (0.98 + 0.20 * max(dot(n, key), 0.0));
  float wet = smoothstep(0.10, 0.62, l);
  color += vec3(1.0, 0.86, 0.72) * pow(max(dot(n, normalize(key + v)), 0.0), 46.0) * wet * 0.34;
  color += vec3(1.0, 0.48, 0.18) * pow(max(dot(n, normalize(rim + v)), 0.0), 30.0) * wet * 0.42;
  // Moisture sparkles as the head moves by fractions of a degree.
  float cell = hash21(floor(uv * vec2(880.0, 500.0)));
  float tw = pow(0.5 + 0.5 * sin(cell * 60.0 + dot(v.xy, vec2(230.0, 170.0)) + uTime * 0.35), 9.0);
  return color + c * smoothstep(0.42, 0.95, l) * tw * 1.25;
}

/**
 * Skin that lies folded away while the eye is open. s is fixed to the skin
 * itself, so it slides out of the crease and never stretches. soft: how far the
 * skin lies outside the focus of the photograph.
 */
vec3 unfolded(vec2 s, float soft, vec3 tone, vec3 ng, vec3 v) {
  vec2 uv = s * 0.5;
  float e = 0.0011;
  float blur = soft * 3.0;
  vec4 t = texture2D(uLidSkin, uv, blur);
  vec2 tx = texture2D(uLidSkin, uv + vec2(e, 0.0), blur).rg, ty = texture2D(uLidSkin, uv + vec2(0.0, e), blur).rg;
  // Folds gather towards the crease and smooth out over the lashes.
  float loose = 0.80;
  vec2 slope = vec2(tx.r - t.r, ty.r - t.r) * 1.30 - vec2(tx.g - t.g, ty.g - t.g) * 1.7 * loose;
  vec3 n = normalize(ng - vec3(slope, 0.0));
  // Every plate leans a little its own way.
  vec3 g = normalize(n + vec3(fract(t.a * 7.0) - 0.5, fract(t.a * 13.0) - 0.5, 0.0) * 0.62);
  vec3 key = normalize(vec3(-0.42, 0.66, 0.62)), rim = normalize(vec3(-0.92, 0.10, 0.38)), cool = normalize(vec3(0.86, 0.22, 0.46));

  vec3 skin = tone * mix(0.86, 1.10, smoothstep(0.25, 0.75, t.b));
  // The thinnest skin of the body lets a few veins through.
  float vein = smoothstep(0.90, 0.985, noise3(vec3(s.x * 0.42 + s.y * 0.1, s.y * 0.36, 0.63)).b);
  skin = mix(skin, skin * vec3(0.72, 0.70, 0.95), vein * 0.16);
  float cavity = mix(0.80, 1.0, smoothstep(0.10, 0.70, t.r)) * (1.0 - 0.16 * smoothstep(0.15, 1.0, t.g) * loose);

  float d = dot(n, key), wrap = sat((d + 0.30) / 1.30);
  vec3 c = skin * (vec3(1.0, 0.86, 0.72) * wrap * wrap * 1.55 + vec3(1.0, 0.45, 0.20) * sat(dot(n, rim)) * 0.75 + vec3(0.75, 0.42, 0.62) * sat(dot(n, cool)) * 0.30);
  // Light that has travelled below the surface comes back red.
  c += skin * vec3(0.55, 0.06, 0.02) * smoothstep(-0.2, 0.3, d) * (1.0 - smoothstep(0.3, 0.9, d)) * 0.8;
  c *= cavity;
  // Moisture: a soft sheen over the bulge, broken into glints by the plates.
  float gloss = pow(sat(dot(ng, normalize(key + v))), 5.0);
  float shine = pow(sat(dot(g, normalize(key + v))), 48.0) * 1.6 * (0.35 + 2.2 * gloss) + pow(sat(dot(n, normalize(key + v))), 9.0) * 0.22;
  float side = pow(sat(dot(g, normalize(rim + v))), 40.0), pink = pow(sat(dot(g, normalize(cool + v))), 40.0);
  c += (vec3(1.0, 0.80, 0.62) * shine + vec3(1.0, 0.52, 0.24) * side * 1.30 + vec3(0.95, 0.66, 0.80) * pink * 0.70) * smoothstep(0.35, 0.80, t.r) * (1.0 - smoothstep(0.0, 0.55, soft));
  return c;
}
/** Colour of the skin in the photograph where lashes cover it. */
vec3 toneAt(vec2 q, float lod) { return textureLod(uLidTone, clamp(photo(q), 0.006, 0.985), lod).rgb; }
/** 1 on a painted lash. raw: the photograph, tone: the skin behind. */
float strand(vec3 raw, vec3 tone) {
  float l = dot(raw, GREY);
  return smoothstep(0.62, 0.30, l / max(dot(tone, GREY), 1e-3)) * smoothstep(0.16, 0.08, l);
}
/** Lit colour of the inner corner, without lashes and without their shadow. */
vec3 cornerTone(vec2 q) { return vec3(0.68, 0.79, 0.94) * texture2D(uCorner, clamp(vec2((q.x * PHOTO_PX + PHOTO_X) / 800.0, 1.0 - (PHOTO_Y - q.y * PHOTO_PX) / 780.0), 0.004, 0.996)).rgb; }
/** The side of the nose, out of focus in the photograph. */
vec3 beside(vec2 q) { return cornerTone(q) * (1.18 + 0.12 * texture2D(uLidSkin, q * 0.23).b); }
float outOfFocus(float x) { return smoothstep(-1.42, -1.90, x); }
/** The same sheet where it is held: beside the inner corner. */
vec3 cornerSkin(vec2 q, vec3 ng, vec3 v) { return unfolded(q, outOfFocus(q.x), cornerTone(q), ng, v); }
/** The eyeball bulges into the closed lid: lit from the upper left, darker at the sides. */
float bulge(vec2 q) { vec2 off = q - vec2(-0.25, 0.10); return 0.24 + 0.98 * exp(-dot(off, off * vec2(0.42, 0.62))); }
/** The short fold in which the closed lids run out towards the nose. */
float canthus(vec2 q, float line) {
  float d = (q.y - line) / (0.034 + 0.07 * sat(-1.5 - q.x));
  return 1.0 - 0.80 * exp(-d * d) * smoothstep(-2.02, -1.66, q.x) * smoothstep(-1.36, -1.54, q.x);
}
/** The photograph with its upper lashes taken off. */
vec3 bare(vec2 q, vec3 ng, vec3 v) {
  vec2 uv = photo(q);
  vec3 tone = toneAt(q, 0.0);
  float lash = 0.0;
  // A strand is soft at its sides, so look a little around it.
  for (int i = 0; i < 5; i++) {
    vec2 o = i == 0 ? vec2(0.0) : vec2(i < 3 ? 0.0022 : 0.0, i < 3 ? 0.0 : 0.0036) * (i % 2 == 0 ? 1.0 : -1.0);
    lash = max(lash, strand(texture2D(uSkin, uv + o).rgb, tone));
  }
  vec4 t = texture2D(uLidSkin, q * 0.5);
  vec3 filled = tone * (0.66 + 0.50 * t.r) * (1.0 - 0.12 * t.g);
  return mix(photographed(uv, ng, v), filled, lash);
}
void main() {
  // The rim ends where it meets the eye, on the white and on the cornea alike.
  if (vV < 0.0 && min(length(vWorld) - EYE_R, length(vWorld - uGaze[2] * CORNEA_Z) - CORNEA_R) < 0.0 && uLens > 0.5) discard;
  vec3 ng = normalize(vNormalW), v = normalize(cameraPosition - vWorld);
  float x = vPlane.x, y = vPlane.y;

  vec2 rest = texture2D(uMargins, vec2((x + 3.0) / 6.0, 0.5)).rg, now = lidEdges(x);
  float opening = smoothstep(0.0, 0.12, rest.x - rest.y);
  if (uSnake > 0.5) {
    float up = step(0.0,vSide);
    float margin = mix(now.y-y,y-now.x,up);
    float shift = mix(now.y-rest.y,now.x-rest.x,up);
    vec2 anchored = vec2(x,y-shift*pow(1.0-sat(vV)*sat(vV),3.0));
    vec3 skin = viperScales(anchored, mix(0.2,margin,opening),ng,v);
    skin *= 1.0 + uPunch*0.26 + uSnap*0.42;
    gl_FragColor = finite(vec4(skin,1.0));
    return;
  }
  vec3 color;
  if (vSide < 0.0) {
    // The lower lid only moves by a hair, so it stays the photograph.
    float moved = (now.y - rest.y) * exp(-max(now.y - y, 0.0) * 2.5);
    color = photographed(photo(vec2(x, y - moved)), ng, v);
    // Lashes and the lid above keep the light away as they arrive.
    color *= 1.0 - 0.80 * smoothstep(0.35, 1.0, uBlink) * opening * exp(-max(now.y - y, 0.0) * 3.6);
    // Where the lids touch there is no light at all.
    color *= 1.0 - 0.92 * smoothstep(0.80, 1.0, uBlink) * opening * smoothstep(0.115, 0.05, now.y - y);
    // Beside the corner the two lids are one skin, so what changes above the
    // line between them runs on below it.
    float along = smoothstep(0.05, 0.36, uBlink) * smoothstep(-1.40, -1.62, x) * smoothstep(-0.70, -0.22, y);
    if (along > 0.0) color = mix(color, cornerSkin(vPlane, ng, v) * bulge(vPlane) * canthus(vPlane, now.x), along);
    if (vV < 0.0) color *= mix(1.0, mix(0.85, 0.5, sat(-vV)), opening);
  } else {
    float moved = now.x - rest.x, up = y - now.x;
    // Around the eye nothing moves. Below the crease the skin slides down as a
    // sheet, and what comes out from under the crease continues it.
    float isLid = smoothstep(-0.02, 0.02, creaseLine(x) - y);
    // While the eye only looks around, the skin gives way by a hair and is at rest
    // again before the photograph ends.
    float rigid = mix(1.0 - smoothstep(rest.x, 0.90, y), 1.0, smoothstep(0.0, 0.05, uBlink));
    vec2 on = vec2(x, y - moved * isLid * rigid);
    color = photographed(photo(on), ng, v);
    float going = smoothstep(0.0, 0.05, uBlink);
    if (going > 0.0) {
      color = mix(color, bare(on, ng, v), going);
      // As the lid comes down its skin takes over everywhere below the crease,
      // from one corner to the other. Towards the nose it takes on the colour and
      // the light of what lies beside it, so it has no edge of its own.
      float leaving = smoothstep(0.05, 0.36, uBlink);
      float nose = smoothstep(-0.86, -1.62, x);
      float fresh = max(smoothstep(0.86, 0.97, photo(on).y), leaving) * isLid;
      if (fresh > 0.0) {
        vec3 tone = (toneAt(vec2(x * 0.80 - 0.42, 0.84), 5.0) + toneAt(vec2(x * 0.80, 0.84), 5.0) + toneAt(vec2(x * 0.80 + 0.42, 0.84), 5.0)) * 0.36;
        // One sheet from the outer corner to the nose. In the middle it travels with
        // the margin, and it is held at the inner corner, where the lids are tied
        // to the bone, so it gives way little by little in between.
        vec2 sheet = vec2(x, y - now.x * (1.0 - nose));
        color = mix(color, unfolded(sheet, outOfFocus(x), mix(tone, cornerTone(vPlane), nose), ng, v), fresh);
      }
      // Tips of the painted lashes reach over the crease onto the nose.
      color = mix(color, beside(vPlane), leaving * (1.0 - isLid) * smoothstep(-1.20, -1.60, x) * smoothstep(1.00, 0.62, y));
      // The painted lashes fold down onto the edge of the lid, and are gone
      // before the modelled ones point towards the viewer.
      float upright = 1.0 - smoothstep(0.0, 0.42, uBlink);
      if (upright > 0.04) {
        vec2 q = vec2(x, rest.x + up / upright);
        float k = strand(texture2D(uSkin, photo(q)).rgb, toneAt(q, 0.0)) * smoothstep(0.99, 0.84, photo(q).y) * smoothstep(0.04, 0.30, upright) * smoothstep(-1.80, -1.50, x);
        color = mix(color, vec3(0.010, 0.005, 0.004), k * 0.92 * going);
      }
      color *= mix(1.0, bulge(vPlane), smoothstep(0.0, 0.8, uBlink) * isLid);
      color *= mix(1.0, canthus(vPlane, now.x), leaving);
      // Rounded towards the lashes, which shade their own roots.
      color *= mix(1.0, mix(0.20, 1.0, smoothstep(-0.01, 0.20, up)), leaving * smoothstep(-1.60, -1.22, x));
    }
    if (vV < 0.0) {
      // The rim of the lid turns under: moist and pink outside, lost in its own
      // shadow where it touches the eye.
      float under = sat(-vV);
      vec3 rim = mix(vec3(0.060, 0.018, 0.012), vec3(0.003, 0.001, 0.001), smoothstep(0.0, 0.85, under));
      rim += vec3(0.10, 0.06, 0.05) * pow(max(dot(ng, normalize(vec3(0.3, -0.5, 0.8))), 0.0), 24.0) * (1.0 - under);
      color = mix(color, rim, opening);
    }
  }
  // Light leaving the iris falls on the margins first, unless the eye is shut.
  vec3 to = vec3(0.0, 0.0, 1.9) - vWorld;
  float bounce = max(dot(ng, normalize(to + vec3(0.0, 0.0, 1.6))), 0.0) / (0.5 + dot(to, to) * 1.7) * (1.0 - 0.9 * uBlink);
  color += (color * 1.4 + 0.02) * uGoldLight * bounce * (uSnap * 3.6 + uPunch * 2.2 + uLoud * 0.9 + uLevel * 0.22);
  // Beyond the photograph the frame falls into shadow.
  vec2 o = max(abs(photo(vPlane) - 0.5) - 0.5, 0.0);
  color *= exp(-dot(o, o) * 40.0);
  gl_FragColor = finite(vec4(color, 1.0));
}
`

export const lashVertex = /* glsl */ `
${common}
${lids}
${lidGeometry}
attribute vec4 aLash; // root x, side, length, seed
attribute vec2 aAt;   // along, across
varying float vT;
varying float vAcross;
varying vec3 vTangent;
varying vec3 vWorld;
varying float vSoft;
vec3 curve(vec3 a, vec3 b, vec3 c, vec3 d, float t) {
  float u = 1.0 - t;
  return a * u * u * u + b * 3.0 * u * u * t + c * 3.0 * u * t * t + d * t * t * t;
}
void main() {
  // A side beyond one marks strands that the photograph supplies while the eye is open.
  float x = aLash.x, side = sign(aLash.y), len = aLash.z, seed = aLash.w, spare = step(1.5, aLash.y);
  vec2 e = lidEdges(x);
  float depth = hash11(seed + 3.0) * 0.045;
  // They grow out of the very edge once the lid is on its way.
  vec3 root = onLid(vec2(x, side > 0.0 ? e.x + depth * (1.0 - smoothstep(0.0, 0.3, uBlink)) + 0.016 * smoothstep(0.0, 0.3, uBlink) : e.y - depth - 0.045), 0.055, 1.0);
  float fan = clamp((x + 0.02) * 0.78, -1.25, 1.25) + (hash11(seed) - 0.5) * 0.34;
  float lift = hash11(seed + 1.0) - 0.5;
  vec3 b, c, d;
  if (side > 0.0) {
    b = vec3(fan * 0.20, -0.10, 0.30); c = vec3(fan * 0.66, 0.02 + lift * 0.10, 0.62); d = vec3(fan * 1.02, 0.52 + lift * 0.26, 0.74);
  } else {
    b = vec3(fan * 0.14, 0.02, 0.20); c = vec3(fan * 0.52, -0.22, 0.30); d = vec3(fan * 1.05 + lift * 0.25, -0.74 + lift * 0.20, 0.16);
  }
  // Lashes turn with the lid they grow from: down as it comes down.
  float turn = side > 0.0 ? uLidUp * 0.6 - 0.95 * smoothstep(0.0, 0.62, uBlink) : -uBlink * 0.10;
  turn += (sin(uTime * 0.9 + x * 2.0) * 0.006 + uPunch * 0.10 * sin(uTime * 34.0 + seed * 9.0));
  mat2 m = rot(turn);
  b.yz = m * b.yz; c.yz = m * c.yz; d.yz = m * d.yz;
  float t = aAt.x;
  vec3 p = curve(root, root + b * len, root + c * len, root + d * len, t);
  vec3 p2 = curve(root, root + b * len, root + c * len, root + d * len, t + 0.02);
  vec3 tangent = normalize(p2 - p);
  vec3 view = cameraPosition - p;
  float dist = length(view);
  vec3 across = normalize(cross(tangent, view / dist));
  float focus = abs(dist - (uRest.z - 2.0)) * 0.0035;
  float width = (0.0062 + 0.003 * hash11(seed + 2.0)) * (side > 0.0 ? 1.0 : 0.62) * pow(1.0 - t * 0.98, 0.8);
  if (side > 0.0) width *= mix(1.0, 0.82, uBlink) * (1.0 - 1.1 * uBlink * (1.0 - uBlink)) * mix(1.0, smoothstep(0.26, 0.66, uBlink), spare);
  float blur = focus * (0.3 + 0.7 * t) + dist * uPixelSize;
  vSoft = blur / (width + blur);
  p += across * aAt.y * (width + blur);
  vT = t;
  vAcross = aAt.y;
  vTangent = tangent;
  vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`

export const lashFragment = /* glsl */ `
${common}
uniform float uBlink;
varying float vT;
varying float vAcross;
varying vec3 vTangent;
varying vec3 vWorld;
varying float vSoft;
void main() {
  vec3 v = normalize(cameraPosition - vWorld), t = normalize(vTangent);
  float edge = 1.0 - smoothstep(1.0 - min(vSoft * 1.6 + 0.08, 0.98), 1.0, abs(vAcross));
  float alpha = edge * (1.0 - vSoft * 0.55 * (1.0 - 0.7 * uBlink)) * smoothstep(1.0, 0.86, vT) * smoothstep(0.0, 0.03 + 0.09 * uBlink, vT);
  // Kajiya and Kay: a strand reflects a cone, not a point.
  vec3 key = normalize(vec3(0.55, 0.62, 0.56)), rim = normalize(vec3(-0.85, 0.05, 0.30));
  float k = pow(max(0.0, sqrt(max(0.0, 1.0 - pow(abs(dot(t, normalize(key + v))), 2.0)))), 90.0);
  float r = pow(max(0.0, sqrt(max(0.0, 1.0 - pow(abs(dot(t, normalize(rim + v))), 2.0)))), 60.0);
  vec3 c = vec3(0.010, 0.0065, 0.005);
  c += vec3(0.55, 0.46, 0.38) * k * 0.20 * (1.0 - 0.92 * smoothstep(0.0, 0.35, uBlink)) + vec3(1.0, 0.42, 0.12) * r * smoothstep(0.5, -1.4, vWorld.x) * 0.55;
  c *= 1.0 - 0.45 * uBlink;
  c += uGoldLight * (uSnap * 0.30 + uPunch * 0.16) * smoothstep(0.9, 0.0, vT) * 0.35;
  alpha *= smoothstep(0.10, 0.9, length(cameraPosition - vWorld));
  gl_FragColor = finite(vec4(c, alpha));
}
`

export const scuteVertex = /* glsl */ `
${common}
${lids}
${lidGeometry}
attribute vec4 aPlate;
varying vec3 vPlate, vWorld, vStone;
void main() {
  vec2 edge = lidEdges(position.x);
  float y = aPlate.w > 0.0 ? edge.x : edge.y;
  vec2 q = vec2(position.x, y + position.y);
  float base = 0.062 + 0.118*smoothstep(0.0,0.25,abs(position.y));
  vec3 world = onLid(q,base,1.22+0.18*smoothstep(0.1,0.65,abs(position.y)));
  world += normalize(world - uRest) * -position.z;
  vStone = position;
  vPlate = aPlate.xyz;
  vWorld = world;
  gl_Position = projectionMatrix * viewMatrix * vec4(world,1.0);
}
`

export const scuteFragment = /* glsl */ `
${common}
${volume}
varying vec3 vPlate, vWorld, vStone;
void main() {
  float t = vPlate.x, across = vPlate.y, seed = vPlate.z;
  vec3 v = normalize(cameraPosition-vWorld);
  vec3 n = normalize(cross(dFdx(vWorld),dFdy(vWorld)));
  vec3 key = normalize(vec3(-0.36,0.77,0.63));
  vec3 grain = noise3(vStone*vec3(3.9,6.1,5.3)+seed*11.0).rgb;
  vec3 pores = noise3(vStone*vec3(18.0,29.0,25.0)+seed*17.0).rgb;
  float striae = sin(across*49.0+grain.g*8.0+t*4.0);
  n = normalize(n + (grain-0.5)*0.24 + (pores-0.5)*0.19 + vec3(0.0,striae*0.038,0.0));
  float keel = exp(-abs(across)*8.0);
  float ochre = smoothstep(0.53,0.78,grain.r*0.54+seed*0.32+pores.b*0.27+keel*0.19);
  vec3 shell = mix(vec3(0.018,0.033,0.032),vec3(0.30,0.194,0.035),ochre);
  shell += vec3(0.29,0.17,0.031)*smoothstep(0.67,1.0,t);
  shell *= (0.58+grain.b*0.56+pores.g*0.31+0.06*striae);
  float pits = smoothstep(0.44,0.64,pores.r*0.68+grain.g*0.32);
  shell *= 0.37+0.94*pits;
  float highlight = pow(sat(dot(n,normalize(v+key))),19.0);
  vec3 c = shell*(0.14+1.18*sat(dot(n,key))) + vec3(0.54,0.51,0.38)*highlight*(0.36+grain.r);
  c += vec3(0.043,0.075,0.092)*sat(dot(n,normalize(vec3(0.6,-0.6,0.1))));
  float edge = pow(1.0-sat(dot(n,v)),3.0);
  c += vec3(0.65,0.48,0.17)*(0.08+0.92*keel)*smoothstep(0.28,0.91,t)*pits;
  c += vec3(0.23,0.26,0.24)*edge*(0.25+pores.r);
  c *= smoothstep(0.0,0.36,t)*(0.36+0.64*smoothstep(0.0,0.63,1.0-abs(across)));
  gl_FragColor = finite(vec4(c,1.0));
}
`
