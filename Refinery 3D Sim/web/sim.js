/**
 * CDU-101 Process Simulation Core (Educational / Game Model)
 *
 * Simplified lumped-parameter dynamic model of an atmospheric Crude Distillation
 * Unit (CDU) using representative operating bands (not a rigorous Aspen/HYSYS
 * tray-by-tray thermodynamic solver). Pure ES module with zero DOM dependencies.
 */

export const WORLD_HOURS_PER_SEC = 24 / 1200; // 24 simulated hours in 20 real minutes (0.02 h/s)

export const NOMINAL_CONTROLS = Object.freeze({
  feedValve: 67,      // FV-101 (%) -> ~120 m3/h crude charge
  fuelValve: 62,      // FV-102 (%) -> ~360 degC furnace COT
  refluxValve: 55,    // FV-103 (%) -> ~115 degC column top temp
  bottomsValve: 52,   // LV-101 (%) -> ~50% bottoms level
  flareValve: 0,      // PV-101 (%) -> manual blowdown to FL-101
  condenserFan: 70,   // E-102 (%)  -> overhead fin-fan air cooler speed
});

export const NOMINAL_PVS = Object.freeze({
  feedFlow: 120.0,        // FI-101 (m3/h)
  preheatTemp: 220.0,     // TI-100 (degC)
  cot: 360.0,             // TI-101 (degC) - Furnace Coil Outlet Temperature
  tubeSkinTemp: 415.0,    // TI-101S (degC) - Furnace Radiant Tube Skin
  topTemp: 115.0,         // TI-102 (degC) - Column Overhead Vapor Temp
  colPressure: 1.20,      // PI-101 (barg) - Column Overhead Pressure
  colDeltaP: 0.35,        // PDI-101 (bar) - Tray Differential Pressure
  bottomsLevel: 50.0,     // LI-101 (%)    - Column Bottoms Level
  refluxDrumLevel: 50.0,  // LI-102 (%)    - Overhead Reflux Drum Level
  flareLoad: 0.2,         // FI-109 (t/h)  - Flare Gas Header Rate (0.2 pilot)
  fanRpmPct: 70.0,        // E-102 actual fan speed (%)
  psvLift: 0.0,           // 0..1 PSV-101 lift fraction
});

export const EQUIPMENT_META = Object.freeze({
  'P-101': {
    id: 'P-101',
    name: 'Crude Charge Pumps (P-101A/B)',
    role: 'Centrifugal feed pump pair (duty/standby) delivering crude from the tank farm. Each pump has suction & discharge block valves and a local START/STOP station; the common discharge goes through control valve FV-101 and flow meter FT-101.',
    tags: ['FI-101', 'FV-101'],
  },
  'E-101': {
    id: 'E-101',
    name: 'Crude Preheat Exchanger Train (E-101)',
    role: 'Shell-and-tube heat recovery network warming cold crude from 40 °C to ~220 °C.',
    tags: ['TI-100'],
  },
  'F-101': {
    id: 'F-101',
    name: 'Fired Crude Heater (F-101)',
    role: 'Gas-fired box furnace heating crude to 360 °C Coil Outlet Temperature (COT).',
    tags: ['TI-101', 'TI-101S', 'FV-102'],
  },
  'C-101': {
    id: 'C-101',
    name: 'Atmospheric Distillation Column (C-101)',
    role: '36-tray fractionation tower separating naphtha, kerosene, diesel, and atmospheric residue.',
    tags: ['PI-101', 'TI-102', 'PDI-101', 'LI-101'],
  },
  'E-102': {
    id: 'E-102',
    name: 'Overhead Fin-Fan Air Condenser (E-102)',
    role: 'Forced-draft air cooler condensing overhead naphtha vapor and controlling tower pressure.',
    tags: ['PI-101', 'E-102'],
  },
  'V-101': {
    id: 'V-101',
    name: 'Overhead Reflux Drum (V-101)',
    role: 'Horizontal accumulator feeding reflux pump back to C-101 top trays and net naphtha draw.',
    tags: ['LI-102', 'FV-103'],
  },
  'FL-101': {
    id: 'FL-101',
    name: 'Elevated Flare Stack (FL-101)',
    role: 'Safe hydrocarbon relief combustion system for PV-101 blowdown and PSV-101 overpressure.',
    tags: ['PV-101', 'PSV-101'],
  },
  'CR-101': {
    id: 'CR-101',
    name: 'Blast-Resistant Control Room (CR-101)',
    role: 'Enterable walk-in Control Room with open front doorway leading to the 3-screen DCS-01 computer desk.',
    tags: ['DCS', 'ESD', 'ROOM'],
  },
  'MCC-101': {
    id: 'MCC-101',
    name: 'Electrical Substation & MCC Room (MCC-101)',
    role: 'Enterable motor control center housing live breakers for P-101A/B crude pumps and E-102 condenser fans. Walk inside and press E to reset tripped breakers.',
    tags: ['MCC', 'POWER', 'ROOM'],
  },
  'LAB-101': {
    id: 'LAB-101',
    name: 'Quality Control Lab & HSE Office (LAB-101)',
    role: 'Enterable refinery lab and permit-to-work office monitoring ASTM distillation cut quality, crude slate, and site safety.',
    tags: ['LAB', 'QC', 'ROOM'],
  },
  'T-101': {
    id: 'T-101',
    name: 'Crude Tank Farm (T-101A/B)',
    role: 'Fixed-roof atmospheric crude storage tanks inside a concrete containment bund supplying raw crude to P-101A/B.',
    tags: ['TANK', 'FEED'],
  },
  'E-103': {
    id: 'E-103',
    name: 'Column Reboiler (E-103)',
    role: 'Kettle reboiler heated by LP steam from the utility area. Boils column bottoms liquid and returns vapour to the bottom of C-101.',
    tags: ['LP STEAM', 'LI-101'],
  },
  'E-104': {
    id: 'E-104',
    name: 'Residue Cooler (E-104)',
    role: 'Water-cooled shell-and-tube cooler for atmospheric residue, supplied with cooling water from CT-101.',
    tags: ['CW', 'LV-101'],
  },
  'P-102': {
    id: 'P-102',
    name: 'Reflux / Naphtha Pump (P-102)',
    role: 'Takes condensed naphtha from reflux drum V-101: part returns to the column top as reflux (FV-103), the rest goes to storage.',
    tags: ['FV-103', 'LI-102'],
  },
  'CT-101': {
    id: 'CT-101',
    name: 'Cooling Tower (CT-101)',
    role: 'Induced-draft cooling tower in the utility area. Circulates cooling water through CW pumps P-401A/B to process coolers.',
    tags: ['UTILITY', 'CW'],
  },
  'B-101': {
    id: 'B-101',
    name: 'Package Steam Boiler (B-101)',
    role: 'Fire-tube boiler in the utility area generating LP steam for the column reboiler E-103. Condensate returns to deaerator D-401.',
    tags: ['UTILITY', 'STEAM'],
  },
  'DCS-01': {
    id: 'DCS-01',
    name: 'Control Room DCS Computer (DCS-01)',
    role: '3-monitor Distributed Control System workstation inside CR-101. Click or press E nearby (or Tab anytime) to operate all valves, pumps, trends, alarms, and ESD.',
    tags: ['DCS', 'COMPUTER', 'ESD'],
  },
  'OP-01': {
    id: 'OP-01',
    name: 'Field Process Engineer (OP-01)',
    role: 'On-site refinery operator wearing FR coveralls & PPE. Control with W/A/S/D + mouse drag, click ground to walk, or click equipment to inspect/operate.',
    tags: ['WASD', 'PPE', 'FIELD'],
  },
});

