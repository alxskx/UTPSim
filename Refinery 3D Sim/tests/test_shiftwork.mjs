import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const win = { window: {} };
vm.createContext(win);
for (const file of ['model.js', 'core.js']) {
  vm.runInContext(await readFile(new URL('../web/dcs/assets/' + file, import.meta.url), 'utf8'), win);
}
const { CDU } = win.window;
const src = await readFile(new URL('../web/shiftwork.js', import.meta.url));
const { advanceShiftWork, runShiftAction, workAllowed } = await import(`data:text/javascript;base64,${src.toString('base64')}`);

function plant() {
  const S = CDU.initSteady('BACH HO');
  S.gp = {};
  return S;
}

function advance(S, seconds) {
  for (let i = 0; i < seconds; i++) {
    CDU.advance(S, 1);
    advanceShiftWork(S, CDU);
  }
}

test('the pump drill affects pressure, flow, alarms and trends, then recovers with a two-role handoff', () => {
  const S = plant();
  const run = (op, data) => runShiftAction(S, { op, ...data }, CDU);
  const normal = CDU.pumpReadings(S).discharge;
  const initialFlow = S.p.Fin;
  run('pumpStart');
  S.gp.pumpWork.variant = 'strainer';
  advance(S, 23);
  assert.equal(S.gp.pumpWork.stage, 'alarm');
  assert.ok(CDU.pumpReadings(S).discharge < normal - 1);
  assert.ok(S.p.Fin < initialFlow);
  assert.equal(S.alarms.find(({ id }) => id === 'PAL6001').active, true);
  assert.ok(S.hist.d.pumpD.some((p) => p < 17.3));

  run('pumpDispatch');
  run('pumpReport', { unit: 'B', finding: 'strainer' });
  run('pumpReport', { unit: 'A', finding: 'recycle' });
  assert.equal(S.gp.pumpWork.stage, 'dispatched');
  run('pumpReport', { unit: 'A', finding: 'strainer' });
  assert.equal(S.gp.pumpWork.report.discharge, CDU.pumpReadings(S).discharge);
  run('pumpRepair', { unit: 'A' });
  assert.equal(S.gp.pumpWork.stage, 'reported');
  run('pumpAuthorize');
  run('pumpRepair', { unit: 'A' });
  run('pumpVerify');
  assert.equal(S.gp.pumpWork.stage, 'recovering');
  advance(S, 20);
  assert.equal(S.gp.pumpWork.stage, 'ready');
  run('pumpVerify');
  assert.equal(S.gp.pumpWork.stage, 'complete');
  assert.equal(S.alarms.find(({ id }) => id === 'PAL6001')?.active ?? false, false);

  run('pumpStart', { solo: true });
  assert.equal(S.gp.pumpWork.variant, 'recycle');
  advance(S, 23);
  assert.equal(S.gp.pumpWork.stage, 'dispatched');
  assert.ok(S.gp.shiftEvents.some(({ msg }) => msg.includes('scripted')));
  run('pumpReport', { unit: 'A', finding: 'recycle' });
  assert.equal(S.gp.pumpWork.stage, 'authorized');
});

test('heater permit needs inspection before closure and preserves approval under a hold', () => {
  const S = plant();
  const run = (op) => runShiftAction(S, { op, by: 'Crew' }, CDU);
  const status = () => S.gp.heaterPermit?.status;
  run('permitRequest');
  run('permitIssue');
  run('permitClose');
  assert.equal(status(), 'active');
  run('permitStop');
  run('permitInspect');
  assert.equal(S.gp.heaterPermit.inspectedAt, undefined);
  assert.equal(status(), 'held');
  run('permitResume');
  assert.equal(status(), 'active');
  run('permitInspect');
  run('permitClose');
  assert.equal(status(), 'closed');
});

test('shift authority depends on location, role and harness', () => {
  const ctx = { role: 'field', inPlant: true, inControl: true, harness: true, atHeater: true, pump: 'A' };
  assert.equal(workAllowed('permitIssue', ctx), false);
  assert.equal(workAllowed('pumpReport', ctx), true);
  assert.equal(workAllowed('pumpReport', { ...ctx, pump: null }), false);
  assert.equal(workAllowed('pumpDispatch', { ...ctx, role: 'board' }), true);
  assert.equal(workAllowed('pumpDispatch', { ...ctx, role: 'board', inControl: false }), false);
  assert.equal(workAllowed('permitInspect', { ...ctx, harness: false }), false);
  assert.equal(workAllowed('permitIssue', { ...ctx, role: 'hse', inControl: false }), false);
  assert.equal(workAllowed('permitIssue', { ...ctx, role: 'hse' }), true);
});
