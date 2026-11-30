/**
 * Game procedures for the fictional CDU Unit 11 training plant (not an approved procedure for any
 * real refinery). They extend the DCS step trackers (CDU.PROCS startup / shutdown in dcs/assets/core.js)
 * with the field work each step needs: inspections and valve line-ups / isolations.
 *
 * Every task is checked against the simulated plant (valve positions, inspections recorded in the
 * shared state), and a DCS step only latches once the field tasks attached to it are complete
 * (CDU.stepGate). The shared game state lives in S.gp so co-op players all see the same progress.
 */

/** Valve fully open / shut (by real position, not just the command). */
const pctOf = (S, k) => S.fv?.pct?.[k] ?? (S.fv?.[k] ? 100 : 0);
const allOpen = (keys) => (S) => keys.every((k) => pctOf(S, k) >= 95);
const allShut = (keys) => (S) => keys.every((k) => pctOf(S, k) <= 5);
const inspected = (id) => (S) => !!S.gp?.insp?.[id];

function valve(id, step, text, keys, want = 'open', role = 'field') {
  return { id, step, role, kind: want, text, targets: keys, check: want === 'open' ? allOpen(keys) : allShut(keys), gate: true };
}
function inspect(id, step, text, equip, { fresh = false } = {}) {
  // fresh: the check only counts if it was done after the previous step latched (e.g. flames after light-off)
  const check = fresh ? (S) => (S.gp?.insp?.[equip] ?? -1) >= (S.proc?.done?.[step - 1] ?? 0) : inspected(equip);
  return { id, step, role: 'field', kind: 'inspect', text, targets: [equip], check, gate: true, fresh };
}
function advise(id, step, text, check) {
  return { id, step, role: 'engineer', kind: 'check', text, targets: [], check, gate: false };
}
const lineup = (eq, tag, step) => valve(`lu-${eq}`, step, `Line up ${tag}: open suction and discharge block valves`, [`${eq}S`, `${eq}D`]);
const isolate = (eq, tag, step) => valve(`iso-${eq}`, step, `Isolate ${tag}: close suction and discharge block valves (pump stopped first)`, [`${eq}S`, `${eq}D`], 'close');

