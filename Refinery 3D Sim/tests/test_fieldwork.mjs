import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const source = await readFile(new URL('../web/fieldwork.js', import.meta.url));
const { createFieldState, surfaceDistance, updateFieldState } = await import(`data:text/javascript;base64,${source.toString('base64')}`);

const surfaces = [{ x: 0, z: 0, radius: 0.18, temperaturePoint: 'COT', minY: 1.06, maxY: 1.56 }];

function frame(state, { x, y = 0, now, heaterHot = true, running = false, climbing = false, dt = 0.1 }) {
  return updateFieldState(state, { dt, now, pose: { x, y, z: 0, moving: true, climbing }, running, surfaces, process: { COT: heaterHot ? 350 : 25 } });
}

test('heat warning escalates before contact and burns only on contact', () => {
  const state = createFieldState();
  frame(state, { x: 1.6, now: 1 });
  assert.equal(state.heat, 1);
  frame(state, { x: 0.85, now: 2 });
  assert.equal(state.heat, 2);
  assert.equal(state.shakeUntil, 0);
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

test('the exposed run detects contact along the pipe and at the ends', () => {
  const pipe = { x: 0, endX: 5, z: 0, radius: 0.24, temperaturePoint: 'COT', minY: 1.21, maxY: 1.69 };
  const state = createFieldState();
  const update = (x, z, now, heaterHot = true) => updateFieldState(state, {
    dt: 0.1, now, pose: { x, y: 0, z }, running: false, surfaces: [pipe], process: { COT: heaterHot ? 350 : 25 },
  });
  update(2.5, 1.75, 1);
  assert.equal(state.heat, 1);
  update(3, 0.95, 2);
  assert.equal(state.heat, 2);
  assert.equal(state.health, 100);
  assert.equal(update(4, 0.59, 3).burned, true);
  assert.equal(update(0, -0.59, 5).burned, true);
  assert.equal(update(4, 0.59, 7, false).burned, false);
  assert.equal(state.heat, 0);
  assert.equal(state.health, 68);
  const overhead = { ...pipe, minY: 3, maxY: 3.48 };
  assert.ok(surfaceDistance({ x: 2.5, y: 0, z: 0 }, overhead) > 1.2);
});

test('each exposed stream uses its own temperature and ignores missing values', () => {
  const state = createFieldState();
  const pipe = { x: 0, z: 0, radius: 0.18, minY: 1, maxY: 1.5, temperaturePoint: 'Tdes' };
  const update = (process, now) => updateFieldState(state, {
    dt: 0.1, now, pose: { x: 0.53, y: 0, z: 0 }, running: false, surfaces: [pipe], process,
  });
  assert.equal(update({ COT: 360 }, 1).burned, false);
  assert.equal(update({ COT: 360, Tdes: 45 }, 2).burned, false);
  assert.equal(update({ COT: 45, Tdes: 140 }, 3).burned, true);
  assert.equal(state.health, 84);
});

test('insulation changes the surface hazard while a flange stays hot after shutdown', () => {
  const state = createFieldState();
  const jacket = { ...surfaces[0], finish: 'jacket' };
  const flange = { ...surfaces[0], x: 3, finish: 'flange' };
  const advance = (x, now, COT, dt = 0.1) => updateFieldState(state, {
    dt, now, pose: { x, y: 0, z: 0 }, running: false, surfaces: [jacket, flange], process: { COT, Tair: 25 },
  });
  assert.equal(advance(0.53, 1, 350).burned, false);
  assert.equal(advance(3.53, 2, 350).burned, true);
  assert.equal(state.heat, 3);
  assert.ok(state.shakeUntil > 2);
  assert.equal(advance(3.53, 4, 25).burned, true);
  assert.equal(advance(3.53, 180, 25, 176).burned, false);
  assert.equal(state.heat, 0);
});
