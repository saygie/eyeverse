import assert from 'node:assert/strict'
import test from 'node:test'
import { Dream } from '../src/universe/dream.ts'

test('the passage accelerates before the knot forms and resets in darkness', () => {
  const d = new Dream()
  d.step(1, 0.52, true, 0)
  assert.equal(d.surge, 1)
  assert.equal(d.time, 0)
  const at = (time: number) => d.step(time - d.time, 0.74, true, 0)
  at(5)
  assert.equal(d.surge, 0)
  assert.equal(d.knot, 1)
  at(8.3)
  assert.equal(d.knot, 0)
  assert.equal(d.weave, 1)
  at(10.5)
  assert.equal(d.scatter, 1)
  at(13.2)
  assert.equal(d.collapse, 1)
  assert.equal(d.darkness, 1)
  at(14.1)
  assert.equal(d.weave, 0)
  assert.equal(d.darkness, 1)
  at(16)
  assert.equal(d.time, 0)
  assert.equal(d.darkness, 0)
  assert.equal(d.generation, 1)
})

test('disabling motion, leaving the eye or focusing a world clears the cycle', () => {
  for (const [progress, enabled, focus] of [[0.74,false,0],[0,true,0],[0.74,true,1]] as const) {
    const d = new Dream()
    d.step(13.3, 0.74, true, 0)
    d.step(0.016, progress, enabled, focus)
    assert.deepEqual(d, new Dream())
  }
})

test('each blackout changes the path, palette and ending exactly once', () => {
  const d = new Dream(973)
  for (let i = 0; i < 100; i++) {
    const previous = d.realm
    d.step(13.6, 0.74, true, 0)
    assert.equal(d.realm, previous)
    d.step(0.2, 0.74, true, 0)
    assert.equal(d.darkness, 1)
    assert.notEqual(previous.path, d.realm.path)
    assert.notEqual(previous.end, d.realm.end)
    assert.ok(Math.abs(previous.hue - d.realm.hue) >= 0.22)
    d.step(2.2, 0.74, true, 0)
    assert.equal(d.generation, i + 1)
  }
})

test('partial entry cannot swap a visible sky', () => {
  const d = new Dream(12)
  d.step(13.69, 0.74, true, 0)
  d.step(0.05, 0.65, true, 0)
  assert.equal(d.generation, 0)
  d.step(0.05, 0.74, true, 0)
  assert.equal(d.generation, 1)
  assert.equal(d.darkness, 1)
})
