import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import {
  BackSide, BufferAttribute, BufferGeometry, CustomBlending, DataTexture, DoubleSide, DynamicDrawUsage,
  Euler, Group, HalfFloatType, LinearFilter, Matrix3, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera,
  PlaneGeometry, RepeatWrapping, RingGeometry, Scene, SphereGeometry, Vector2, Vector3,
  WebGLRenderTarget, type PerspectiveCamera, type WebGLRenderer,
} from 'three'
import { blackHole } from '../core/journey.ts'
import { dream } from './dream.ts'
import { Filaments } from './Filaments.tsx'
import { pose } from '../core/Director.tsx'
import { Spring, smoothstep } from '../core/math.ts'
import { settings, type Tier } from '../core/quality.ts'
import { session } from '../core/session.ts'
import { get, set, useStore } from '../core/store.ts'
import { HISTORY, TRACE, trace } from '../core/trace.ts'
import { shared } from '../core/uniforms.ts'
import { glow, useGeometry, useMaterial } from '../fx/useMaterial.ts'
import { planets, type Planet } from './catalog.ts'
import {
  airFragment, armillaryFragment, backdropFragment, holeFragment, holeVertex, nebulaFragment, planetFragment, planetVertex,
  ringFragment, screenVertex, softenFragment, starFragment, starVertex, traceFragment, traceVertex,
} from './cosmos.glsl.ts'
import { beltFragment, beltVertex } from './crystal.glsl.ts'
import { beltGeometry, starGeometry } from './geometry.ts'

const holeAt = { value: new Vector3(blackHole.x, blackHole.y, blackHole.z) }
/** Premultiplied alpha: light and coverage are written separately. */
const layered = {
  transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
} as const
const plainVertex = /* glsl */ `
varying vec3 vObject, vWorld, vNormalW, vLocal;
void main() {
  vObject = vLocal = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz; vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`

/** Marches the gas into a small target that the backdrop and the lens read. */
function Nebula({ tier, map }: { tier: Tier; map: { value: WebGLRenderTarget['texture'] | null } }) {
  const quality = settings[tier]
  const gl = useThree((s) => s.gl) as WebGLRenderer
  const { size, viewport } = useThree()
  const view = useMemo(
    () => ({
      uCam: { value: new Vector3() }, uRight: { value: new Vector3() }, uUp: { value: new Vector3() },
      uForward: { value: new Vector3() }, uView: { value: new Vector2() }, uHole: holeAt,
    }),
    [],
  )
  const gas = useMaterial(
    () => ({
      vertexShader: screenVertex, fragmentShader: nebulaFragment, uniforms: view, depthTest: false, depthWrite: false,
      defines: { STEPS: quality.nebulaSteps },
    }),
    [quality.nebulaSteps],
  )
  const back = useMaterial(() => ({
    vertexShader: screenVertex, fragmentShader: backdropFragment, uniforms: { uMap: map }, depthTest: false, depthWrite: false,
  }))
  const plane = useGeometry(() => new PlaneGeometry(2, 2))
  const raw = useMemo(() => ({ value: null as WebGLRenderTarget['texture'] | null }), [])
  const soft = useMaterial(() => ({
    vertexShader: screenVertex, fragmentShader: softenFragment, uniforms: { uMap: raw }, depthTest: false, depthWrite: false,
  }))
  const [marched, target] = useMemo(
    () =>
      [0, 1].map(
        () => new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }),
      ),
    [],
  )
  useEffect(
    () => () => {
      marched.dispose()
      target.dispose()
    },
    [marched, target],
  )
  const stage = useMemo(() => {
    const mesh = new Mesh(plane, gas)
    mesh.frustumCulled = false
    return { mesh, scene: new Scene().add(mesh), camera: new OrthographicCamera() }
  }, [plane, gas])
  const screen = useRef<Mesh>(null)

  useFrame(({ camera }) => {
    const on = pose.cosmos > 0.002
    if (screen.current) screen.current.visible = on
    if (!on) return
    const lens = camera as PerspectiveCamera
    const k = quality.nebulaScale * Math.min(1.5, viewport.dpr)
    for (const t of [marched, target]) t.setSize(Math.round(size.width * k), Math.round(size.height * k))
    raw.value = marched.texture
    map.value = target.texture
    view.uCam.value.copy(lens.position)
    lens.matrixWorld.extractBasis(view.uRight.value, view.uUp.value, view.uForward.value)
    view.uForward.value.negate()
    view.uView.value.set(Math.tan((lens.fov * Math.PI) / 360), size.width / size.height)
    const previous = gl.getRenderTarget()
    stage.mesh.material = gas
    gl.setRenderTarget(marched)
    gl.render(stage.scene, stage.camera)
    stage.mesh.material = soft
    gl.setRenderTarget(target)
    gl.render(stage.scene, stage.camera)
    gl.setRenderTarget(previous)
  }, -50)
  return <mesh ref={screen} geometry={plane} material={back} renderOrder={-1000} frustumCulled={false} />
}

