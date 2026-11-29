import assert from 'node:assert/strict';
import {
  NOMINAL_PVS,
  createSimulation,
  stepSimulation,
  applyControl,
  triggerFault,
  startStandbyPump,
  resetStandbyFan,
  triggerESD,
  jumpWorldTime,
  exportSnapshot,
  applySnapshot,
} from '../web/sim.js';

function runSteps(state, seconds, dt = 0.1) {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) {
    stepSimulation(state, dt);
    if (state.outcome !== 'running') break;
  }
}

// 1. Steady-state equilibrium
{
  const s = createSimulation('free_ops');
  runSteps(s, 120, 0.1);
  assert.equal(s.outcome, 'running', 'Steady state should stay running');
  assert.equal(s.alarms.length, 0, 'Steady state should trigger zero alarms');
  assert.ok(Math.abs(s.pvs.cot - NOMINAL_PVS.cot) < 0.5, `COT drifted: ${s.pvs.cot}`);
  assert.ok(Math.abs(s.pvs.colPressure - NOMINAL_PVS.colPressure) < 0.02, `Pressure drifted: ${s.pvs.colPressure}`);
  assert.ok(Math.abs(s.pvs.topTemp - NOMINAL_PVS.topTemp) < 0.5, `Top temp drifted: ${s.pvs.topTemp}`);
  assert.ok(Math.abs(s.pvs.bottomsLevel - NOMINAL_PVS.bottomsLevel) < 0.5, `Bottoms level drifted: ${s.pvs.bottomsLevel}`);
  console.log('PASS 1: Steady-state equilibrium over 120 s');
}

// 2. Scenario 1: Condenser trip (unattended vs mitigated)
{
  const unattended = createSimulation('condenser_trip');
  runSteps(unattended, 45, 0.1);
  const sawPresHi = unattended.eventLog.some((e) => e.message.includes('PI-101'));
  const sawPsv = unattended.eventLog.some((e) => e.message.includes('PSV-101'));
  assert.ok(sawPresHi, 'Unattended condenser trip must trigger PI-101 high pressure alarm');
  assert.ok(sawPsv, 'Unattended condenser trip must lift PSV-101');

  const mitigated = createSimulation('condenser_trip');
  runSteps(mitigated, 6, 0.1); // fault occurs at t = 5 s
  applyControl(mitigated, 'fuelValve', 40);
  applyControl(mitigated, 'feedValve', 52);
  applyControl(mitigated, 'flareValve', 15);
  resetStandbyFan(mitigated);
  runSteps(mitigated, 20, 0.1);
  // Restore normal controls after backup fan spins up
  applyControl(mitigated, 'flareValve', 0);
  applyControl(mitigated, 'fuelValve', 62);
  applyControl(mitigated, 'feedValve', 67);
  runSteps(mitigated, 125, 0.1);
  assert.equal(mitigated.outcome, 'completed', `Mitigated condenser scenario should complete, got ${mitigated.outcome}: ${mitigated.outcomeReason}`);
  assert.ok(mitigated.pvs.colPressure < 1.75, `Pressure should recover below 1.75 barg, got ${mitigated.pvs.colPressure}`);
  console.log('PASS 2: Condenser fan trip alarm/PSV & operator recovery');
}

// 3. Scenario 2: Crude charge pump trip (unattended vs mitigated)
{
  const unattended = createSimulation('pump_trip');
  runSteps(unattended, 40, 0.1);
  assert.equal(unattended.outcome, 'trip_failure', 'Unattended pump trip should cause furnace COT/tube rupture trip');
  assert.ok(unattended.outcomeReason.includes('Tube Rupture'), `Expected Tube Rupture reason, got: ${unattended.outcomeReason}`);

  const mitigated = createSimulation('pump_trip');
  runSteps(mitigated, 6.5, 0.1); // fault at t = 5 s
  applyControl(mitigated, 'fuelValve', 25);
  startStandbyPump(mitigated);
  runSteps(mitigated, 10, 0.1);
  applyControl(mitigated, 'fuelValve', 62);
  runSteps(mitigated, 135, 0.1);
  assert.equal(mitigated.outcome, 'completed', `Mitigated pump trip should complete, got ${mitigated.outcome}: ${mitigated.outcomeReason}`);
  console.log('PASS 3: Crude charge pump trip overheat & standby recovery');
}