export const SCENARIOS = Object.freeze({
  live_plant: {
    id: 'live_plant',
    title: 'Live Refinery Shift (Unexpected Upsets)',
    subtitle: '24h Earth cycle in 20 min · Unannounced real-life plant upsets',
    durationSec: 0,
    randomFaultsEnabled: true,
    briefing:
      'Welcome to a live 24-hour refinery shift compressed into 20 real-time minutes (starting 08:00). Unexpected real-life problems — pump trips, condenser trips, heavy crude slugs, fuel gas pressure swings, and exchanger fouling — will strike unannounced. Work solo or invite a teammate in Co-op!',
    objectives: [
      'Patrol the plant with OP-01 (WASD + mouse) and enter CR-101, MCC-101, or LAB-101',
      'Catch unexpected upsets via alarms, P&ID trends, and field breakers across day & night',
    ],
    events: [],
  },
  free_ops: {
    id: 'free_ops',
    title: 'Normal Shift (Sandbox)',
    subtitle: 'Steady-state CDU operation with manual fault injection',
    durationSec: 0, // 0 = endless sandbox
    randomFaultsEnabled: false,
    briefing:
      'CDU-101 is lined out at normal throughput (120 m³/h, COT 360 °C, 1.20 barg). Experiment with control valves, inspect equipment in 3D, or inject plant faults from the DCS Computer.',
    objectives: [
      'Explore 3D unit layout & DCS controls',
      'Inject faults or toggle Unexpected Upsets inside the DCS Computer',
    ],
    events: [],
  },
  condenser_trip: {
    id: 'condenser_trip',
    title: 'Scenario 1: Condenser Fan Trip',
    subtitle: 'E-102 main air-cooler bank trips at t = 5 s',
    durationSec: 150,
    briefing:
      'At t = 5 s, an electrical breaker trips the E-102 overhead fin-fan bank, cutting condensing capacity. Tower pressure PI-101 will surge toward PSV lift (2.00 barg) unless you act.',
    objectives: [
      'Cut furnace fuel FV-102 & trim feed FV-101 to reduce vapor boilup',
      'Use PV-101 flare valve cautiously if PI-101 approaches 1.90 barg',
      'Engage the E-102 Backup Fan Motor and stabilize pressure below 1.65 barg',
    ],
    events: [
      { time: 5, type: 'trip_condenser', message: 'UPSET: E-102 main fin-fan breaker tripped!' },
    ],
  },
  pump_trip: {
    id: 'pump_trip',
    name: 'Scenario 2',
    title: 'Scenario 2: Crude Charge Pump Trip',
    subtitle: 'P-101A mechanical seal fails at t = 5 s',
    durationSec: 150,
    briefing:
      'At t = 5 s, primary crude charge pump P-101A trips on high seal vibration. With feed collapsing while F-101 is still firing, furnace COT and tube skin temperatures will spike dangerously.',
    objectives: [
      'Cut furnace fuel FV-102 immediately to protect F-101 tubes (< 405 °C COT)',
      'Start standby pump P-101B from the Field Equipment panel',
      'Rebalance bottoms draw LV-101 and restore steady charge',
    ],
    events: [
      { time: 5, type: 'trip_pump', message: 'UPSET: P-101A tripped on mechanical seal failure!' },
    ],
  },
  heavy_crude: {
    id: 'heavy_crude',
    title: 'Scenario 3: Heavy Crude & Flooding',
    subtitle: 'Tank switch sends heavy crude surge at t = 5 s',
    durationSec: 150,
    briefing:
      'At t = 5 s, an unscheduled tank switch delivers heavier, higher-viscosity crude at elevated charge rate. Tray ΔP (PDI-101) will climb toward severe flooding (0.85 bar) and bottoms level LI-101 will swell.',
    objectives: [
      'Trim crude feed FV-101 and overhead reflux FV-103 to unload trays',
      'Open bottoms draw LV-101 to control rising LI-101 level (< 75%)',
      'Hold PDI-101 below 0.60 bar and maintain on-spec cuts',
    ],
    events: [
      { time: 5, type: 'heavy_crude', message: 'UPSET: Heavy crude slate & feed surge entering battery limits!' },
    ],
  },
  shift_exam: {
    id: 'shift_exam',
    title: 'Scenario 4: 4-Min Shift Exam',
    subtitle: 'Multi-upset board operator evaluation (240 s)',
    durationSec: 240,
    briefing:
      'Complete a 4-minute graded shift on CDU-101. Expect two unannounced upsets during your watch. Keep safety trips clear, minimize flaring, and protect product spec.',
    objectives: [
      'Survive all 240 s without a unit trip or unnecessary ESD',
      'Maintain Safety, Spec Quality, Throughput, and Low Flaring (>= 75 score)',
    ],
    events: [
      { time: 20, type: 'trip_condenser', message: 'UPSET: E-102 main fin-fan breaker tripped!' },
      { time: 125, type: 'trip_pump', message: 'UPSET: P-101A tripped on high motor current!' },
    ],
  },
});

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

