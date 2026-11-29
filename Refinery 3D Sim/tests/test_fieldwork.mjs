import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const source = await readFile(new URL('../web/fieldwork.js', import.meta.url));
const { createFieldState, updateFieldState } = await import(`data:text/javascript;base64,${source.toString('base64')}`);

const surfaces = [{ x: 0, z: 0, radius: 0.18, minY: 1.06, maxY: 1.56 }];

function frame(state, { x, y = 0, now, heaterHot = true, running = false, climbing = false, dt = 0.1 }) {
  return updateFieldState(state, { dt, now, pose: { x, y, z: 0, moving: true, climbing }, running, surfaces, heaterHot });
}

test('heat warning escalates before contact and burns only on contact', () => {
  const state = createFieldState();
  frame(state, { x: 1.6, now: 1 });
  assert.equal(state.heat, 1);
  frame(state, { x: 0.85, now: 2 });
  assert.equal(state.heat, 2);
  assert.ok(state.shakeUntil > 2);
  assert.equal(state.health, 100);
  assert.equal(frame(state, { x: 0.53, now: 3 }).burned, true);
  assert.equal(state.health, 84);
  assert.equal(frame(state, { x: 0.53, now: 3.5 }).burned, false);
  assert.equal(frame(state, { x: 0.53, now: 4.3 }).burned, true);
  assert.equal(state.health, 68);
  frame(state, { x: 0.53, y: 4.3, now: 6 });
  assert.equal(state.heat, 0);
  frame(state, { x: 0.53, now: 7, heaterHot: false });
  assert.equal(state.heat, 0);
  assert.equal(state.health, 68);
});

test('sprinting exhausts the operator and coffee accelerates recovery', () => {
  const state = createFieldState();
  frame(state, { x: 4, now: 1, running: true, dt: 6 });
  assert.equal(state.stamina, 0);
  assert.equal(state.exhausted, true);
  frame(state, { x: 4, now: 2, dt: 1 });
  assert.equal(state.stamina, 13);
  assert.equal(state.exhausted, true);
  state.coffeeUntil = 5;
  frame(state, { x: 4, now: 3, dt: 1 });
  assert.equal(state.stamina, 35);
  assert.equal(state.exhausted, false);
  frame(state, { x: 4, now: 4, dt: 1, climbing: true });
  assert.equal(state.stamina, 26);
});
