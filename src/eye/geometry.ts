import { BufferAttribute, BufferGeometry, LatheGeometry, RingGeometry, Vector2 } from 'three'
import anatomy from './anatomy.json' with { type: 'json' }
import { corneaZ, limbusZ } from '../glsl/common.ts'
import { mulberry, smoothstep } from '../core/math.ts'

const { eyeRadius: R, corneaRadius, irisZ, image } = anatomy

/** Turns a lathe around y into a surface of revolution around the gaze axis. */
const revolve = (points: Vector2[], segments: number) => {
  const g = new LatheGeometry(points, segments)
  g.rotateX(Math.PI / 2)
  g.computeVertexNormals()
  return g
}
export function scleraGeometry() {
  const points: Vector2[] = []
  // From the back of the visible ball to just inside the limbus.
  for (let i = 0; i <= 56; i++) {
    const phi = 1.75 + (0.502 - 1.75) * (i / 56)
    points.push(new Vector2(Math.sin(phi) * R, Math.cos(phi) * R))
  }
  return revolve(points, 128)
}
/** Cornea and sclera as one wet surface with a smooth transition. */
export function filmGeometry() {
  const points: Vector2[] = []
  const height = (r: number) => {
    const cornea = corneaZ + Math.sqrt(Math.max(0, corneaRadius ** 2 - r * r))
    const ball = Math.sqrt(Math.max(0, R * R - r * r))
    const k = 0.13
    const h = Math.min(1, Math.max(0, 0.5 + (0.5 * (cornea - ball)) / k))
    return ball + (cornea - ball) * h + k * h * (1 - h) + 0.004
  }
  for (let i = 0; i <= 80; i++) {
    const r = 1.94 * (1 - i / 80)
    points.push(new Vector2(Math.max(r, 1e-4), height(r)))
  }
  return revolve(points, 144)
}
export function irisGeometry() {
  const g = new RingGeometry(0.012, 1.055, 220, 90)
  g.translate(0, 0, irisZ)
  return g
}

const toX = (px: number) => (px - image.irisX) / image.irisPx
const toY = (py: number) => (image.irisY - py) / image.irisPx
function read(line: number[][], x: number) {
  const px = x * image.irisPx + image.irisX
  let i = 0
  while (i < line.length - 2 && px > line[i + 1][0]) i++
  const [a, b] = [line[i], line[i + 1]]
  return toY(a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (px - a[0]) / (b[0] - a[0]))))
}