const RANDOM_FAULT_POOL = [
  'trip_pump',
  'trip_condenser',
  'heavy_crude',
  'fuel_regulator_surge',
  'exchanger_fouling',
];

export function createSimulation(scenarioId = 'live_plant') {
  const scenario = SCENARIOS[scenarioId] || SCENARIOS.free_ops;
  const randomOn = Boolean(scenario.randomFaultsEnabled);
  return {
    scenarioId: scenario.id,
    time: 0,
    worldTimeHours: 8.0, // Starts at 08:00 morning daylight; 24h per 20 real min
    dayCount: 1,
    randomFaultsEnabled: randomOn,
    nextFaultTimer: randomOn ? 28.0 : 45.0,
    lastRandomFault: null,
    outcome: 'running', // 'running' | 'completed' | 'safe_esd' | 'trip_failure'
    outcomeReason: '',
    controls: { ...NOMINAL_CONTROLS },
    pvs: { ...NOMINAL_PVS },
    equipment: {
      pumpARunning: true,
      pumpBRunning: false,
      pumpARepairTimer: 0,
      condenserTripped: false,
      standbyFanReady: false,
      fanSpinupTimer: 0,
      esdActive: false,
      crudeHeaviness: 1.0,
      feedSurgeFactor: 1.0,
      heavyCrudeTimer: 0,
      preheatEff: 1.0,
      foulingTimer: 0,
    },
    triggeredEventIndices: new Set(),
    alarms: [],       // active & unacked alarms: { id, tag, severity, message, active, acked, time }
    alarmMap: {},     // id -> alarm object
    eventLog: [
      { time: 0, level: 'info', message: `Shift started: ${scenario.title}` },
    ],
    metrics: {
      specQuality: 100,
      throughputBph: NOMINAL_PVS.feedFlow * 6.2898,
      safetyScore: 100,
      flarePenalty: 0,
      shiftScore: 100,
      alarmSeconds: 0,
      psvLiftSeconds: 0,
      totalFlareTons: 0,
      samples: 0,
      specAccum: 0,
      throughputAccum: 0,
    },
  };
}

export function resetSimulation(state, scenarioId) {
  const next = createSimulation(scenarioId ?? state.scenarioId);
  Object.assign(state, next);
  return state;
}

export function jumpWorldTime(state, deltaHours) {
  const raw = state.worldTimeHours + Number(deltaHours || 0);
  const wraps = Math.floor(raw / 24);
  state.dayCount = Math.max(1, state.dayCount + wraps);
  state.worldTimeHours = ((raw % 24) + 24) % 24;
  return state.worldTimeHours;
}

export function setRandomFaults(state, enabled) {
  state.randomFaultsEnabled = Boolean(enabled);
  if (state.randomFaultsEnabled && state.nextFaultTimer <= 0) {
    state.nextFaultTimer = 30.0;
  }
  addEvent(
    state,
    'info',
    `Unexpected Upsets ${state.randomFaultsEnabled ? 'ENABLED' : 'PAUSED'} by operator.`
  );
  return state.randomFaultsEnabled;
}