// 4. Scenario 3: Heavy crude switch & flooding
{
  const unattended = createSimulation('heavy_crude');
  runSteps(unattended, 45, 0.1);
  assert.ok(
    unattended.pvs.colDeltaP >= 0.65 || unattended.outcome === 'trip_failure',
    `Heavy crude should push colDeltaP high or trip, got deltaP=${unattended.pvs.colDeltaP}`
  );

  const mitigated = createSimulation('heavy_crude');
  runSteps(mitigated, 6, 0.1);
  applyControl(mitigated, 'feedValve', 44);
  applyControl(mitigated, 'refluxValve', 38);
  applyControl(mitigated, 'bottomsValve', 68);
  applyControl(mitigated, 'fuelValve', 48);
  runSteps(mitigated, 145, 0.1);
  assert.equal(mitigated.outcome, 'completed', `Mitigated heavy crude scenario should complete, got ${mitigated.outcome}: ${mitigated.outcomeReason}`);
  assert.ok(mitigated.pvs.colDeltaP < 0.65, `DeltaP should be controlled below 0.65 bar, got ${mitigated.pvs.colDeltaP}`);
  console.log('PASS 4: Heavy crude flooding warning & hydraulic stabilization');
}

// 5. ESD safety depressurization
{
  const s = createSimulation('free_ops');
  triggerFault(s, 'trip_condenser');
  runSteps(s, 8, 0.1);
  triggerESD(s);
  runSteps(s, 60, 0.1);
  assert.equal(s.outcome, 'safe_esd', `ESD should safely depressurize to safe_esd, got ${s.outcome}: ${s.outcomeReason}`);
  assert.equal(s.controls.feedValve, 0);
  assert.equal(s.controls.fuelValve, 0);
  console.log('PASS 5: Emergency Shutdown (ESD) depressurization');
}

// 6. Finite-value invariant across extreme valve sweeps
{
  for (const val of [0, 100]) {
    const s = createSimulation('free_ops');
    for (const k of Object.keys(s.controls)) {
      applyControl(s, k, val);
    }
    runSteps(s, 30, 0.25);
    for (const [k, v] of Object.entries(s.pvs)) {
      assert.ok(Number.isFinite(v), `Non-finite PV ${k}=${v} at valve=${val}`);
    }
    for (const [k, v] of Object.entries(s.metrics)) {
      assert.ok(Number.isFinite(v), `Non-finite metric ${k}=${v} at valve=${val}`);
    }
  }
  console.log('PASS 6: Finite-value invariant under 0% and 100% extreme sweeps');
}

// 7. 24-hour cycle in 20 minutes (1200 s = 24.0 hours)
{
  const s = createSimulation('free_ops');
  const startHours = s.worldTimeHours;
  runSteps(s, 300, 0.25); // 5 real min = 6 sim hours
  assert.ok(Math.abs(s.worldTimeHours - (startHours + 6.0)) < 0.05, `Expected +6h, got ${s.worldTimeHours}`);
  jumpWorldTime(s, 14);
  assert.equal(s.dayCount, 2, 'Jumping past midnight should increment dayCount');
  console.log('PASS 7: 24h-in-20-min world clock progression & day rollover');
}

// 8. Unexpected upset director & maintenance recovery
{
  const s = createSimulation('live_plant');
  let seed = 0.37;
  const detRng = () => { seed = (seed * 73 + 0.19) % 1; return seed; };
  runSteps(s, 75, 0.2); // Should trigger first unexpected upset between 28..60s
  const hadUnexpected = s.eventLog.some((e) => e.message.includes('UNEXPECTED UPSET'));
  assert.ok(hadUnexpected, 'live_plant must fire an unexpected upset automatically');
  console.log('PASS 8: Unexpected upset director fires real-life faults automatically');
}

// 9. Fuel regulator surge, exchanger fouling, and snapshot round-trip
{
  const s = createSimulation('free_ops');
  triggerFault(s, 'fuel_regulator_surge');
  assert.ok(s.controls.fuelValve > 75, `Fuel surge should push FV-102 open, got ${s.controls.fuelValve}`);
  triggerFault(s, 'exchanger_fouling');
  runSteps(s, 20, 0.1);
  assert.ok(s.pvs.preheatTemp < 195, `Fouling should drop preheat temp, got ${s.pvs.preheatTemp}`);
  const snap = exportSnapshot(s);
  const clone = createSimulation('free_ops');
  applySnapshot(clone, snap);
  assert.equal(clone.controls.fuelValve, s.controls.fuelValve);
  assert.ok(Math.abs(clone.pvs.preheatTemp - s.pvs.preheatTemp) < 1e-6);
  console.log('PASS 9: Fuel surge, exchanger fouling, and Co-op snapshot sync');
}