function Hole({ tier, map }: { tier: Tier; map: { value: WebGLRenderTarget['texture'] | null } }) {
  const quality = settings[tier]
  const lean = useMemo(() => ({ x: new Spring(), y: new Spring() }), [])
  const local = useMemo(
    () => ({
      uMap: map, uHole: holeAt, uScale: { value: blackHole.radius }, uReach: { value: blackHole.radius * 10 },
      uDisc: { value: new Matrix3() }, uSpace: { value: new Matrix4() },
    }),
    [map],
  )
  const material = useMaterial(
    () => ({
      vertexShader: holeVertex, fragmentShader: holeFragment, uniforms: local, defines: { STEPS: quality.lensSteps },
      ...layered,
    }),
    [quality.lensSteps],
  )
  const plane = useGeometry(() => new PlaneGeometry(2, 2))
  const scratch = useMemo(() => ({ m: new Matrix4(), e: new Euler() }), [])
  useFrame(({ camera }, dt) => {
    // Edge-on from afar. By the end of the path the disc has turned to face the
    // visitor, and like the eye it began with, it follows the pointer.
    const face = smoothstep(0.80, 0.985, session.progress)
    const { pointer } = session
    const px = lean.x.step(pointer.inside ? pointer.x : 0, 2.5, Math.min(dt, 0.05))
    const py = lean.y.step(pointer.inside ? pointer.y : 0, 2.5, Math.min(dt, 0.05))
    scratch.e.set(0.17 + face * 1.12 - py * 0.22 * face, 0, 0.30 * (1 - face) - px * 0.26 * face, 'XYZ')
    scratch.m.makeRotationFromEuler(scratch.e)
    local.uDisc.value.setFromMatrix4(scratch.m).transpose()
    local.uSpace.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  })
  return <mesh geometry={plane} material={material} renderOrder={1} frustumCulled={false} />
}

function Structures({ tier }: { tier: Tier }) {
  const quality = settings[tier]
  const tilt = useMemo(() => new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromEuler(new Euler(0.42, 0, -0.24))), [])
  const belt = useMaterial(() => ({
    vertexShader: beltVertex, fragmentShader: beltFragment, side: DoubleSide,
    uniforms: { uCentre: holeAt, uTilt: { value: tilt } },
  }))
  const beltShape = useGeometry(() => beltGeometry(quality.shards), [quality.shards])
  const brass = useMaterial(() => ({ vertexShader: plainVertex, fragmentShader: armillaryFragment, uniforms: { uHole: holeAt }, side: DoubleSide, ...layered }))
  const hoop = useGeometry(() => new RingGeometry(0.956, 1, 256, 1))
  const rings = useRef<(Mesh | null)[]>([])
  useFrame((_, dt) => {
    const speed = Math.min(dt, 0.05) * (1 + session.reactor.level * 2)
    rings.current.forEach((ring, i) => {
      if (!ring) return
      ring.rotateOnAxis(axes[i], speed * (0.022 - i * 0.005 + dream.weave * (i === 1 ? -0.66 : 0.53)))
      ring.scale.setScalar(hoops[i].radius * (1 - dream.knot * 0.53 - dream.collapse * 0.98))
    })
  })
  return (
    <>
      <mesh geometry={beltShape} material={belt} frustumCulled={false} />
      {hoops.map((h, i) => (
        <mesh key={i} ref={(m) => { rings.current[i] = m }} geometry={hoop} material={brass}
          position={holeAt.value} rotation={h.rotation} scale={h.radius} renderOrder={2} frustumCulled={false} />
      ))}
    </>
  )
}
const hoops: { radius: number; rotation: [number, number, number] }[] = [
  { radius: 151, rotation: [1.25, 0.3, 0] },
  { radius: 163, rotation: [0.5, 0.9, 0.4] },
  { radius: 176, rotation: [1.9, -0.5, 0.2] },
]
const axes = [new Vector3(0.2, 1, 0).normalize(), new Vector3(1, 0.3, 0).normalize(), new Vector3(0.4, -1, 0.1).normalize()]