export const GAME_PROCS = {
  startup: [
    // step 1 — readiness before anything is lined up
    inspect('su-ct', 0, 'Utilities walk-down: inspect CT-101 and the CW pumps P-401A/B', 'CT-101'),
    valve('su-cw', 0, 'Line up CW pump P-401A (HV-401AS, HV-401AD)', ['P401AS', 'P401AD']),
    inspect('su-blr', 0, 'Check steam boiler B-101 on line (LP / MP / HP steam available)', 'B-101'),
    inspect('su-tk', 0, 'Inspect crude tankage TK-6001: level, roof, bund drain shut', 'TK-6001'),
    valve('su-drn', 0, 'Verify the preheat drains and vent are SHUT (HV-1101DR, HV-1105DR, HV-1134V)', ['CDR', 'HDR', 'VNT'], 'close'),
    // step 2 — charge T-1101 with P-6001 and P-1101
    inspect('su-p6001i', 1, 'Pre-start check P-6001A: oil level, seal flush, coupling guard', 'P-6001'),
    valve('su-tko', 1, 'Open the TK-6001A outlet XV-TKA (TK-6001A holds the SR flushing oil for the start-up)', ['TKA']),
    valve('su-p6001', 1, 'Line up P-6001A: suction HV-A1 and discharge HV-A2', ['SUCA', 'DISA']),
    valve('su-fv092', 1, 'Open the FV-092 isolations HV-092A / HV-092B (bypass HV-092C stays shut)', ['FVIN', 'FVOUT']),
    valve('su-cold', 1, 'Line up the cold preheat train: branch A + B inlet and outlet valves', ['CAI', 'CAO', 'CBI', 'CBO']),
    valve('su-hot', 1, 'Line up the hot preheat train: HV-1105I and HV-1105O', ['HTI', 'HTO']),
    lineup('P1101', 'booster P-1101A', 1),
    // step 3 — short circulation on P-1106
    lineup('P1106', 'residue pump P-1106A', 2),
    // step 4 — before the FD fan and purge
    inspect('su-h1101', 3, 'Walk round H-1101 before light-off: burner valves shut, peepholes clear, damper open', 'H-1101'),
    // step 5 — light-off: flames are always confirmed locally
    inspect('su-flame', 4, 'Look through the H-1101 peepholes: pilots and burners lit, stable flames, no flame on the tubes', 'H-1101', { fresh: true }),
    // step 6 — heat-up: water left in the system must be drained before it flashes to steam
    inspect('su-dewater', 5, 'Dewatering: drain free water from the T-1101 bottom and the D-1103 boot while the oil heats through 100–150 °C — drain until only oil comes', 'T-1101'),
    advise('su-eng-heat', 5, 'Engineer: heat up slowly (≈ 30–50 °C/h) through 100–150 °C so the water boils off without a pressure surge', (S) => S.p.Ttrain >= 90),
    advise('su-eng-cot', 6, 'Engineer: watch the COT ramp — stay ≤ 270 °C before crude, O₂ ≈ 3 %', (S) => S.p.COT <= 275),
    // step 8 — pumparounds + tempered water
    lineup('P1122', 'tempered water P-1122', 7),
    lineup('P1102', 'top pumparound P-1102A', 7),
    lineup('P1103', 'kero pumparound P-1103A', 7),
    lineup('P1104', 'LGO pumparound P-1104A', 7),
    lineup('P1105', 'HGO pumparound P-1105A', 7),
    inspect('su-e1112', 7, 'Check the E-1112 fin-fan cooler on the rack (fans free, louvres open)', 'E-1112'),
    // step 9 — overhead ready before crude
    inspect('su-e1111', 8, 'Check E-1111 fans and the D-1103 level glass before crude', 'E-1111'),
    // step 10 — crude in: swing the charge from flushing oil to crude
    valve('su-crude', 9, 'Swing the charge to crude: open XV-TKB (crude tank TK-6001B) first …', ['TKB']),
    valve('su-flush', 9, '… then close XV-TKA (flushing oil) — never close the old tank before the new one is open', ['TKA'], 'close'),
    inspect('su-leak', 9, 'Walk the preheat train as it heats up: check exchanger flanges and channel heads for leaks', 'E-1101'),
    // step 11 — desalters
    inspect('su-d1101', 10, 'Inspect the desalters: transformers, mixing valves PDV-503/506, interface try-cocks', 'D-1101'),
    lineup('P1119', 'wash water P-1119', 10),
    lineup('P1118', 'recycle water P-1118', 10),
    advise('su-eng-dsal', 10, 'Engineer: put the desalters in only once the desalter inlet is ≥ 120 °C (good water separation)', (S) => S.p.Tdes >= 120),
    // step 12 — stripping steam: condensate in the lines would hit the hot tower as a water slug
    inspect('su-steam', 11, 'Drain condensate from the stripping-steam lines to T-1101 and the side strippers before FIC-051/052/053 open', 'T-1102'),
    advise('su-eng-pre', 11, 'Engineer: confirm preheat recovery and heater efficiency on the PFD before raising the COT', (S) => (S.p.Qcold + S.p.Qhot) > 40),
    // step 13 — side draws
    lineup('P1107', 'kero product P-1107A', 12),
    lineup('P1112', 'LGO product P-1112A', 12),
    lineup('P1113', 'HGO product P-1113A', 12),
    // step 14 — stabilizer
    inspect('su-t1107', 13, 'Walk down T-1107: reboiler E-1121 steam, D-1104 level glass, PSV-237 isolation open', 'T-1107'),
    lineup('P1110', 'stabilizer feed P-1110', 13),
    lineup('P1114', 'stabilizer reflux P-1114', 13),
    lineup('P1115', 'LPG pump P-1115', 13),
  ],
  shutdown: [
    advise('sd-eng', 0, 'Engineer: follow the charge and COT reduction on the trends; recommend a cooling rate', (S) => S.p.F <= 520),
    isolate('P1119', 'wash water P-1119', 6),
    isolate('P1118', 'recycle water P-1118', 6),
    valve('sd-p6001', 9, 'Isolate P-6001A: close HV-A1 and HV-A2', ['SUCA', 'DISA'], 'close'),
    valve('sd-tank', 9, 'Close the tank outlets XV-TKA / XV-TKB', ['TKA', 'TKB'], 'close'),
    valve('sd-fv092', 9, 'Close the FV-092 isolations HV-092A / HV-092B', ['FVIN', 'FVOUT'], 'close'),
    isolate('P1101', 'booster P-1101A', 9),
    isolate('P1102', 'top pumparound P-1102A', 10),
    isolate('P1103', 'kero pumparound P-1103A', 10),
    isolate('P1104', 'LGO pumparound P-1104A', 10),
    isolate('P1105', 'HGO pumparound P-1105A', 10),
    isolate('P1114', 'stabilizer reflux P-1114', 10),
    isolate('P1106', 'residue pump P-1106A', 11),
    isolate('P1107', 'kero product P-1107A', 11),
    isolate('P1112', 'LGO product P-1112A', 11),
    isolate('P1113', 'HGO product P-1113A', 11),
    isolate('P1110', 'stabilizer feed P-1110', 11),
    isolate('P1115', 'LPG pump P-1115', 11),
    isolate('P1122', 'tempered water P-1122', 11),
    inspect('sd-h1101', 11, 'Final walk-down H-1101: burners and pilots out, fuel gas isolated', 'H-1101'),
    inspect('sd-t1101', 11, 'Final walk-down T-1101: no leaks, levels low, unit under fuel-gas pressure', 'T-1101'),
  ],
};