export function exportSnapshot(state) {
  return {
    scenarioId: state.scenarioId,
    time: state.time,
    worldTimeHours: state.worldTimeHours,
    dayCount: state.dayCount,
    randomFaultsEnabled: state.randomFaultsEnabled,
    nextFaultTimer: state.nextFaultTimer,
    lastRandomFault: state.lastRandomFault,
    outcome: state.outcome,
    outcomeReason: state.outcomeReason,
    controls: { ...state.controls },
    pvs: { ...state.pvs },
    equipment: { ...state.equipment },
    alarms: state.alarms.map((a) => ({ ...a })),
    eventLog: state.eventLog.slice(0, 24).map((e) => ({ ...e })),
    metrics: { ...state.metrics },
  };
}

export function applySnapshot(state, snap) {
  if (!snap || typeof snap !== 'object') return false;
  state.scenarioId = snap.scenarioId ?? state.scenarioId;
  state.time = Number(snap.time ?? state.time);
  state.worldTimeHours = Number(snap.worldTimeHours ?? state.worldTimeHours);
  state.dayCount = Number(snap.dayCount ?? state.dayCount);
  state.randomFaultsEnabled = Boolean(snap.randomFaultsEnabled);
  state.nextFaultTimer = Number(snap.nextFaultTimer ?? state.nextFaultTimer);
  state.lastRandomFault = snap.lastRandomFault ?? null;
  state.outcome = snap.outcome ?? 'running';
  state.outcomeReason = snap.outcomeReason ?? '';
  if (snap.controls) Object.assign(state.controls, snap.controls);
  if (snap.pvs) Object.assign(state.pvs, snap.pvs);
  if (snap.equipment) Object.assign(state.equipment, snap.equipment);
  if (Array.isArray(snap.alarms)) {
    state.alarms = snap.alarms.map((a) => ({ ...a }));
    state.alarmMap = Object.fromEntries(state.alarms.map((a) => [a.id, a]));
  }
  if (Array.isArray(snap.eventLog)) state.eventLog = snap.eventLog.map((e) => ({ ...e }));
  if (snap.metrics) Object.assign(state.metrics, snap.metrics);
  return true;
}

function addEvent(state, level, message) {
  state.eventLog.unshift({
    time: Number(state.time.toFixed(1)),
    level,
    message,
  });
  if (state.eventLog.length > 60) {
    state.eventLog.length = 60;
  }
}

export function applyControl(state, key, value) {
  if (state.outcome !== 'running' || state.equipment.esdActive) return false;
  if (!(key in state.controls)) return false;
  const num = Number(value);
  if (!Number.isFinite(num)) return false;
  state.controls[key] = clamp(num, 0, 100);
  return true;
}

export function triggerFault(state, faultId) {
  if (state.outcome !== 'running') return false;
  const eq = state.equipment;
  if (faultId === 'trip_pump') {
    if (!eq.pumpARunning && eq.pumpBRunning) {
      eq.pumpBRunning = false;
      addEvent(state, 'crit', 'FAULT: Standby pump P-101B tripped!');
    } else if (eq.pumpARunning) {
      eq.pumpARunning = false;
      eq.pumpARepairTimer = 40.0;
      addEvent(state, 'crit', 'FAULT: Crude charge pump P-101A tripped!');
    }
    return true;
  }
  if (faultId === 'trip_condenser') {
    eq.condenserTripped = true;
    eq.standbyFanReady = false;
    eq.fanSpinupTimer = 0;
    addEvent(state, 'crit', 'FAULT: Overhead condenser E-102 main fan bank tripped!');
    return true;
  }
  if (faultId === 'heavy_crude') {
    eq.crudeHeaviness = 1.55;
    eq.feedSurgeFactor = 1.30;
    eq.heavyCrudeTimer = state.randomFaultsEnabled ? 65.0 : 0;
    addEvent(state, 'warn', 'FAULT: Heavy crude slate & feed surge entered CDU-101!');
    return true;
  }
  if (faultId === 'fuel_regulator_surge') {
    state.controls.fuelValve = clamp(state.controls.fuelValve + 20, 0, 95);
    addEvent(state, 'crit', 'FAULT: Fuel gas header pressure surge drove FV-102 open!');
    return true;
  }
  if (faultId === 'exchanger_fouling') {
    eq.preheatEff = 0.68;
    eq.foulingTimer = 65.0;
    addEvent(state, 'warn', 'FAULT: E-101 preheat exchanger fouling reduced heat recovery (TI-100 dropping)!');
    return true;
  }
  return false;
}

export function startStandbyPump(state) {
  if (state.outcome !== 'running' || state.equipment.esdActive) return false;
  if (state.equipment.pumpBRunning) return false;
  state.equipment.pumpBRunning = true;
  addEvent(state, 'ok', 'ACTION: Standby crude pump P-101B started.');
  return true;
}

/**
 * Local Control Station (LCS) start for a crude charge pump.
 * @param {'A'|'B'} pumpId
 */