/** Echo's ring. Its points are written as the visitor speaks. */
function VoiceRing({ radius }: { radius: number }) {
  const geometry = useGeometry(() => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(TRACE * 2 * 3), 3))
    const a = new BufferAttribute(trace.points, 4)
    a.setUsage(DynamicDrawUsage)
    g.setAttribute('aTrace', a)
    g.setAttribute('aSpread', new BufferAttribute(Float32Array.from({ length: TRACE * 2 }, (_, i) => i % 2), 1))
    return g
  })
  const material = useMaterial(() => ({
    vertexShader: traceVertex, fragmentShader: traceFragment, uniforms: { uRadius: { value: radius } }, ...glow,
  }))
  const seen = useRef(-1)
  useFrame(() => {
    if (seen.current === trace.written) return
    seen.current = trace.written
    geometry.attributes.aTrace.needsUpdate = true
  })
  return <points geometry={geometry} material={material} scale={1 / radius} renderOrder={5} rotation={[0.42, 0, 0.3]} frustumCulled={false} />
}

const history = {
  map: { value: null as DataTexture | null },
  head: { value: 0 },
}
const turning = new Matrix4()
const ringAxis = ({ ring }: Planet) => new Vector3(0, 0, 1).applyEuler(new Euler(...(ring?.tilt ?? [0, 0, 0])))

function World({ planet, detail }: { planet: Planet; detail: number }) {
  const orbit = useRef<Group>(null)
  const body = useRef<Group>(null)
  const centre = shared.uAnchors.value[planet.kind]
  const source = useMemo(() => new Vector3(...planet.position), [planet])
  const radius = useMemo(() => ({ value: planet.radius }), [planet])
  const hover = useMemo(() => ({ value: 0 }), [])
  const air = useMemo(() => ({ value: new Vector3(...planet.air) }), [planet])
  const turned = useMemo(() => ({ value: new Matrix3() }), [])
  const surface = useMaterial(() => ({
    vertexShader: planetVertex, fragmentShader: planetFragment, defines: { KIND: planet.kind },
    uniforms: {
      uHole: holeAt, uAir: air, uHover: hover, uHistory: history.map, uHead: history.head, uBody: turned,
      uCentreP: { value: centre }, uSize: radius, uRingAxis: { value: ringAxis(planet) },
    },
  }))
  const halo = useMaterial(() => ({
    vertexShader: plainVertex, fragmentShader: airFragment, side: BackSide, uniforms: { uHole: holeAt, uAir: air, uHover: hover }, ...glow,
  }))
  const ball = useGeometry(() => new SphereGeometry(1, detail, Math.round(detail * (planet.kind === 4 ? 1.6 : 0.66))), [detail])
  const shell = useGeometry(() => new SphereGeometry(1.17, 48, 32))
  const target = useGeometry(() => new SphereGeometry(1.35, 12, 8))
  const down = useRef({ x: 0, y: 0 })
  const active = () => pose.cosmos > 0.9 && session.progress > 0.68 && dream.darkness < 0.8

  useFrame(({ camera }, dt) => {
    const { time, weave, knot, scatter, collapse } = dream
    centre.copy(source)
    radius.value = planet.radius
    if (dream.depth > 0) {
      const { phase, path, spin, turns, stride, end } = dream.realm
      const slot = (planet.kind * stride) % 5
      // Use the same clock on either side of the 16-second boundary.
      const clock = time > 13.7 ? time - 16 : time
      const a = slot * Math.PI * 0.4 + phase + clock * spin + scatter * (time - 7.8) * spin * 2
      const aspect = Math.min(1, (camera as PerspectiveCamera).aspect)
      // A broken spiral, serpentine wave, tilted orbit or two counter-rotating flocks.
      const spread = 22 + slot * 10
      const orbitX = path === 0 ? spread * Math.cos(a)
        : path === 1 ? 29 * (slot - 2) + 6 * Math.cos(a)
        : path === 2 ? 51 * Math.cos(a)
        : (slot % 2 ? -35 : 35) + 17 * Math.cos(a)
      const orbitY = path === 0 ? spread * 0.66 * Math.sin(a)
        : path === 1 ? 27 * Math.sin(a * 2)
        : path === 2 ? 29 * Math.sin(a) + 21 * Math.cos(a)
        : 31 * Math.sin(a) * (slot % 2 ? -1 : 1)
      let x = orbitX, y = orbitY
      if (path === 0) {
        x = 16 * Math.cos(a) + 30 * Math.sin(2*a)
        y -= 19 * Math.cos(2*a)
      } else if (path === 1) {
        x = 49 * Math.sin(a)
        y = 25 * Math.sin(2*a + phase*0.3)
      } else if (path === 2) {
        const petal = 28 + 19 * Math.cos(turns*a + clock)
        x = petal * Math.cos(a)
        y = petal * Math.sin(a)
      } else {
        x = 22 * Math.sin(3*a) + 14 * Math.cos(a)
        y = 39 * Math.cos(a)
      }
      x = orbitX + knot * (x - orbitX)
      y = orbitY + knot * (y - orbitY)
      const size = aspect * (1 - 0.93 * collapse)
      const layout = dream.generation ? dream.depth : weave
      const burst = end === 1 ? scatter * (slot - 2) * 36 : 0
      const fold = end === 2 ? 1 - scatter : 1
      centre.set((x + burst) * size, y * size * fold, -116 + 22 * Math.sin(turns*a + phase) * (1-collapse))
        .applyMatrix4(camera.matrixWorld).lerp(source, 1 - layout)
      const scale = (6.5 + 2.5 * Math.sin(phase + slot)) * size
      radius.value = (planet.radius + (scale - planet.radius) * layout) * (1 - 0.97 * scatter)
    }
    if (orbit.current) {
      orbit.current.position.copy(centre)
      orbit.current.scale.setScalar(radius.value)
    }
    if (body.current) {
      body.current.rotation.y += Math.min(dt, 0.05) * planet.spin * (1 - 2 * shared.uSnake.value)
      turned.value.setFromMatrix4(turning.makeRotationFromEuler(body.current.rotation))
    }
    const on = get().hover === planet.id && get().planet !== planet.id
    hover.value += ((on ? 1 : 0) - hover.value) * Math.min(1, dt * 7)
  })
  const enter = (e: ThreeEvent<PointerEvent>) => {
    if (!active()) return
    e.stopPropagation()
    set({ hover: planet.id })
  }
  const leave = () => {
    if (get().hover === planet.id) set({ hover: null })
  }
  return (
    <group ref={orbit} position={planet.position} scale={planet.radius}>
      {planet.id === 'echo' && <VoiceRing radius={planet.radius} />}
      <group ref={body} rotation={[0.2, 0, 0.12]}>
        <mesh geometry={ball} material={surface} />
      </group>
      <mesh geometry={shell} material={halo} renderOrder={4} />
      {planet.ring && <PlanetRing {...planet.ring} />}
      <mesh
        geometry={target}
        visible={false}
        onPointerOver={enter}
        onPointerOut={leave}
        onPointerDown={(e) => { down.current = { x: e.clientX, y: e.clientY } }}
        onClick={(e) => {
          if (!active() || Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y) > 7) return
          e.stopPropagation()
          set({ planet: planet.id })
        }}
      />
    </group>
  )
}
function PlanetRing({ inner, outer, tilt }: NonNullable<Planet['ring']>) {
  const shape = useGeometry(() => new RingGeometry(inner, outer, 160, 1))
  const material = useMaterial(() => ({
    vertexShader: plainVertex, fragmentShader: ringFragment, side: DoubleSide, ...layered,
    uniforms: { uHole: holeAt, uInner: { value: inner }, uOuter: { value: outer } },
  }))
  return <mesh geometry={shape} material={material} rotation={tilt} renderOrder={5} />
}