/** One sheet per lid: a rim that rests on the eye, then skin to the frame. */
export function lidMesh() {
  const columns = 220
  const rows = 64
  const rim = 3
  const left = toX(-360)
  const right = toX(2080)
  const position: number[] = []
  const lid: number[] = []
  const index: number[] = []
  for (const side of [1, -1]) {
    const start = position.length / 3
    const outer = side > 0 ? 1.7 : -1.8
    for (let i = 0; i <= columns; i++) {
      const x = left + ((right - left) * i) / columns
      // The runtime reads a blurred margin, so sample a small neighbourhood here too.
      let edge = 0
      for (let k = -3; k <= 3; k++) edge += read(side > 0 ? anatomy.upper : anatomy.lower, x + k * 0.012) / 7
      for (let j = -rim; j <= rows; j++) {
        const v = j < 0 ? j / rim : Math.pow(j / rows, 1.45)
        const y = j < 0 ? edge - side * 0.012 * -v : edge + (outer - edge) * v
        position.push(x, 0, 0)
        lid.push(y, v, side)
      }
    }
    const n = rows + rim + 1
    for (let i = 0; i < columns; i++)
      for (let j = 0; j < n - 1; j++) {
        const a = start + i * n + j
        index.push(a, a + n, a + 1, a + n, a + n + 1, a + 1)
      }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  g.setAttribute('aLid', new BufferAttribute(new Float32Array(lid), 3))
  g.setIndex(index)
  return g
}

/** Camera-facing strands. All shaping happens on the GPU. */
export function lashMesh(density: number) {
  const random = mulberry(21)
  const segments = 14
  const lash: number[] = []
  const at: number[] = []
  const index: number[] = []
  const add = (x: number, side: number, length: number) => {
    const seed = random() * 100
    const start = at.length / 2
    for (let i = 0; i <= segments; i++)
      for (const across of [-1, 1]) {
        at.push(i / segments, across)
        lash.push(x, side, length, seed)
      }
    for (let i = 0; i < segments; i++) {
      const a = start + i * 2
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  const upper = Math.round(172 * density)
  for (let i = 0; i < upper; i++) {
    const t = (i + random() * 0.9) / upper
    const x = -1.42 + t * 3.1
    const taper = smoothstep(-1.55, -0.9, x) * (1 - smoothstep(1.35, 1.75, x) * 0.5)
    add(x, 1, (0.50 + random() * 0.24) * (0.45 + 0.55 * taper))
  }
  // The photograph draws many lashes on the open lid. Closed, these replace them.
  const spare = Math.round(210 * density)
  for (let i = 0; i < spare; i++) {
    const x = -1.44 + ((i + random()) / spare) * 3.2
    add(x, 2, (0.42 + random() * 0.30) * (0.5 + 0.5 * smoothstep(-1.55, -0.9, x)))
  }
  const lower = Math.round(104 * density)
  for (let i = 0; i < lower; i++) {
    const t = (i + random() * 0.9) / lower
    const x = -1.35 + t * 3.0
    add(x, -1, (0.34 + random() * 0.3) * (0.6 + 0.4 * smoothstep(-1.5, -0.8, x)))
  }
  const g = new BufferGeometry()
  // three needs a position attribute for the draw range.
  g.setAttribute('position', new BufferAttribute(new Float32Array((at.length / 2) * 3), 3))
  g.setAttribute('aLash', new BufferAttribute(new Float32Array(lash), 4))
  g.setAttribute('aAt', new BufferAttribute(new Float32Array(at), 2))
  g.setIndex(index)
  return g
}
export { limbusZ }

/** Rows of overlapping scutes. The vertex shader drapes their bases on the live lid. */
export function scuteMesh() {
  const random = mulberry(814)
  const points: number[] = [], pattern: number[] = [], indices: number[] = []
  const lengthSteps = 16, sides = 16
  for (const side of [1, -1]) {
    for (let row = 0; row < 5; row++) {
      for (let x = -2.3 + random() * 0.16; x < 2.1;) {
        const pitch = (0.17 + 0.13 * random()) * (side > 0 ? 1 : 0.83)
        const seed = random(), base = points.length / 3
        const horn = side > 0 && row === 0 && x > -0.82 && x < 1.08
        const height = (horn ? 0.19 : 0.096) * (0.72 + random() * 0.52)
        const spread = (horn ? 0.25 : 0.079) * (0.66 + random() * 0.66)
        const width = (0.088 + random() * 0.037) * (row === 0 ? 0.9 : 1)
        const offset = 0.101 + row * 0.149 + 0.03 * (random() - 0.5)
        for (let i = 0; i <= lengthSteps; i++) {
          const t = i / lengthSteps
          const taper = Math.pow(Math.sin(Math.PI*t), 0.55) * (1.4 - t)
          for (let j = 0; j < sides; j++) {
            const angle = j * 2 * Math.PI / sides
            const across = Math.sin(angle), top = Math.cos(angle)
            const keel = Math.exp(-Math.abs(across)*4) * Math.max(0, top)
            const along = x + pitch * 1.61 * t
            const distance = offset + spread * t*t + width * taper * across
            const lift = height * (0.12 + 0.74*t + taper*(0.25*top + 0.38*keel))
            points.push(along, distance * side, lift)
            pattern.push(t, across, seed, side)
            if (i === lengthSteps) continue
            const a = base + i*sides + j, b = base + i*sides + (j+1)%sides
            indices.push(a,b,a+sides,b,b+sides,a+sides)
          }
        }
        x += pitch
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
  geometry.setAttribute('aPlate', new BufferAttribute(new Float32Array(pattern), 4))
  geometry.setIndex(indices)
  return geometry
}