export function startPump(state, pumpId) {
  if (state.outcome !== 'running' || state.equipment.esdActive) return false;
  const eq = state.equipment;
  if (pumpId === 'A') {
    if (eq.pumpARunning) return false;
    if (eq.pumpARepairTimer > 0) {
      addEvent(state, 'warn', `P-101A start blocked: seal repair in progress (${Math.ceil(eq.pumpARepairTimer)} s).`);
      return false;
    }
    eq.pumpARunning = true;
    addEvent(state, 'ok', 'ACTION: P-101A started from local control station.');
    return true;
  }
  if (pumpId === 'B') {
    if (eq.pumpBRunning) return false;
    eq.pumpBRunning = true;
    addEvent(state, 'ok', 'ACTION: P-101B started from local control station.');
    return true;
  }
  return false;
}

/**
 * Local Control Station (LCS) stop for a crude charge pump.
 * @param {'A'|'B'} pumpId
 */
export function stopPump(state, pumpId) {
  if (state.outcome !== 'running') return false;
  const eq = state.equipment;
  if (pumpId === 'A' && eq.pumpARunning) {
    eq.pumpARunning = false;
    addEvent(state, 'warn', 'ACTION: P-101A stopped from local control station.');
    return true;
  }
  if (pumpId === 'B' && eq.pumpBRunning) {
    eq.pumpBRunning = false;
    addEvent(state, 'warn', 'ACTION: P-101B stopped from local control station.');
    return true;
  }
  return false;
}

export function resetStandbyFan(state) {
  if (state.outcome !== 'running' || state.equipment.esdActive) return false;
  if (!state.equipment.condenserTripped || state.equipment.standbyFanReady) return false;
  state.equipment.standbyFanReady = true;
  state.equipment.fanSpinupTimer = 6.0; // 6 s spin-up ramp
  addEvent(state, 'ok', 'ACTION: E-102 backup fan motor engaged (6 s spin-up).');
  return true;
}

export function triggerESD(state) {
  if (state.outcome !== 'running') return false;
  state.equipment.esdActive = true;
  state.equipment.pumpARunning = false;
  state.equipment.pumpBRunning = false;
  state.controls.feedValve = 0;
  state.controls.fuelValve = 0;
  state.controls.flareValve = 85;
  state.controls.refluxValve = 0;
  state.controls.bottomsValve = 15;
  addEvent(state, 'crit', 'ESD ACTIVATED: Feed & fuel isolated; unit depressurizing to FL-101.');
  return true;
}

export function acknowledgeAlarms(state) {
  for (const alarm of state.alarms) {
    alarm.acked = true;
  }
  // Remove cleared + acked alarms
  state.alarms = state.alarms.filter((a) => a.active);
  state.alarmMap = Object.fromEntries(state.alarms.map((a) => [a.id, a]));
}

function setAlarmState(state, id, tag, severity, message, isActive) {
  const existing = state.alarmMap[id];
  if (isActive) {
    if (!existing) {
      const alarm = {
        id,
        tag,
        severity,
        message,
        active: true,
        acked: false,
        time: Number(state.time.toFixed(1)),
      };
      state.alarms.unshift(alarm);
      state.alarmMap[id] = alarm;
      addEvent(state, severity === 'CRIT' ? 'crit' : 'warn', `ALARM [${tag}]: ${message}`);
    } else {
      existing.active = true;
      if (existing.severity !== severity) {
        existing.severity = severity;
        existing.message = message;
        existing.acked = false;
      }
    }
  } else if (existing && existing.active) {
    existing.active = false;
    if (existing.acked) {
      state.alarms = state.alarms.filter((a) => a.id !== id);
      delete state.alarmMap[id];
    }
  }
}

