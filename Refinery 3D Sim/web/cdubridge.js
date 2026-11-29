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
        if (rxAsm.got >= rxAsm.n) hostJson = rxAsm.parts.join('');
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
  CDU.start();

  // ---- co-op roles ----
  let role = 'solo';
  function setRole(next) {
    if (next === role) return;
    if (next === 'host') CDU.roomHost(true);
    else if (next === 'op') { CDU.roomHost(false); CDU.roomFollow(true); }
    else { CDU.roomHost(false); CDU.roomFollow(false); }
    role = next;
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
        for (const c of q) CDU.cmd(c);
      }
    } catch {
      // storage unavailable: DCS iframe will run its own copy
    }
  }, 400);

  function attachCoop(coop) {
    sendCmd = (cmd) => coop.sendAction('cdu', cmd);
  }

  // ---- derived values for the 3D plant ----
  let dutyUnit = 'A';
  let lastP6001 = null;
  function view() {
    const S = CDU.rt.S;
    if (!S || !S.p) return null;
    const p = S.p;
    const eq = S.eq;
    if (lastP6001 === true && !eq.P6001 && S.trip && S.trip.P6001 && S.fail.p6001Trip) dutyUnit = dutyUnit === 'A' ? 'B' : 'A';
    lastP6001 = eq.P6001;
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
      dischargeBar: eq.P6001 ? Math.max(2, p.Pd + 2.5) : 0.8,
      suctionBar: 1.2,
      drumLevel: p.L1103,
      flare: p.flare || 0.5,
      esd: !!S.sis.esd,
      colWarn: fract.length > 0,
      colCrit: fract.some((a) => a.prio === 1),
      breakers: {
        P6001: eq.P6001, P1101: eq.P1101, E1111: eq.E1111, P1110: eq.P1110, B1101: eq.B1101, MAIN: !S.fail.power,
      },
      lpSteamBar: p.lpP,
    };
  }

  // ---- sessions for the scenario picker ----
  function sessionOptions() {
    const out = [];
    for (const g of Object.keys(CDU.GRADES)) out.push({ value: `steady:${g}`, label: `Normal operation — ${g}` });
    out.push({ value: 'startup:BACH HO', label: 'Start-up from cold (Bach Ho)' });
    out.push({ value: 'shutdown:BACH HO', label: 'Controlled shutdown (Bach Ho)' });
    for (const ex of CDU.EXERCISES) out.push({ value: `exercise:${ex.id}`, label: `Drill: ${ex.title}` });
    return out;
  }

  function startSession(value) {
    const [kind, arg] = String(value).split(/:(.*)/s);
    if (kind === 'exercise') CDU.cmd({ type: 'exercise', id: arg });
    else if (kind === 'steady' || kind === 'startup' || kind === 'shutdown') CDU.cmd({ type: 'session', mode: kind, grade: arg });
  }

  function currentSessionValue() {
    const S = CDU.rt.S;
    if (!S) return '';
    if (S.exercise) return `exercise:${S.exercise.id}`;
    const mode = S.session?.mode || 'steady';
    if (mode === 'startup' || mode === 'shutdown') return `${mode}:BACH HO`;
    return `steady:${S.grade || 'BACH HO'}`;
  }

  return {
    CDU,
    getS: () => CDU.rt.S,
    cmd: (c) => CDU.cmd(c),
    view,
    setRole,
    getRole: () => role,
    getHostState,
    deliverState,
    deliverCmd,
    attachCoop,
    setNames: (map) => { names = map || {}; },
    sessionOptions,
    startSession,
    setDuty: (unit) => { if (unit === 'A' || unit === 'B') dutyUnit = unit; },
    currentSessionValue,
    dcsUrl: (page = 'index') => `${DCS_BASE}${page === 'index' ? 'index' : page}.html`,
  };
}
