/**
 * Bridge between the 3D game and the CDU Unit 11 DCS simulator (web/dcs).
 *
 * - Loads the CDU model + runtime (dcs/assets/model.js, core.js) into the game page,
 *   so this page runs the one plant that both the 3D world and the DCS pages show.
 * - The DCS pages open in an iframe and follow this page through localStorage
 *   (namespaced per game tab via window.CDU_NS).
 * - Co-op: the CDU "live room" protocol (host broadcasts state, operators send commands)
 *   is carried over the game's /api/coop server through a small room adapter.
 */

import { FIELD_MOTORS, PUMP_LINEUPS, SPARE_PUMPS } from './equipment.js';
import { installProcedures, evalProcedure, ensureGp } from './procedures.js';
import { advanceShiftWork, runShiftAction } from './shiftwork.js';

const DCS_BASE = 'dcs/';
const SCRIPTS = ['assets/model.js', 'assets/core.js'];

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(s);
  });
}

function tabNamespace() {
  try {
    let ns = sessionStorage.getItem('cdugame.ns');
    if (!ns) {
      ns = `cdugame.${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem('cdugame.ns', ns);
    }
    return ns;
  } catch {
    return `cdugame.${Math.random().toString(36).slice(2, 8)}`;
  }
}

export async function createCduBridge() {
  window.CDU_NS = tabNamespace();

  // ---- room adapter (CDU live-room API on top of the game's co-op transport) ----
  const handlers = {};
  let sendCmd = null;            // set by attachCoop: (cmd) => coop.sendAction('cdu', cmd)
  let names = {};                // callsign -> display name
  let hostJson = null;           // latest assembled host state (JSON string)
  let onHostState = null;        // set by attachCoop: host has a new state to send
  let rxAsm = { q: -1, parts: [], got: 0, n: 0 };
  let deliverSeq = 0;
  const room = {
    on(type, fn) { handlers[type] = fn; },
    onPeers() {},
    presence() { return Promise.resolve(); },
    emit(type, data) {
      if (type === 'st') {
        if (data.q !== rxAsm.q) rxAsm = { q: data.q, parts: [], got: 0, n: data.n };
        if (rxAsm.parts[data.i] == null) { rxAsm.parts[data.i] = data.d; rxAsm.got++; }
        if (rxAsm.got >= rxAsm.n) {
          hostJson = rxAsm.parts.join('');
          onHostState?.();       // push the fresh plant state to the crew right away
        }
      } else if (type === 'cmd' && sendCmd) {
        sendCmd(data);
      }
      return Promise.resolve();
    },
  };
  const user = {
    canEdit: () => true,
    profiles: async (ids) => Object.fromEntries(ids.map((id) => [id, { name: names[id] ? `${id} ${names[id]}` : id }])),
  };
  window.claude = { use: async (k) => (k === 'room' ? room : k === 'user' ? user : null) };

  for (const src of SCRIPTS) await loadScript(DCS_BASE + src);
  const CDU = window.CDU;

  // ---- field valves (3D plant) stored in the CDU state so DCS, 3D and co-op all agree ----
  const FV = {
    TKA: 'TK-6001A outlet valve XV-TKA', TKB: 'TK-6001B outlet valve XV-TKB',
    SUCA: 'P-6001A suction HV-A1', DISA: 'P-6001A discharge HV-A2',
    SUCB: 'P-6001B suction HV-B1', DISB: 'P-6001B discharge HV-B2',
    FVIN: 'FV-092 upstream isolation HV-092A', FVOUT: 'FV-092 downstream isolation HV-092B', FVBYP: 'FV-092 bypass HV-092C',
  };
  // Every other pump: suction (…S) and discharge (…D) block valves
  const ALL_PUMPS = { ...PUMP_LINEUPS, ...SPARE_PUMPS };
  for (const [id, tag] of Object.entries(ALL_PUMPS)) {
    // duty pumps keep the short tag (HV-1106S), spares carry their letter (HV-1106BS, HV-401AS)
    const hv = `HV-${id in PUMP_LINEUPS ? tag.slice(2).replace(/A$/, '') : tag.slice(2)}`;
    FV[`${id}S`] = `${tag} suction block valve ${hv}S`;
    FV[`${id}D`] = `${tag} discharge block valve ${hv}D`;
  }
  // Preheat train valves: isolations, bypasses (normally closed), drains / vent (normally closed)
  const EXCH_FV = {
    CAI: 'Cold train branch A inlet HV-1101AI', CAO: 'Cold train branch A outlet HV-1101AO',
    CBI: 'Cold train branch B inlet HV-1101BI', CBO: 'Cold train branch B outlet HV-1101BO',
    CBY: 'Cold train bypass HV-1101C',
    HTI: 'Hot train inlet HV-1105I', HTO: 'Hot train outlet HV-1105O', HBY: 'Hot train bypass HV-1105C',
    CDR: 'Cold train drain HV-1101DR', HDR: 'Hot train drain HV-1105DR', VNT: 'E-1134 vent HV-1134V',
  };
  const NORMALLY_CLOSED = new Set(['CBY', 'HBY', 'CDR', 'HDR', 'VNT', 'FVBYP']);
  Object.assign(FV, EXCH_FV);
  function ensureFv(S) {
    if (!S.fv) {
      const lined = !!S.eq.P6001 || (S.p && S.p.F > 50);
      S.fv = {
        TKA: lined, TKB: lined, SUCA: lined, DISA: lined, SUCB: lined, DISB: lined,
        FVIN: lined, FVOUT: lined, FVBYP: false, duty: 'A', bad: 0,
      };
    }
    const f = S.fv;
    // valves added later (older saves) or a new session: open if the pump runs, closed for a cold start-up
    for (const id in ALL_PUMPS) {
      for (const k of [`${id}S`, `${id}D`]) {
        if (!(k in f)) f[k] = id.startsWith('P401') || !!S.eq[id] || S.session?.mode !== 'startup';
      }
    }
    for (const k in EXCH_FV) {
      if (!(k in f)) f[k] = !NORMALLY_CLOSED.has(k) && S.session?.mode !== 'startup';
    }
    // actual valve positions (0…100 %); handwheels stroke towards the commanded state
    if (!f.pct) f.pct = {};
    for (const k in FV) if (!(k in f.pct)) f.pct[k] = f[k] ? 100 : 0;
    return f;
  }
  /** Valve position in %, 0 = shut. A valve counts as open for line-up checks from 50 %. */
  const pct = (S, k) => { const f = ensureFv(S); return f.pct[k] ?? (f[k] ? 100 : 0); };
  const isOpen = (S, k) => pct(S, k) >= 50;
  /** Closed block valves on a pump. */
  function pumpMissing(S, eq) {
    ensureFv(S);
    const miss = [`${eq}S`, `${eq}D`].filter((k) => !isOpen(S, k)).map((k) => FV[k]);
    if (eq === 'P1101' && hotPath(S) < 0.05) miss.push('hot preheat train flow path (HV-1105I/O shut and bypass HV-1105C shut)');
    return miss;
  }
  // ---- preheat train hydraulics: fraction of the crude that can pass, and how much goes through the shells
  function coldPath(S) {
    const a = Math.min(pct(S, 'CAI'), pct(S, 'CAO')) / 100, b = Math.min(pct(S, 'CBI'), pct(S, 'CBO')) / 100;
    return Math.min(1, a + b + pct(S, 'CBY') / 100);
  }
  function hotPath(S) {
    return Math.min(1, Math.min(pct(S, 'HTI'), pct(S, 'HTO')) / 100 + pct(S, 'HBY') / 100);
  }
  /** Multipliers used by the model (dcs/assets/model.js) for the preheat duties and branch ΔT. */
  CDU.fieldFx = (S) => {
    if (!S.fv) return null;
    const a = Math.min(pct(S, 'CAI'), pct(S, 'CAO')) / 100, b = Math.min(pct(S, 'CBI'), pct(S, 'CBO')) / 100;
    const cby = pct(S, 'CBY') / 100;
    const thru = (a + b) / 2;
    // fewer shells in service → less area (^0.6); an open bypass steals part of the flow
    const cold = thru <= 0 ? 0 : Math.pow(thru, 0.6) * (a + b) / Math.max(1e-6, a + b + 1.6 * cby);
    const h = Math.min(pct(S, 'HTI'), pct(S, 'HTO')) / 100, hby = pct(S, 'HBY') / 100;
    const hot = h <= 0 ? 0 : Math.pow(h, 0.6) * h / Math.max(1e-6, h + 1.6 * hby);
    return { cold, hot, dT7: (a - b) * 28 };
  };
  /** Which valves on the path tank → duty pump → FV-092 are still closed. */
  function lineupMissing(S, unit) {
    const f = ensureFv(S);
    const u = unit || f.duty || 'A';
    const miss = [];
    const o = (k) => isOpen(S, k);
    if (!o('TKA') && !o('TKB')) miss.push('tank outlet (XV-TKA or XV-TKB)');
    if (!o(`SUC${u}`)) miss.push(FV[`SUC${u}`]);
    if (!o(`DIS${u}`)) miss.push(FV[`DIS${u}`]);
    if (!((o('FVIN') && o('FVOUT')) || o('FVBYP'))) miss.push('FV-092 isolations (HV-092A + HV-092B) or bypass HV-092C');
    if (coldPath(S) < 0.05) miss.push('cold preheat train flow path (both branches isolated, bypass HV-1101C shut)');
    return miss;
  }
  function chargePumpTrips(S) {
    const f = ensureFv(S);
    const previousTrip = f.tripped || (S.fail.p6001Trip && (f.duty || 'A'));
    f.pumpTrips ??= previousTrip ? { [previousTrip]: 'Previous protective trip' } : {};
    return f.pumpTrips;
  }

  CDU.chargePumpTripHook = (S, why) => {
    chargePumpTrips(S)[ensureFv(S).duty || 'A'] = why;
    if (S.gp) delete S.gp.standbyChecked;
  };

  CDU.chargePumpAvailable = (S, unit) => {
    if (chargePumpTrips(S)[unit]) return 'pump tripped · inspect and reset locally';
    if (S.fail.power || S.sis.esd) return 'power unavailable or ESD active';
    return lineupMissing(S, unit).join(', ');
  };

  CDU.chargePumpReset = (S, unit) => {
    if (!chargePumpTrips(S)[unit] || lineupMissing(S, unit).length || S.fail.power || S.sis.esd) return false;
    delete S.fv.pumpTrips[unit];
    if (S.fv.tripped === unit) delete S.fv.tripped;
    return true;
  };

  CDU.chargePumpMotorHook = (S, c, log) => {
    const f = ensureFv(S);
    const gp = ensureGp(S);
    if (gp.pumpTransfer) {
      if (c.on) { log('P-6001 changeover is already in progress'); return true; }
      delete gp.pumpTransfer;
    }
    const current = f.duty || 'A';
    const spare = current === 'A' ? 'B' : 'A';
    const unit = c.unit || (c.on && CDU.chargePumpAvailable(S, current) ? spare : current);
    if (c.on) {
      if (S.eq.P6001 && unit !== current) { log('Use the verified standby changeover from CR-101'); return true; }
      const reason = CDU.chargePumpAvailable(S, unit);
      if (reason) { log(`P-6001${unit} start refused · ${reason}`); return true; }
      f.duty = unit;
      S.eq.P6001 = true;
      S.fail.p6001Trip = false;
      delete S.trip?.P6001;
      log(`P-6001${unit} started`);
    } else if (unit === current && S.eq.P6001) {
      S.eq.P6001 = false;
      log(`P-6001${unit} stopped`);
    }
    const exercise = gp.pumpWork;
    if (exercise && !exercise.report && !['complete', 'cancelled'].includes(exercise.stage) &&
        (c.on ? unit !== current : unit === current)) exercise.intervened = true;
    delete gp.standbyChecked;
    return true;
  };

  CDU.permitHook = (S, eq) => {
    if (PUMP_LINEUPS[eq]) {
      const miss = pumpMissing(S, eq);
      return miss.length ? `field line-up incomplete for ${PUMP_LINEUPS[eq]} — closed: ${miss.join(', ')} (ask the field operator)` : '';
    }
    if (eq !== 'P6001') return '';
    const miss = lineupMissing(S);
    return miss.length ? `field line-up incomplete for P-6001${ensureFv(S).duty} — closed: ${miss.join(', ')}` : '';
  };
  installProcedures(CDU, { labelOf: (k) => FV[k] || k });
  CDU.execHook = (S, c, L) => {
    if (c.type === 'game') { CDU.gameCmd(S, c); return; }
    if (c.type === 'shiftWork') {
      ensureGp(S);
      runShiftAction(S, c, CDU);
      return;
    }
    if (c.type !== 'fieldValve') return;
    const f = ensureFv(S);
    if (c.k === 'duty') {
      if (!S.eq.P6001 && !S.gp?.pumpTransfer && (c.v === 'A' || c.v === 'B')) { f.duty = c.v; L(`P-6001${c.v} selected as duty pump`); }
      return;
    }
    if (!(c.k in FV)) return;
    f[c.k] = !!c.open;
    L(`${FV[c.k]} ${c.open ? 'OPENING' : 'CLOSING'} in the field${c.by ? ` by ${c.by}` : ''}`);
  };
  // Handwheel stroke: ~4 s from shut to fully open (host / leader only; positions travel in the state)
  const STROKE_PER_S = 25;
  let lastStroke = Date.now();
  setInterval(() => {
    const now = Date.now();
    const dt = Math.min(1, (now - lastStroke) / 1000);
    lastStroke = now;
    const S = CDU.rt.S;
    if (!S || CDU.rt.remote || !CDU.rt.leader || !S.fv) return;
    const f = ensureFv(S);
    for (const k in FV) {
      const target = f[k] ? 100 : 0;
      const cur = f.pct[k];
      if (cur === target) continue;
      const next = cur < target ? Math.min(target, cur + STROKE_PER_S * dt) : Math.max(target, cur - STROKE_PER_S * dt);
      f.pct[k] = Math.round(next * 10) / 10;
      if (f.pct[k] === target) CDU.log(S, 'FIELD', `${FV[k]} ${target ? 'fully OPEN' : 'SHUT'}`);
    }
  }, 250);
  let roleFilter = null;
  CDU.cmdFilter = (c) => (roleFilter ? roleFilter(c) : true);

  CDU.start();

  // ---- co-op roles ----
  let role = 'solo';
  function setRole(next) {
    if (next === role) return;
    if (next === 'host') {
      CDU.roomHost(true);
      // a co-op shift is one live plant: never start (or take over) a frozen one
      if (CDU.rt.S?.frozen) CDU.cmd({ type: 'freeze', on: false, src: 'CO-OP' });
    }
    else if (next === 'op') { CDU.roomHost(false); CDU.roomFollow(true); }
    else { CDU.roomHost(false); CDU.roomFollow(false); }
    role = next;
  }

  /**
   * Called by the co-op loop after every sync. When the host tab is in the background the
   * browser slows its timers, so keep the plant running and broadcasting from here.
   */
  let lastPulseTx = 0;
  function pulse() {
    if (role !== 'host' || !document.hidden) return;
    CDU.tickNow?.();
    const now = Date.now();
    if (now - lastPulseTx > 450) { lastPulseTx = now; CDU.hostTxNow?.(); }
  }

  /** Host: latest plant state to put into the co-op snapshot. */
  const getHostState = () => (role === 'host' ? hostJson : null);

  /** Operator: plant state received from the host. */
  let lastDelivered = null;
  function deliverState(json) {
    if (role !== 'op' || !json || json === lastDelivered) return;
    lastDelivered = json;
    handlers.st?.({ data: { q: ++deliverSeq, i: 0, n: 1, d: json }, peer: 'HOST', sameTab: false });
  }

  /** Host: a command from an operator. */
  function deliverCmd(cmd, from) {
    if (role !== 'host' || !cmd) return;
    handlers.cmd?.({ data: cmd, peer: from || 'OP', by: from || 'OP', sameTab: false, isMe: false });
  }

  // Operator mode: act as the localStorage "leader" for our own DCS iframe so it shows
  // the host's plant and its commands reach the host (through CDU.cmd -> room -> co-op).
  const K = CDU.NS_KEYS;
  setInterval(() => {
    const rt = CDU.rt;
    if (!rt.remote || !rt.S) return;
    try {
      localStorage.setItem(K.LKEY, JSON.stringify({ id: rt.id, ts: Date.now(), ver: CDU.CODE_VER }));
      CDU.save();
      const q = JSON.parse(localStorage.getItem(K.QKEY) || '[]');
      if (q.length) {
        localStorage.setItem(K.QKEY, '[]');
        for (const c of q) { if (!CDU.cmdFilter || CDU.cmdFilter(c)) CDU.cmd(c); }
      }
    } catch {
      // storage unavailable: DCS iframe will run its own copy
    }
  }, 400);

  // ---- Loss of containment: explosion + fire when the protection layers are exceeded ----
  // Thresholds sit beyond the normal trips / PSV set points, so they are only reached with the
  // SIS bypassed or relief capacity exceeded. Stored in S.incidents → DCS, 3D and co-op agree.
  const INCIDENTS = [
    { kind: 'heater', where: 'H-1101 radiant tubes', test: (S) => S.p.skinMax >= 600 || S.p.COT >= 440, x: -0.5, y: 0.2, z: 0.8, fire: 900 },
    { kind: 'overhead', where: 'T-1101 overhead / D-1103', test: (S) => S.p.Ptop >= 4.6 || S.p.P1103 >= 4.3, x: 21.8, y: 5.0, z: -0.2, fire: 700 },
    { kind: 'stabilizer', where: 'T-1107 stabilizer', test: (S) => (S.p.Pst || 0) >= 12.5 || (S.p.P1104 || 0) >= 12.0, x: 31.0, y: 12.0, z: -6.0, fire: 700 },
    { kind: 'desalter', where: 'A-1101 desalters', test: (S) => (S.p.Pd || 0) >= 16.0, x: -21.5, y: 2.2, z: 5.1, fire: 600 },
  ];
  function checkIncidents(S) {
    S.incidents = S.incidents || [];
    for (const inc of INCIDENTS) {
      let hit = false;
      try { hit = inc.test(S); } catch { hit = false; }
      if (!hit || S.incidents.some((i) => i.kind === inc.kind && S.t < i.until)) continue;
      S.incidentSeq = (S.incidentSeq || 0) + 1;
      S.incidents.push({ id: S.incidentSeq, kind: inc.kind, where: inc.where, x: inc.x, y: inc.y, z: inc.z, t: S.t, until: S.t + inc.fire });
      if (S.incidents.length > 6) S.incidents.shift();
      CDU.log(S, 'SIS', `LOSS OF CONTAINMENT — EXPLOSION and FIRE at ${inc.where}`);
      CDU.alert(S, 'sis', 'FIRE', `EXPLOSION / FIRE — ${inc.where}`, 'Loss of containment. Emergency shutdown UX-007 initiated, unit depressurising to the flare. Evacuate the area, account for all personnel.');
      if (!S.sis.esd) CDU.exec(S, { type: 'esd', on: true, src: 'SIS (fire)' });
      CDU.flareBurst(S, 90);   // emergency depressurisation → heavy flaring
    }
  }

  // Plant owner (solo / host): trips a running pump on a sustained bad line-up.
  setInterval(() => {
    const rt = CDU.rt;
    const S = rt.S;
    if (!S || rt.remote || !rt.leader || S.frozen) return;
    checkIncidents(S);
    advanceShiftWork(S, CDU);
    const f = ensureFv(S);
    if (S.eq.P6001 && lineupMissing(S).length) {
      f.bad = (f.bad || 0) + 1;
      if (f.bad === 1) CDU.log(S, 'FIELD', `P-6001${f.duty} running against a closed valve — ${lineupMissing(S).join(', ')}`);
      if (f.bad >= 8) {
        f.bad = 0;
        CDU.tripEq(S, 'P6001', `P-6001${f.duty} tripped on low flow / high vibration: running dead-headed or without suction (field valve closed).`);
        CDU.alert(S, 'trip', 'P-6001', `P-6001${f.duty} TRIPPED`, `Pump ran against a closed block valve: ${lineupMissing(S).join(', ')}. Re-open the line-up before restarting.`);
      }
    } else {
      f.bad = 0;
    }
    // Pump-alley pumps running against a closed field valve trip after ~8 s
    f.badP = f.badP || {};
    for (const eq in PUMP_LINEUPS) {
      const miss = S.eq[eq] ? pumpMissing(S, eq) : [];
      if (!miss.length) { f.badP[eq] = 0; continue; }
      const n = f.badP[eq] = (f.badP[eq] || 0) + 1;
      const tag = PUMP_LINEUPS[eq];
      if (n === 1) {
        CDU.log(S, 'FIELD', `${tag} running against a closed valve — ${miss.join(', ')}`);
        CDU.alert(S, 'warn', tag, `${tag} LOW FLOW`, `Field valve closed: ${miss.join(', ')}. Re-open it now or stop the pump — it will trip.`);
      }
      if (n >= 8) {
        f.badP[eq] = 0;
        CDU.tripEq(S, eq, `${tag} tripped on low flow / high vibration: running dead-headed or without suction (field valve closed).`);
      }
    }
    // Cooling water: P-401A or P-401B must be lined up, otherwise the unit loses CW
    const cwLined = (isOpen(S, 'P401AS') && isOpen(S, 'P401AD')) || (isOpen(S, 'P401BS') && isOpen(S, 'P401BD'));
    // Drains / vent open on a train in service: loss of containment (hot oil to grade / vapour release)
    f.loc = f.loc || {};
    for (const [k, inService, temp, what] of [
      ['CDR', S.p.Fin > 20 && coldPath(S) > 0.05, S.p.Tcold, 'crude from the cold preheat train'],
      ['HDR', S.p.F > 20 && hotPath(S) > 0.05, S.p.Thot, 'hot crude from the hot preheat train'],
      ['VNT', S.p.F > 20, S.p.Thot, 'crude vapour from E-1134'],
    ]) {
      const leaking = pct(S, k) > 5 && inService;
      if (leaking && !f.loc[k]) {
        f.loc[k] = S.t;
        const hot = temp > 200;
        CDU.log(S, 'FIELD', `LOSS OF CONTAINMENT — ${FV[k]} open in service: ${what} (${Math.round(temp)} °C) released${hot ? ' above auto-ignition risk' : ''}`);
        CDU.alert(S, 'trip', FV[k].split(' HV-')[0], 'LOSS OF CONTAINMENT', `${FV[k]} is open while the train is in service. ${hot ? 'Hot oil — fire risk. ' : ''}Close it now and call HSE.`);
      } else if (!leaking && f.loc[k]) {
        f.loc[k] = 0;
        CDU.log(S, 'FIELD', `${FV[k]} closed — release stopped`);
      }
    }
    if (!cwLined && !S.fail.cwFail) {
      CDU.applyFail(S, 'cwFail', true, 'FIELD');
      f.cwByField = true;
      CDU.alert(S, 'trip', 'P-401', 'COOLING WATER LOST', 'Both CW pumps P-401A/B are isolated in the field (block valve closed). Re-open the line-up of one pump.');
    } else if (cwLined && f.cwByField) {
      f.cwByField = false;
      if (S.fail.cwFail) CDU.applyFail(S, 'cwFail', false, 'FIELD');
      CDU.log(S, 'FIELD', 'P-401 line-up restored — cooling water back');
    }
  }, 1000);

  function attachCoop(coop) {
    sendCmd = (cmd) => coop.sendAction('cdu', cmd);
    onHostState = () => coop.pushState?.();
  }

  // ---- derived values for the 3D plant ----
  function view() {
    const S = CDU.rt.S;
    if (!S || !S.p) return null;
    const p = S.p;
    const eq = S.eq;
    const fv = ensureFv(S);
    const dutyUnit = fv.duty || 'A';
    const active = (S.alarms || []).filter((a) => a.active);
    const pageAlarm = (pg) => active.filter((a) => a.page === pg);
    const fract = pageAlarm('fract');
    const e1111Pct = eq.E1111 ? (S.fail.e1111Half ? 50 : 100) : 0;
    return {
      S,
      pumps: { A: eq.P6001 && dutyUnit === 'A', B: eq.P6001 && dutyUnit === 'B' },
      dutyUnit,
      p1110: !!eq.P1110,
      cwRunning: !S.fail.cwFail && !S.fail.power,
      fanPct: e1111Pct,
      cot: p.COT,
      skin: p.skinMax || p.COT + 60,
      burning: !!eq.BURN,
      pilots: !!eq.PILOT,
      charge: p.F,
      feedOP: S.ctl['PIC-011'] ? S.ctl['PIC-011'].op : 0,
      pumpReadings: { A: CDU.pumpReadings(S, 'A'), B: CDU.pumpReadings(S, 'B') },
      drumLevel: p.L1103,
      flare: p.flare || 0.5,
      esd: !!S.sis.esd,
      colWarn: fract.length > 0,
      colCrit: fract.some((a) => a.prio === 1),
      breakers: {
        MAIN: !S.fail.power, ...Object.fromEntries(FIELD_MOTORS.map((id) => [id, Boolean(eq[id])])),
      },
      lpSteamBar: p.lpP,
      fv,
      lineupMissing: lineupMissing(S),
      flareLevel: CDU.flareLevel ? CDU.flareLevel(S) : '',
      flareSteamCap: CDU.flareSteamCap ? CDU.flareSteamCap(S) : 30,
      flareSmoking: CDU.flareSmoking ? CDU.flareSmoking(S) : false,
      incidents: (S.incidents || []).map((i) => ({ ...i, age: S.t - i.t, active: S.t < i.until })),
    };
  }

  // ---- sessions for the scenario picker ----
  function sessionOptions() {
    const out = [];
    for (const g of Object.keys(CDU.GRADES)) out.push({ value: `steady:${g}`, label: `Normal operation — ${g}` });
    out.push({ value: 'startup:BACH HO', label: 'Start-up from cold (Bach Ho)' });
    out.push({ value: 'shutdown:BACH HO', label: 'Controlled shutdown (Bach Ho)' });
    for (const ex of CDU.EXERCISES) out.push({ value: `exercise:${ex.id}`, label: `Drill: ${ex.title}` });
    out.push({ value: 'runaway:heater', label: 'Drill: Heater runaway — SIS bypassed (explosion risk)' });
    return out;
  }

  function startSession(value) {
    const [kind, arg] = String(value).split(/:(.*)/s);
    if (kind === 'exercise') CDU.cmd({ type: 'exercise', id: arg });
    else if (kind === 'runaway') {
      // Steady unit, SIS bypassed, then the charge pumps trip while the burners keep firing
      CDU.cmd({ type: 'session', mode: 'steady', grade: 'BACH HO' });
      CDU.cmd({ type: 'sisBypass', on: true });
      CDU.cmd({ type: 'schedFail', name: 'p6001Trip', delay: 45 });
    }
    else if (kind === 'steady' || kind === 'startup' || kind === 'shutdown') CDU.cmd({ type: 'session', mode: kind, grade: arg });
  }

  function currentSessionValue() {
    const S = CDU.rt.S;
    if (!S) return '';
    if (S.exercise) return `exercise:${S.exercise.id}`;
    if (S.sis && S.sis.bypass && S.sched && S.sched.some((x) => x.fail === 'p6001Trip')) return 'runaway:heater';
    const mode = S.session?.mode || 'steady';
    if (mode === 'startup' || mode === 'shutdown') return `${mode}:BACH HO`;
    return `steady:${S.grade || 'BACH HO'}`;
  }

  function sendGameCommand(command) {
    // Keep the field/lab origin when sending a physical interaction to the co-op host.
    if (role === 'op' && (command.src === 'LAB-101' || String(command.src).startsWith('FIELD'))) {
      return sendCmd?.(command);
    }
    return CDU.cmd(command);
  }

  return {
    CDU,
    getS: () => CDU.rt.S,
    cmd: sendGameCommand,
    view,
    setRole,
    getRole: () => role,
    pulse,
    getHostState,
    deliverState,
    deliverCmd,
    attachCoop,
    setNames: (map) => { names = map || {}; },
    sessionOptions,
    startSession,
    setValve: (k, open) => sendGameCommand({ type: 'fieldValve', k, open: !!open, src: 'FIELD' }),
    valveLabel: (k) => FV[k] || k,
    valveKeys: () => Object.keys(FV),
    /** Crew procedure commands (inspect / report / assign / confirm / rec); host-authoritative in co-op. */
    game: (op, payload = {}) => sendGameCommand({ type: 'game', op, ...payload, src: 'FIELD' }),
    shiftWork: (op, payload) => sendGameCommand({ type: 'shiftWork', op, ...payload, src: 'FIELD' }),
    procedure: () => (CDU.rt.S ? evalProcedure(CDU.rt.S, CDU) : null),
    setRoleFilter: (fn) => { roleFilter = fn; },
    currentSessionValue,
    dcsUrl: (page = 'index') => {
      const [file, anchor] = page.split('#');
      return `${DCS_BASE}${file}.html${anchor ? '#' + anchor : ''}`;
    },
  };
}
