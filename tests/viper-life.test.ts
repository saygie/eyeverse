import test from 'node:test'
import assert from 'node:assert/strict'
import { Blinker, Hunt, Membrane, maxYaw } from '../src/core/life.ts'

test('the membrane sweeps slowly and rests independently between passes', () => {
  const lid = new Membrane(() => 0)
  let covered = 0
  for (let frame = 0; frame < 1800; frame++) {
    const value = lid.step(0.01, true)
    if (value > 0) covered++
    if (frame < 690 || frame > 1230) assert.equal(value, 0)
  }
  assert.ok(covered >= 519 && covered <= 521)
})

test('a fixation resists pointer motion, releases, and never leaks into normal mode', () => {
  const hunt = new Hunt(() => 0)
  const base = { yaw: 0, pitch: 0 }
  for (let i = 0; i < 200; i++) hunt.step(0.01, base, true, 1)
  base.yaw = -maxYaw
  for (let i = 0; i < 90; i++) assert.equal(hunt.step(0.01, base, true, 1).yaw, maxYaw * 0.97)
  for (let i = 0; i < 70; i++) hunt.step(0.01, base, true, 1)
  assert.equal(hunt.weight, 0)
  assert.equal(hunt.step(0.01, base, false, 1), base)
})

test('the viper outer lid rests for 40–75 seconds without double blinks', () => {
  const lid = new Blinker(37, true)
  let last = 0
  for (let frame = 1; frame <= 30000; frame++) {
    const count = lid.count
    lid.step(0.01, true)
    if (count !== lid.count) {
      assert.ok(frame - last >= 4000 && frame - last <= 7532)
      last = frame
    }
  }
  assert.ok(lid.count >= 3)
})
