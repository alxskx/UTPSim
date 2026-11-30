// Shared shift records live in the CDU state so host changes and late joins retain progress.
const PUMP_FAULTS = {
  strainer: { label: 'Suction restriction', headLoss: 2.6 },
  recycle: { label: 'Recycle valve passing', headLoss: 3 },
  transmitter: { label: 'Discharge transmitter reading low', headLoss: 0, bias: -3 },
  pressureLoss: { label: 'Genuine discharge pressure loss', headLoss: 3 },
};
const PERMIT_SECONDS = 30 * 60;
const TRANSFER_SECONDS = 6;

export const canUseHeaterPermit = (permit, crewId, t) => permit?.status === 'active' &&
  (permit.expiresAt == null || permit.expiresAt > t) && (!permit.crew || permit.crew.includes(crewId));

function suspendPermit(permit, status, by, occupants) {
  return { ...permit, status, previous: permit?.status, heldBy: by, clearancePending: [...occupants] };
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
    case 'watchStart':
    case 'pumpChangeover':
    case 'pumpStart':
    case 'pumpDispatch':
    case 'pumpAuthorize':
    case 'pumpVerify':
    case 'pumpCancel': return board;
    case 'pumpMotor':
    case 'pumpReset':
    case 'pumpCheckStandby':
    case 'pumpReport':
    case 'pumpRepair': return field && Boolean(pump);
    case 'permitJoin':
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
  return reading.running && reading.discharge >= CDU.PUMP_LOW_BAR && CDU.pumpPanelPressure(S) >= CDU.PUMP_LOW_BAR && S.circ === 'NORMAL';
};

