import { mulberry, smoothstep } from '../core/math.ts'

// Advance each discrete choice by a nonzero amount to avoid consecutive repeats.
function nextRealm(seed: number, previous = { path: -1, end: -1, hue: 0 }) {
  const random = mulberry(seed)
  const choose = (last: number, count: number) =>
    last < 0 ? Math.floor(random()*count) : (last + 1 + Math.floor(random()*(count-1))) % count
  return {
    path: choose(previous.path, 4),
    end: choose(previous.end, 3),
    hue: (previous.hue + 0.22 + random()*0.56) % 1,
    phase: random()*Math.PI*2,
    spin: (random() < 0.5 ? -1 : 1) * (0.44 + random()*0.39),
    turns: 2 + Math.floor(random()*5),
    stride: 1 + Math.floor(random()*4),
  }
}

/** Time only runs in the unconscious. Reset behind the blackout, never in view. */
export class Dream {
  generation = 0
  realm
  seed
  depth = 0

  constructor(seed = 0) {
    this.seed = seed
    this.realm = nextRealm(seed)
  }

  time = 0
  surge = 0
  weave = 0
  knot = 0
  scatter = 0
  collapse = 0
  darkness = 0

  step(dt: number, progress: number, enabled: boolean, focus: number) {
    const strength = enabled ? 1 - smoothstep(0, 0.42, focus) : 0
    this.surge = strength * smoothstep(0.30, 0.49, progress) * (1 - smoothstep(0.60, 0.71, progress))
    const deep = strength * smoothstep(0.60, 0.69, progress)
    this.depth = deep
    const before = this.time
    // Hold the last frame before a swap if the viewer backs into the tunnel.
    const next = before + dt * deep
    const swap = before < 13.7 && next >= 13.7
    this.time = deep === 0 ? 0 : swap && deep < 1 ? before : next % 16
    const t = this.time
    // Swap once while fully black, before the new sky fades in.
    if (swap && deep === 1) {
      this.generation++
      this.realm = nextRealm(this.seed + this.generation, this.realm)
    }
    this.weave = deep * smoothstep(0.35, 3.8, t) * (1 - smoothstep(13.3, 14.1, t))
    this.knot = this.weave * smoothstep(1.6, 4.8, t) * (1 - smoothstep(5.6, 8.2, t))
    this.scatter = this.weave * smoothstep(7.8, 10.5, t)
    this.collapse = this.weave * smoothstep(10.5, 13.2, t)
    this.darkness = deep * smoothstep(12.0, 13.2, t) * (1 - smoothstep(14.2, 16, t))
  }
}
export const dream = new Dream(Math.floor(Math.random() * 0x100000000))
