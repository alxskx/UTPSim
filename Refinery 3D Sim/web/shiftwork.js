// Shared shift records live in the CDU state so host changes and late joins retain progress.
const PUMP_FAULTS = {
  strainer: { label: 'Suction restriction', headLoss: 2.6 },
  recycle: { label: 'Recycle valve passing', headLoss: 3 },
};

export const PUMP_STEPS = {
  monitoring: 'Watch the P-6001 trend for low discharge pressure.',
  fault: 'Monitor the discharge pressure as the fault develops.',
  alarm: 'Board operator · Check the discharge trend and dispatch a field check.',
  dispatched: 'Field operator · Read the tagged local gauges and radio the finding.',
  reported: 'Board operator · Review the field report and authorize the simulator repair.',
  authorized: 'Field operator · Apply the authorized repair at the local station.',
  recovering: 'Board operator · Wait for discharge pressure to stabilize.',
  ready: 'Board operator · Confirm recovery from CR-101.',
  cancelled: 'Exercise stopped · Review the shift debrief.',
  complete: 'Exercise complete · Review the shift debrief.',
};

export function workAllowed(op, { role, solo, inPlant, inControl, pump, atHeater, harness }) {
  const field = inPlant && (solo || ['field', 'engineer', 'hse'].includes(role));
  const board = inControl && (solo || ['board', 'engineer'].includes(role));
  const hse = inPlant && (solo || role === 'hse');
  switch (op) {
    case 'pumpStart':
    case 'pumpDispatch':
    case 'pumpAuthorize':
    case 'pumpVerify':
    case 'pumpCancel': return board;
    case 'pumpReport':
    case 'pumpRepair': return field && Boolean(pump);
    case 'permitRequest': return field;
    case 'permitIssue':
    case 'permitResume': return hse && inControl;
    case 'permitStop': return hse;
    case 'permitInspect': return field && atHeater && harness;
    case 'permitClose': return (hse && inControl) || (field && atHeater && harness);
    default: return false;
  }
}

function recordWork(S, CDU, src, msg) {
  const entries = S.gp.shiftEvents ??= [];
  entries.push({ t: S.t, src, msg });
  if (entries.length > 50) entries.shift();
  CDU.log(S, src, msg);
}

const pumpRecovered = (S, CDU) => {
  const reading = CDU.pumpReadings(S);
  return reading.running && reading.discharge >= CDU.PUMP_LOW_BAR && S.circ === 'NORMAL';
};