function updateAlarmsAndTrips(state) {
  const pv = state.pvs;

  setAlarmState(state, 'COT_HI', 'TI-101', pv.cot >= 395 ? 'CRIT' : 'WARN',
    `Furnace COT High (${pv.cot.toFixed(1)} °C)`, pv.cot >= 385);
  setAlarmState(state, 'COT_LO', 'TI-101', 'WARN',
    `Furnace COT Low (${pv.cot.toFixed(1)} °C)`, pv.cot <= 330 && !state.equipment.esdActive);
  setAlarmState(state, 'SKIN_HI', 'TI-101S', pv.tubeSkinTemp >= 500 ? 'CRIT' : 'WARN',
    `Tube Skin Overheat (${pv.tubeSkinTemp.toFixed(1)} °C)`, pv.tubeSkinTemp >= 475);
  setAlarmState(state, 'PRES_HI', 'PI-101', pv.colPressure >= 1.95 ? 'CRIT' : 'WARN',
    `Column Pressure High (${pv.colPressure.toFixed(2)} barg)`, pv.colPressure >= 1.75);
  setAlarmState(state, 'PSV_LIFT', 'PSV-101', 'CRIT',
    `PSV-101 Lifted! Venting to Flare (${pv.colPressure.toFixed(2)} barg)`, pv.psvLift > 0.01);
  setAlarmState(state, 'PRES_LO', 'PI-101', 'WARN',
    `Column Vacuum Risk (${pv.colPressure.toFixed(2)} barg)`, pv.colPressure <= 0.45 && !state.equipment.esdActive);
  setAlarmState(state, 'FLOOD_HI', 'PDI-101', pv.colDeltaP >= 0.75 ? 'CRIT' : 'WARN',
    `Column Flooding ΔP High (${pv.colDeltaP.toFixed(2)} bar)`, pv.colDeltaP >= 0.65);
  setAlarmState(state, 'TOP_HI', 'TI-102', 'WARN',
    `Column Top Temp High (${pv.topTemp.toFixed(1)} °C)`, pv.topTemp >= 135);
  setAlarmState(state, 'TOP_LO', 'TI-102', 'WARN',
    `Column Top Temp Low (${pv.topTemp.toFixed(1)} °C)`, pv.topTemp <= 95 && !state.equipment.esdActive);
  setAlarmState(state, 'LVL_HI', 'LI-101', pv.bottomsLevel >= 82 ? 'CRIT' : 'WARN',
    `Bottoms Level High (${pv.bottomsLevel.toFixed(1)} %)`, pv.bottomsLevel >= 75);
  setAlarmState(state, 'LVL_LO', 'LI-101', pv.bottomsLevel <= 18 ? 'CRIT' : 'WARN',
    `Bottoms Level Low (${pv.bottomsLevel.toFixed(1)} %)`, pv.bottomsLevel <= 25 && !state.equipment.esdActive);
  setAlarmState(state, 'FEED_LO', 'FI-101', 'CRIT',
    `Crude Charge Flow Low (${pv.feedFlow.toFixed(1)} m³/h)`, pv.feedFlow <= 60 && !state.equipment.esdActive);

  // Catastrophic / safety trip limits (not triggered during clean ESD depressurization)
  if (!state.equipment.esdActive) {
    if (pv.cot >= 405 || pv.tubeSkinTemp >= 520) {
      state.outcome = 'trip_failure';
      state.outcomeReason = `Furnace F-101 Tube Rupture Trip! COT reached ${pv.cot.toFixed(1)} °C (skin ${pv.tubeSkinTemp.toFixed(1)} °C).`;
      addEvent(state, 'crit', `UNIT TRIP: ${state.outcomeReason}`);
    } else if (pv.colPressure >= 2.40) {
      state.outcome = 'trip_failure';
      state.outcomeReason = `Column C-101 Overpressure Trip! Overhead pressure reached ${pv.colPressure.toFixed(2)} barg.`;
      addEvent(state, 'crit', `UNIT TRIP: ${state.outcomeReason}`);
    } else if (pv.colDeltaP >= 0.85) {
      state.outcome = 'trip_failure';
      state.outcomeReason = `Severe Column Flooding Trip! Tray ΔP reached ${pv.colDeltaP.toFixed(2)} bar.`;
      addEvent(state, 'crit', `UNIT TRIP: ${state.outcomeReason}`);
    } else if (pv.bottomsLevel >= 88) {
      state.outcome = 'trip_failure';
      state.outcomeReason = `Flash-Zone High-High Flood Trip! Bottoms level reached ${pv.bottomsLevel.toFixed(1)}%.`;
      addEvent(state, 'crit', `UNIT TRIP: ${state.outcomeReason}`);
    } else if (pv.bottomsLevel <= 12) {
      state.outcome = 'trip_failure';
      state.outcomeReason = `Bottoms Pump Cavitation Trip! Bottoms level dropped to ${pv.bottomsLevel.toFixed(1)}%.`;
      addEvent(state, 'crit', `UNIT TRIP: ${state.outcomeReason}`);
    }
  } else {
    // ESD finishes safely once pressure is depressurized and heater cooled
    if (pv.colPressure <= 0.45 && pv.cot <= 285) {
      state.outcome = 'safe_esd';
      state.outcomeReason = 'Unit safely depressurized and cooled under Emergency Shutdown (ESD).';
      addEvent(state, 'ok', state.outcomeReason);
    }
  }
}