export function Universe({ tier }: { tier: Tier }) {
  const quality = settings[tier]
  const group = useRef<Group>(null)
  const map = useMemo(() => ({ value: null as WebGLRenderTarget['texture'] | null }), [])
  const star = useMaterial(() => ({ vertexShader: starVertex, fragmentShader: starFragment, uniforms: { uHole: holeAt }, ...glow }))
  const starShape = useGeometry(() => starGeometry(quality.stars), [quality.stars])
  const { gl } = useThree()
  const pointing = useStore((s) => s.hover !== null)
  useEffect(() => {
    gl.domElement.style.cursor = pointing ? 'pointer' : ''
  }, [gl, pointing])
  useMemo(() => {
    const t = new DataTexture(trace.history, HISTORY, 1)
    t.wrapS = RepeatWrapping
    t.magFilter = t.minFilter = LinearFilter
    t.needsUpdate = true
    history.map.value = t
  }, [])
  useEffect(() => () => history.map.value?.dispose(), [])

  useFrame((_, delta) => {
    const { reactor } = session
    // Written from the first word on, long before the visitor sees the ring.
    const page = trace.historyHead
    trace.step(Math.min(delta, 0.05), shared.uTime.value, reactor.level, reactor.bright)
    if (page !== trace.historyHead) history.map.value!.needsUpdate = true
    history.head.value = (trace.historyHead + 0.5) / HISTORY
    if (group.current) group.current.visible = pose.cosmos > 0.002
  }, -60)
  return (
    <group ref={group}>
      <Nebula tier={tier} map={map} />
      <points geometry={starShape} material={star} renderOrder={3} frustumCulled={false} />
      <Hole tier={tier} map={map} />
      <Structures tier={tier} />
      {planets.map((p) => (
        <World key={p.id} planet={p} detail={tier === 'low' ? 48 : 96} />
      ))}
      <Filaments count={quality.motes * 2} />
    </group>
  )
}