export function runShiftAction(S, c, CDU) {
  const gp = S.gp;
  const by = String(c.by || 'Crew').slice(0, 40);
  const pump = gp.pumpWork;
  const finished = pump && ['complete', 'cancelled'].includes(pump.stage);
  const permit = gp.heaterPermit;
  const note = (source, message) => recordWork(S, CDU, source, by + ' · ' + message);
  switch (c.op) {
    case 'pumpStart': {
      if ((pump && !finished) || S.frozen || !pumpRecovered(S, CDU) || S.fv?.bad > 0) return;
      const variant = pump ? (pump.variant === 'strainer' ? 'recycle' : 'strainer') : Math.random() < 0.5 ? 'strainer' : 'recycle';
      gp.pumpWork = { stage: 'monitoring', variant, unit: S.fv?.duty || 'A', solo: c.solo === true, due: S.t + 15 };
      S.histNext = Math.min(S.histNext ?? S.t, S.t + 1);
      note('HANDOVER', 'P-6001 exercise started. Duty pump on line and standby available.');
      return;
    }
    case 'pumpDispatch':
      if (pump?.stage !== 'alarm') return;
      pump.stage = 'dispatched';
      note('RADIO', `Dispatch to P-6001${pump.unit}. Verify the local readings.`);
      return;
    case 'pumpReport': {
      if (pump?.stage !== 'dispatched' || c.unit !== pump.unit || !CDU.pumpReadings(S, c.unit).running) return;
      const { suction, discharge, clue } = CDU.pumpReadings(S, c.unit);
      if (c.finding !== pump.variant) {
        note('RADIO', `P-6001${pump.unit} finding did not match the local indicators.`);
        return;
      }
      pump.report = { suction, discharge, finding: PUMP_FAULTS[pump.variant].label, by, t: S.t };
      pump.stage = pump.solo ? 'authorized' : 'reported';
      note('RADIO', `P-6001${pump.unit} confirmed ${clue.toLowerCase()}. Suction ${suction.toFixed(1)} bar(g), discharge ${discharge.toFixed(1)} bar(g).`);
      if (pump.solo) recordWork(S, CDU, 'RADIO', 'CR-101 (scripted) · Report received. Simulator repair authorized.');
      return;
    }
    case 'pumpAuthorize':
      if (pump?.stage !== 'reported') return;
      pump.stage = 'authorized';
      note('RADIO', `Simulator repair authorized at P-6001${pump.unit}.`);
      return;
    case 'pumpRepair':
      if (pump?.stage !== 'authorized' || c.unit !== pump.unit) return;
      pump.stage = 'recovering';
      pump.headLoss = 0;
      note('FIELD', `Simulated fault cleared at P-6001${pump.unit}. Monitoring pressure recovery.`);
      return;
    case 'pumpVerify':
      if (pump?.stage !== 'ready' || !pumpRecovered(S, CDU)) return;
      pump.stage = 'complete';
      pump.completed = S.t;
      note('PANEL', `Recovery confirmed at ${CDU.pumpReadings(S).discharge.toFixed(1)} bar(g). P-6001 exercise closed.`);
      return;
    case 'pumpCancel':
      if (!pump || finished) return;
      pump.stage = 'cancelled';
      pump.headLoss = 0;
      note('PANEL', 'P-6001 exercise stopped and the injected fault cleared.');
      return;
    case 'permitRequest':
      if (permit && permit.status !== 'closed') return;
      gp.heaterPermit = { status: 'requested', requestedBy: by, requestedAt: S.t };
      note('PERMIT', 'Requested H-1101 first-platform access and inspection.');
      return;
    case 'permitIssue':
      if (permit?.status !== 'requested') return;
      permit.status = 'active';
      permit.issuedBy = by;
      permit.issuedAt = S.t;
      note('PERMIT', 'Issued H-1101 access permit. Harness and lifeline clip required.');
      return;
    case 'permitStop':
      if (permit?.status === 'held') return;
      gp.heaterPermit = { ...permit, status: 'held', previous: permit?.status, heldBy: by };
      note('HSE', 'H-1101 work suspended. Descend and report to CR-101.');
      return;
    case 'permitResume':
      if (permit?.status !== 'held') return;
      permit.status = permit.previous ?? 'closed';
      delete permit.heldBy;
      delete permit.previous;
      note('HSE', 'H-1101 stop-work hold lifted.');
      return;
    case 'permitInspect':
      if (permit?.status !== 'active' || permit.inspectedAt != null) return;
      permit.inspectedAt = S.t;
      permit.inspectedBy = by;
      note('FIELD', 'H-1101 first-platform inspection recorded.');
      return;
    case 'permitClose':
      if (permit?.status !== 'active' || permit.inspectedAt == null) return;
      permit.status = 'closed';
      permit.closedAt = S.t;
      note('PERMIT', 'H-1101 inspection signed off and permit closed.');
  }
}

export function advanceShiftWork(S, CDU) {
  const pump = S.gp?.pumpWork;
  if (!pump) return;
  if (pump.stage === 'monitoring' && S.t >= pump.due && S.eq.P6001 && (S.fv?.duty || 'A') === pump.unit) {
    pump.headLoss = PUMP_FAULTS[pump.variant].headLoss;
    pump.stage = 'fault';
    recordWork(S, CDU, 'DRILL', `P-6001${pump.unit} discharge pressure falling.`);
  }
  if (pump.stage === 'fault' && CDU.pumpReadings(S, pump.unit).discharge < CDU.PUMP_LOW_BAR) pump.stage = 'alarm';
  if (pump.stage === 'alarm' && pump.solo) {
    pump.stage = 'dispatched';
    recordWork(S, CDU, 'RADIO', `CR-101 (scripted) · Low discharge pressure. Check P-6001${pump.unit} and report local readings.`);
  }
  if (['recovering', 'ready'].includes(pump.stage)) {
    if (!pumpRecovered(S, CDU)) {
      delete pump.stableSince;
      pump.stage = 'recovering';
    } else {
      pump.stableSince ??= S.t;
      if (pump.stage === 'recovering' && S.t - pump.stableSince >= 12) {
        pump.stage = 'ready';
        recordWork(S, CDU, 'DRILL', 'P-6001 discharge pressure stable. Awaiting panel confirmation.');
      }
    }
  }
}

export function shiftSummary(S) {
  const alarms = (S?.alarms || []).filter((a) => a.active).sort((a, b) => a.prio - b.prio || b.t - a.t);
  const eqTag = (id) => /^P\d+$/.test(id) ? 'P-' + id.slice(1) : id;
  const stopped = Object.entries(S?.eq || {}).filter(([id, on]) => !on && /^(P\d+|B1101|E111[12]|XFMR)$/.test(id))
    .map(([id]) => eqTag(id));
  const trips = Object.keys(S?.trip || {}).filter((id) => !S.eq[id]).map(eqTag);
  if (S?.fv?.tripped && !trips.includes('P-6001' + S.fv.tripped)) trips.push('P-6001' + S.fv.tripped);
  return { alarms, stopped, trips, permit: S?.gp?.heaterPermit, pump: S?.gp?.pumpWork, t: S?.t ?? 0 };
}