function stepSubstep(state, dt) {
  const c = state.controls;
  const pv = state.pvs;
  const eq = state.equipment;

  // Spin-up timer for E-102 backup fan
  let fanCap = c.condenserFan;
  if (eq.condenserTripped) {
    if (eq.standbyFanReady) {
      if (eq.fanSpinupTimer > 0) {
        eq.fanSpinupTimer = Math.max(0, eq.fanSpinupTimer - dt);
        const progress = 1.0 - eq.fanSpinupTimer / 6.0;
        fanCap = Math.min(c.condenserFan, 14 + (c.condenserFan - 14) * progress);
      } else {
        eq.condenserTripped = false;
        eq.standbyFanReady = false;
      }
    } else {
      fanCap = Math.min(c.condenserFan, 14);
    }
  }
  pv.fanRpmPct += ((fanCap - pv.fanRpmPct) / 1.5) * dt;

  // Maintenance auto-recovery timers for long shifts
  if (!eq.pumpARunning && eq.pumpBRunning && eq.pumpARepairTimer > 0) {
    eq.pumpARepairTimer = Math.max(0, eq.pumpARepairTimer - dt);
    if (eq.pumpARepairTimer === 0) {
      eq.pumpARunning = true;
      addEvent(state, 'ok', 'MAINT: P-101A mechanical seal repaired and returned to service.');
    }
  }
  if (eq.heavyCrudeTimer > 0) {
    eq.heavyCrudeTimer = Math.max(0, eq.heavyCrudeTimer - dt);
    if (eq.heavyCrudeTimer === 0) {
      eq.crudeHeaviness = 1.0;
      eq.feedSurgeFactor = 1.0;
      addEvent(state, 'ok', 'MAINT: Heavy crude slug cleared; feed slate normalized.');
    }
  }
  if (eq.foulingTimer > 0) {
    eq.foulingTimer = Math.max(0, eq.foulingTimer - dt);
    if (eq.foulingTimer === 0) {
      eq.preheatEff = 1.0;
      addEvent(state, 'ok', 'MAINT: E-101 online backwash restored preheat efficiency.');
    }
  }

  // Crude charge flow (FI-101)
  const anyPump = eq.pumpARunning || eq.pumpBRunning;
  const feedTarget = anyPump
    ? 120.0 * (c.feedValve / 67.0) * eq.feedSurgeFactor
    : 0.0;
  pv.feedFlow += ((feedTarget - pv.feedFlow) / 3.2) * dt;

  // Preheat exchanger train (TI-100)
  const preheatTarget = 40.0 + 180.0 * eq.preheatEff * (0.4 + 0.6 * Math.min(pv.feedFlow / 120.0, 1.3));
  pv.preheatTemp += ((preheatTarget - pv.preheatTemp) / 8.0) * dt;

  // Fired heater COT (TI-101) & tube skin (TI-101S)
  // Low feed with sustained firing increases heat per unit mass and spikes COT
  const massFactor = Math.max(pv.feedFlow / 120.0, 0.34);
  const fuelRatio = c.fuelValve / 62.0;
  const cotTarget = pv.preheatTemp + 140.0 * (fuelRatio / massFactor);
  pv.cot += ((cotTarget - pv.cot) / 14.0) * dt;

  const skinDelta = 55.0 * fuelRatio * Math.pow(120.0 / Math.max(pv.feedFlow, 28.0), 0.45);
  const skinTarget = pv.cot + skinDelta;
  pv.tubeSkinTemp += ((skinTarget - pv.tubeSkinTemp) / 8.0) * dt;

  // Condenser cooling capacity (normalized 1.0 at 70% fan)
  const condenserCooling = 0.2 + 0.8 * (pv.fanRpmPct / 70.0);

  // Column vapor boilup (normalized 1.0 at nominal)
  const vaporBoilup =
    (Math.max(pv.feedFlow, 4.0) / 120.0) *
    Math.max(0.08, (pv.cot - 200.0) / 160.0) *
    (1.0 - 0.12 * (eq.crudeHeaviness - 1.0));

  // Column pressure (PI-101)
  const vaporGen = vaporBoilup;
  const condRate = condenserCooling * Math.pow(Math.max(pv.colPressure, 0.05) / 1.20, 0.70);
  const ventRate = (c.flareValve / 100.0) * 1.40 * (pv.colPressure / 1.20);
  pv.psvLift = pv.colPressure > 2.00 ? clamp((pv.colPressure - 2.00) / 0.25, 0, 1) : 0;
  const psvRate = pv.psvLift * 0.72 * (pv.colPressure / 2.00);
  const dPdt = (vaporGen - condRate - ventRate - psvRate) / 14.0;
  pv.colPressure = clamp(pv.colPressure + dPdt * dt, 0.05, 3.0);

  // Column top temp (TI-102)
  const topTarget =
    115.0 +
    38.0 * (vaporBoilup - 1.0) -
    28.0 * (c.refluxValve / 55.0 - 1.0) -
    14.0 * (condenserCooling - 1.0) +
    12.0 * (pv.colPressure - 1.20);
  pv.topTemp += ((topTarget - pv.topTemp) / 7.5) * dt;

  // Tray differential pressure / flooding index (PDI-101)
  const liquidTraffic = (c.refluxValve / 55.0) * 0.45 + (pv.feedFlow / 120.0) * 0.55;
  const deltaPTarget =
    0.35 *
    (0.55 * Math.pow(Math.max(vaporBoilup, 0), 1.25) +
      0.45 * Math.pow(Math.max(liquidTraffic, 0), 1.25)) *
    eq.crudeHeaviness;
  pv.colDeltaP += ((deltaPTarget - pv.colDeltaP) / 6.0) * dt;

  // Bottoms level (LI-101)
  const resFrac = clamp(
    0.42 * eq.crudeHeaviness * (1.0 - 0.15 * ((pv.cot - 360.0) / 50.0)),
    0.15,
    0.82
  );
  const btmIn = pv.feedFlow * resFrac; // 50.4 m3/h nominal
  const btmHead = clamp(0.6 + 0.4 * (pv.bottomsLevel / 50.0), 0.2, 1.4);
  const btmOut = 50.4 * (c.bottomsValve / 52.0) * btmHead;
  pv.bottomsLevel = clamp(pv.bottomsLevel + ((btmIn - btmOut) / 3.2) * dt, 0, 100);

  // Reflux drum level (LI-102)
  const ohIn = 44.0 * Math.min(vaporBoilup, condenserCooling * 1.15);
  const ohHead = clamp(0.6 + 0.4 * (pv.refluxDrumLevel / 50.0), 0.2, 1.4);
  const ohOut = (24.0 * (c.refluxValve / 55.0) + (eq.esdActive ? 4.0 : 20.0)) * ohHead;
  pv.refluxDrumLevel = clamp(pv.refluxDrumLevel + ((ohIn - ohOut) / 2.8) * dt, 0, 100);

  // Flare load (t/h)
  pv.flareLoad = 0.2 + (ventRate + psvRate) * 18.0;

  // Metrics & KPI tracking
  const cotPenalty = Math.max(0, Math.abs(pv.cot - 360.0) - 8.0) * 1.4;
  const topPenalty = Math.max(0, Math.abs(pv.topTemp - 115.0) - 6.0) * 1.5;
  const presPenalty = Math.max(0, Math.abs(pv.colPressure - 1.20) - 0.20) * 28.0;
  const floodPenalty = Math.max(0, pv.colDeltaP - 0.55) * 80.0;
  const specNow = eq.esdActive
    ? 0
    : clamp(100 - (cotPenalty + topPenalty + presPenalty + floodPenalty), 0, 100);

  const bphNow = pv.feedFlow * 6.2898;
  const activeAlarmsCount = state.alarms.filter((a) => a.active).length;

  state.metrics.specQuality = specNow;
  state.metrics.throughputBph = bphNow;
  state.metrics.totalFlareTons += (pv.flareLoad / 3600.0) * dt;
  if (activeAlarmsCount > 0) state.metrics.alarmSeconds += dt;
  if (pv.psvLift > 0.01) state.metrics.psvLiftSeconds += dt;

  state.metrics.samples += 1;
  state.metrics.specAccum += specNow;
  state.metrics.throughputAccum += bphNow;

  const avgSpec = state.metrics.specAccum / state.metrics.samples;
  const avgThroughputRatio = clamp(
    state.metrics.throughputAccum / state.metrics.samples / (120 * 6.2898),
    0,
    1.15
  );
  const safetyScore = clamp(
    100 - state.metrics.alarmSeconds * 0.85 - state.metrics.psvLiftSeconds * 2.0,
    0,
    100
  );
  const flarePenalty = clamp((state.metrics.totalFlareTons - 0.05) * 45.0, 0, 100);
  state.metrics.safetyScore = safetyScore;
  state.metrics.flarePenalty = flarePenalty;
  state.metrics.shiftScore = Math.round(
    clamp(
      safetyScore * 0.4 +
        avgSpec * 0.3 +
        clamp(avgThroughputRatio * 100, 0, 100) * 0.2 +
        (100 - flarePenalty) * 0.1,
      0,
      100
    )
  );
}