export function runShiftAction(S, c, CDU) {
  const gp = S.gp;
  const crewId = String(c.crewId || c.by || 'Crew').slice(0, 40);
  const occupants = CDU.heaterOccupants?.() || [];
  const cr = unit => CDU.chargePumpAvailable?.(S, unit) || '';
  const localUnit = ['A', 'B'].includes(c.unit);
  const duty = S.fv?.duty || 'A';
  const spare = duty === 'A' ? 'B' : 'A';
  const by = String(c.by || 'Crew').slice(0, 40);
  const pump = gp.pumpWork;
  const finished = pump && ['complete', 'cancelled'].includes(pump.stage);
  const permit = gp.heaterPermit;
  const note = (source, message) => recordWork(S, CDU, source, by + ' · ' + message);
  switch (c.op) {
    case 'watchStart': {
      const outgoing = structuredClone(shiftSummary(S));
      const since = gp.watch?.at ?? 0;
      gp.watch = {
        number: (gp.watch?.number ?? 1) + 1, at: S.t, by,
        previous: { ...outgoing, events: [...(gp.shiftEvents || [])].filter(e => e.t >= since).slice(-8) },
      };
      note('HANDOVER', `Watch ${gp.watch.number} accepted · Duty P-6001${duty}. Open work carries forward.`);
      return;
    }
    case 'pumpMotor':
      if (localUnit && typeof c.on === 'boolean') CDU.chargePumpMotorHook?.(S, c, message => note('FIELD', message));
      return;
    case 'pumpReset':
      if (localUnit && CDU.chargePumpReset?.(S, c.unit)) note('FIELD', `P-6001${c.unit} reset after local line-up check.`);
      return;
    case 'pumpCheckStandby':
      if (c.unit !== spare || gp.pumpTransfer) return;
      if (cr(spare)) {
        delete gp.standbyChecked;
        gp.standbyUnavailable = { unit: spare, reason: cr(spare) };
        note('RADIO', `P-6001${spare} unavailable · ${cr(spare)}.`);
      } else {
        delete gp.standbyUnavailable;
        gp.standbyChecked = { unit: spare, by, until: S.t + 300 };
        note('RADIO', `P-6001${spare} ready · Local line-up verified.`);
      }
      return;
    case 'pumpChangeover':
      if (gp.pumpTransfer || !S.eq.P6001 || gp.standbyChecked?.unit !== spare || gp.standbyChecked.until <= S.t) return;
      if (cr(spare)) {
        delete gp.standbyChecked;
        gp.standbyUnavailable = { unit: spare, reason: cr(spare) };
        note('PANEL', `Changeover refused · P-6001${spare} unavailable · ${cr(spare)}.`);
        return;
      }
      if (pump && !finished && !pump.report) pump.intervened = true;
      CDU.chargePumpMotorHook?.(S, { unit: duty, on: false }, message => note('PANEL', message));
      gp.pumpTransfer = { to: spare, at: S.t + TRANSFER_SECONDS };
      gp.shortTrendUntil = S.t + 45;
      S.histNext = Math.min(S.histNext ?? S.t, S.t + 1);
      note('PANEL', `Standby P-6001${spare} queued. Monitor the discharge pressure dip.`);
      return;
    case 'pumpStart': {
      if ((pump && !finished) || S.frozen || !pumpRecovered(S, CDU) || S.fv?.bad > 0) return;
      const variants = c.crossCheck === true ? ['pressureLoss', 'transmitter'] : ['strainer', 'recycle'];
      const variant = variants.includes(pump?.variant) ? variants.find(v => v !== pump.variant) : variants[Math.random() < 0.5 ? 0 : 1];
      gp.pumpWork = { stage: 'monitoring', variant, unit: duty, crossCheck: c.crossCheck === true, solo: c.solo === true, due: S.t + 15 };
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
      const { suction, discharge } = CDU.pumpReadings(S, c.unit);
      const panel = CDU.pumpPanelPressure(S);
      if (c.finding !== pump.variant) {
        pump.wrongFindings = (pump.wrongFindings || 0) + 1;
        note('RADIO', `P-6001${pump.unit} finding did not match the local indicators.`);
        return;
      }
      pump.report = { suction, discharge, panel, finding: PUMP_FAULTS[pump.variant].label, by, t: S.t };
      pump.stage = pump.solo ? 'authorized' : 'reported';
      note('RADIO', `P-6001${pump.unit} · ${pump.report.finding}. Local ${discharge.toFixed(1)} bar(g), DCS ${panel.toFixed(1)} bar(g).`);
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
      pump.transmitterBias = 0;
      note('FIELD', `Simulated fault cleared at P-6001${pump.unit}. Monitoring pressure recovery.`);
      return;
    case 'pumpVerify':
      if (pump?.stage !== 'ready' || !pumpRecovered(S, CDU)) return;
      pump.stage = 'complete';
      pump.completed = S.t;
      pump.score = Math.max(0, 100 - Math.min(40, 10 * (pump.wrongFindings || 0)) - (pump.intervened ? 25 : 0));
      note('DEBRIEF', `Diagnosis score ${pump.score}/100 · ${pump.wrongFindings || 0} incorrect findings · ${pump.intervened ? 'Pump changed before reporting' : 'Local check and radio report before intervention'}.`);
      note('PANEL', `Recovery confirmed at ${CDU.pumpReadings(S).discharge.toFixed(1)} bar(g). P-6001 exercise closed.`);
      return;
    case 'pumpCancel':
      if (!pump || finished) return;
      pump.stage = 'cancelled';
      pump.headLoss = 0;
      pump.transmitterBias = 0;
      note('PANEL', 'P-6001 exercise stopped and the injected fault cleared.');
      return;
    case 'permitRequest':
      if (permit && !['closed', 'expired'].includes(permit.status)) return;
      if (permit?.clearancePending?.length || occupants.length) return;
      gp.heaterPermit = { status: 'requested', area: 'H-1101 · first platform', scope: 'Visual inspection',
        requestedBy: by, requestedAt: S.t, crew: [crewId], names: { [crewId]: by } };
      note('PERMIT', 'Requested H-1101 first-platform access and inspection.');
      return;
    case 'permitJoin':
      if (permit?.status !== 'requested' || !permit.crew || permit.crew.includes(crewId) || permit.crew.length >= 16) return;
      permit.crew.push(crewId);
      permit.names[crewId] = by;
      note('PERMIT', 'Joined the requested H-1101 inspection crew.');
      return;
    case 'permitIssue':
      if (permit?.status !== 'requested') return;
      permit.status = 'active';
      permit.issuedBy = by;
      permit.issuedAt = S.t;
      permit.expiresAt = S.t + PERMIT_SECONDS;
      note('PERMIT', `Issued H-1101 access until ${CDU.fmtT(permit.expiresAt)}. Harness and lifeline clip required.`);
      return;
    case 'permitStop':
      if (permit?.status === 'held') return;
      gp.heaterPermit = suspendPermit(permit, 'held', by, occupants);
      note('HSE', 'H-1101 work suspended. Descend and report to CR-101.');
      return;
    case 'permitResume':
      if (permit?.status !== 'held' || occupants.length || permit.clearancePending?.length) return;
      permit.status = permit.expiresAt != null && S.t >= permit.expiresAt ? 'expired' : permit.previous ?? 'closed';
      delete permit.heldBy;
      delete permit.previous;
      note('HSE', 'H-1101 stop-work hold lifted.');
      return;
    case 'permitInspect':
      if (!canUseHeaterPermit(permit, crewId, S.t) || permit.inspectedAt != null) return;
      permit.inspectedAt = S.t;
      permit.inspectedBy = by;
      note('FIELD', 'H-1101 first-platform inspection recorded.');
      return;
    case 'permitClose':
      if (permit?.status !== 'active' || permit.inspectedAt == null ||
          (permit.crew && !permit.crew.includes(crewId) && !c.fromControl)) return;
      permit.status = 'closed';
      permit.closedAt = S.t;
      note('PERMIT', 'H-1101 inspection signed off and permit closed.');
  }
}

export function advanceShiftWork(S, CDU) {
  const gp = S.gp;
  if (!gp) return;
  const occupants = CDU.heaterOccupants?.() || [];
  const permit = gp.heaterPermit;
  if (permit?.status === 'active' && permit.expiresAt != null && S.t >= permit.expiresAt) {
    gp.heaterPermit = suspendPermit(permit, 'expired', 'Permit expired', occupants);
    recordWork(S, CDU, 'PERMIT', 'H-1101 permit expired. Descend before requesting another permit.');
  } else if (permit?.clearancePending?.length && !occupants.length) {
    permit.clearancePending = [];
    permit.clearedAt = S.t;
    recordWork(S, CDU, 'HSE', 'H-1101 platforms and ladder clear.');
  }
  const transfer = gp.pumpTransfer;
  if (transfer && S.t >= transfer.at) {
    delete gp.pumpTransfer;
    CDU.chargePumpMotorHook?.(S, { on: true, unit: transfer.to },
      message => recordWork(S, CDU, 'PANEL', message));
  }
  const pump = gp.pumpWork;
  if (!pump) return;
  if (pump.stage === 'monitoring' && S.t >= pump.due && S.eq.P6001 && (S.fv?.duty || 'A') === pump.unit) {
    pump.headLoss = PUMP_FAULTS[pump.variant].headLoss;
    pump.transmitterBias = PUMP_FAULTS[pump.variant].bias || 0;
    pump.stage = 'fault';
    recordWork(S, CDU, 'DRILL', `P-6001${pump.unit} discharge pressure falling.`);
  }
  if (pump.stage === 'fault' && CDU.pumpPanelPressure(S) < CDU.PUMP_LOW_BAR) pump.stage = 'alarm';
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
  for (const unit of Object.keys(S?.fv?.pumpTrips || {})) {
    const tag = 'P-6001' + unit;
    if (!trips.includes(tag)) trips.push(tag);
  }
  return { alarms: alarms.slice(0, 20), stopped, trips, duty: S?.fv?.duty ?? 'A', chargeRunning: Boolean(S?.eq?.P6001),
    permit: S?.gp?.heaterPermit, pump: S?.gp?.pumpWork, t: S?.t ?? 0 };
}