export const DIFFICULTIES = {
  beginner: { label: 'Beginner', desc: 'Full instructions, highlighted equipment and a navigation marker' },
  intermediate: { label: 'Intermediate', desc: 'Procedure checklist, no navigation marker' },
  expert: { label: 'Expert', desc: 'Minimal guidance — read the P&ID, alarms, trends and the plant' },
};

/** Shared game state (procedure inspections, assigned tasks, reports, recommendations). */
export function ensureGp(S) {
  if (!S.gp) S.gp = { insp: {}, tasks: [], reports: [], recs: [], seq: 0 };
  return S.gp;
}

/** The field / engineer tasks of the running procedure and of the crew task list, with status. */
export function evalProcedure(S, CDU) {
  const gp = ensureGp(S);
  const pr = S.proc;
  const defs = pr ? GAME_PROCS[pr.id] || [] : [];
  const P = pr ? CDU.PROCS[pr.id] : null;
  const cur = pr ? (pr.complete != null ? Infinity : pr.i) : -1;
  const tasks = defs.map((t) => {
    let done = false;
    try { done = !!t.check(S); } catch { done = false; }
    const nextTarget = t.targets.find((k) => (t.kind === 'open' ? pctOf(S, k) < 95 : t.kind === 'close' ? pctOf(S, k) > 5 : !gp.insp[k])) || t.targets[0];
    return { ...t, done, available: t.step <= cur, nextTarget, stepText: P?.steps[t.step]?.[0] || '' };
  });
  // crew tasks assigned from the panel (auto-complete when the plant shows the result)
  const crew = gp.tasks.map((t) => {
    let done = !!t.done;
    if (!done && t.kind === 'open') done = pctOf(S, t.target) >= 95;
    if (!done && t.kind === 'close') done = pctOf(S, t.target) <= 5;
    if (!done && t.kind === 'inspect') done = (gp.insp[t.target] || -1) >= t.t;
    return { ...t, done, available: true, nextTarget: t.target, crew: true };
  });
  return { proc: pr, P, cur, tasks, crew, gp };
}

/** Installs the step gate and the game commands into the CDU runtime (called once by the bridge). */
export function installProcedures(CDU, { labelOf } = {}) {
  CDU.stepGate = (S, procId, i) => {
    const defs = GAME_PROCS[procId] || [];
    return defs.every((t) => !t.gate || t.step !== i || t.check(S));
  };
  /** Commands of type 'game' (come from any crew member through the normal command path). */
  CDU.gameCmd = (S, c) => {
    const gp = ensureGp(S);
    const who = String(c.by || c.src || 'CREW').slice(0, 40);
    const txt = (v) => String(v || '').slice(0, 200);
    switch (c.op) {
      case 'inspect': {
        if (!c.id) return;
        gp.insp[c.id] = S.t;
        CDU.log(S, 'FIELD', `Field inspection ${c.id} by ${who}: ${txt(c.note) || 'checked, no abnormality'}`);
        break;
      }
      case 'report': {
        gp.seq += 1;
        gp.reports.unshift({ id: gp.seq, t: S.t, by: who, tag: txt(c.tag), text: txt(c.text) });
        gp.reports.length = Math.min(gp.reports.length, 30);
        CDU.log(S, 'FIELD', `FIELD REPORT from ${who} — ${txt(c.tag)}: ${txt(c.text)}`);
        CDU.alert(S, 'report', txt(c.tag) || 'FIELD', `FIELD REPORT — ${txt(c.tag)}`, `${who}: ${txt(c.text)}`);
        break;
      }
      case 'assign': {
        if (!['open', 'close', 'inspect', 'check'].includes(c.kind)) return;
        gp.seq += 1;
        const label = labelOf ? labelOf(c.target) : c.target;
        gp.tasks.unshift({ id: gp.seq, t: S.t, by: who, to: txt(c.to) || 'FIELD', kind: c.kind, target: txt(c.target), text: txt(c.text) || `${c.kind.toUpperCase()} ${label}` });
        gp.tasks.length = Math.min(gp.tasks.length, 25);
        CDU.log(S, 'PANEL', `Task for ${txt(c.to) || 'field'} from ${who}: ${gp.tasks[0].text}`);
        break;
      }
      case 'confirm': {
        const t = gp.tasks.find((x) => x.id === c.id);
        if (!t || t.done) return;
        t.done = true; t.doneBy = who; t.doneT = S.t;
        CDU.log(S, 'FIELD', `Task done by ${who}: ${t.text}`);
        break;
      }
      case 'removeTask': {
        gp.tasks = gp.tasks.filter((x) => x.id !== c.id);
        break;
      }
      case 'rec': {
        gp.seq += 1;
        gp.recs.unshift({ id: gp.seq, t: S.t, by: who, text: txt(c.text) });
        gp.recs.length = Math.min(gp.recs.length, 20);
        CDU.log(S, 'ENGINEER', `Recommendation from ${who}: ${txt(c.text)}`);
        break;
      }
      default:
    }
  };
}