export function stepSimulation(state, rawDt, rng = Math.random) {
  if (state.outcome !== 'running') return state;
  const dtTotal = clamp(Number(rawDt) || 0, 0, 0.5);
  if (dtTotal <= 0) return state;

  const substeps = Math.max(1, Math.ceil(dtTotal / 0.05));
  const subDt = dtTotal / substeps;

  const scenario = SCENARIOS[state.scenarioId] || SCENARIOS.free_ops;

  for (let i = 0; i < substeps; i++) {
    state.time += subDt;

    // 24-hour Earth cycle in 20 real minutes (0.02 sim hours / sec)
    const nextHours = state.worldTimeHours + WORLD_HOURS_PER_SEC * subDt;
    if (nextHours >= 24) {
      state.dayCount += Math.floor(nextHours / 24);
      state.worldTimeHours = nextHours % 24;
    } else {
      state.worldTimeHours = nextHours;
    }

    // Trigger scripted scenario events
    for (let idx = 0; idx < scenario.events.length; idx++) {
      if (!state.triggeredEventIndices.has(idx) && state.time >= scenario.events[idx].time) {
        state.triggeredEventIndices.add(idx);
        const ev = scenario.events[idx];
        triggerFault(state, ev.type);
        addEvent(state, 'crit', ev.message);
      }
    }

    // Unexpected Upset Director
    const eq = state.equipment;
    const majorActive =
      (!eq.pumpARunning && !eq.pumpBRunning) ||
      (eq.condenserTripped && !eq.standbyFanReady) ||
      eq.esdActive;
    if (state.randomFaultsEnabled && !majorActive) {
      state.nextFaultTimer -= subDt;
      if (state.nextFaultTimer <= 0) {
        const candidates = RANDOM_FAULT_POOL.filter((f) => f !== state.lastRandomFault);
        const pick = candidates[Math.floor(rng() * candidates.length) % candidates.length];
        state.lastRandomFault = pick;
        state.nextFaultTimer = 55.0 + rng() * 65.0;
        triggerFault(state, pick);
        addEvent(state, 'warn', `UNEXPECTED UPSET: ${pick.replaceAll('_', ' ')} detected — check DCS/field!`);
      }
    }

    stepSubstep(state, subDt);
    updateAlarmsAndTrips(state);
    if (state.outcome !== 'running') break;

    if (scenario.durationSec > 0 && state.time >= scenario.durationSec) {
      state.outcome = 'completed';
      state.outcomeReason = `Shift completed! Final Score: ${state.metrics.shiftScore}/100 (Safety ${Math.round(state.metrics.safetyScore)}%, Spec ${Math.round(state.metrics.specAccum / Math.max(1, state.metrics.samples))}%).`;
      addEvent(state, 'ok', state.outcomeReason);
      break;
    }
  }

  return state;
}
