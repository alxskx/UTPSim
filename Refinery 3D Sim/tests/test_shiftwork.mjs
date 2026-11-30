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

test('transmitter drift alarms without lowering the local pressure or the pump head', () => {
  const S = plant();
  const run = (op, data) => runShiftAction(S, { op, ...data }, CDU);
  run('pumpStart', { solo: true, crossCheck: true });
  S.gp.pumpWork.variant = 'transmitter';
  advance(S, 28);
  assert.equal(S.gp.pumpWork.stage, 'dispatched');
  assert.equal(S.gp.pumpWork.headLoss, 0);
  assert.ok(CDU.pumpReadings(S).discharge > CDU.PUMP_LOW_BAR);
  assert.ok(CDU.pumpPanelPressure(S) < CDU.PUMP_LOW_BAR);
  assert.equal(S.alarms.find(({ id }) => id === 'PAL6001').active, true);
  run('pumpReport', { unit: 'A', finding: 'pressureLoss' });
  run('pumpReport', { unit: 'A', finding: 'transmitter' });
  assert.ok(S.gp.pumpWork.report.discharge - S.gp.pumpWork.report.panel > 2);
  run('pumpRepair', { unit: 'A' });
  advance(S, 30);
  run('pumpVerify');
  assert.equal(S.gp.pumpWork.score, 90);
  assert.equal(S.gp.pumpWork.stage, 'complete');

  run('pumpStart', { solo: true, crossCheck: true });
  assert.equal(S.gp.pumpWork.variant, 'pressureLoss');
  advance(S, 28);
  assert.ok(CDU.pumpReadings(S).discharge < CDU.PUMP_LOW_BAR);
  assert.ok(CDU.pumpPanelPressure(S) < CDU.PUMP_LOW_BAR);
});

test('handover captures the outgoing watch and carries forward active work and outages', () => {
  const S = plant();
  S.fv = { duty: 'B', pumpTrips: { A: 'motor trip' } };
  S.alarms.push({ id: 'TEST', active: true, prio: 2, tag: 'TEST', t: 0 });
  runShiftAction(S, { op: 'permitRequest', by: 'Field' }, CDU);
  runShiftAction(S, { op: 'permitIssue', by: 'HSE' }, CDU);
  runShiftAction(S, { op: 'watchStart', by: 'Board' }, CDU);
  assert.equal(S.gp.watch.number, 2);
  assert.equal(S.gp.watch.previous.duty, 'B');
  assert.ok(S.gp.watch.previous.trips.includes('P-6001A'));
  assert.ok(S.gp.watch.previous.alarms.some(a => a.id === 'TEST'));
  assert.equal(S.gp.heaterPermit.status, 'active');
  runShiftAction(S, { op: 'permitStop', by: 'HSE' }, CDU);
  assert.equal(S.gp.watch.previous.permit.status, 'active');
});

test('permit assignment, expiry and clearance are enforced', () => {
  const S = plant();
  const run = (op, crewId) => runShiftAction(S, { op, by: crewId, crewId }, CDU);
  run('permitRequest', 'FIELD-1');
  run('permitJoin', 'FIELD-2');
  run('permitIssue', 'HSE');
  run('permitInspect', 'UNASSIGNED');
  assert.equal(S.gp.heaterPermit.inspectedAt, undefined);
  run('permitInspect', 'FIELD-2');
  assert.equal(S.gp.heaterPermit.inspectedBy, 'FIELD-2');
  const occupants = ['FIELD-2'];
  CDU.heaterOccupants = () => occupants;
  S.t = S.gp.heaterPermit.expiresAt;
  advanceShiftWork(S, CDU);
  assert.equal(S.gp.heaterPermit.status, 'expired');
  assert.deepEqual(S.gp.heaterPermit.clearancePending, occupants);
  run('permitRequest', 'FIELD-1');
  assert.equal(S.gp.heaterPermit.status, 'expired');
  occupants.length = 0;
  advanceShiftWork(S, CDU);
  assert.equal(S.gp.heaterPermit.clearedAt, S.t);
  run('permitRequest', 'FIELD-1');
  assert.equal(S.gp.heaterPermit.status, 'requested');
  delete CDU.heaterOccupants;
});
