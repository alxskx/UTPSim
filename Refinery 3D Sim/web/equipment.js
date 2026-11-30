/**
 * 3D plant equipment metadata, tagged to the CDU Unit 11 DCS simulator (web/dcs).
 * `dcsPage` opens that page of the DCS; `alarmPages` / `alarmTags` light the 3D tag red
 * when a matching CDU alarm is active.
 */
import { HEATER_TRANSFER } from './fieldwork.js';

/**
 * Pumps with field-operated suction (id + 'S') / discharge (id + 'D') block valves.
 * PUMP_LINEUPS: DCS motor key → duty pump tag. Both valves must be open before the DCS can start
 * it, and closing one while it runs trips it. P-6001 has its own line-up (tank, FV-092) in cdubridge.
 */
export const PUMP_LINEUPS = Object.freeze({
  P1106: 'P-1106A', P1105: 'P-1105A', P1104: 'P-1104A', P1103: 'P-1103A',
  P1102: 'P-1102A', P1107: 'P-1107A', P1112: 'P-1112A', P1113: 'P-1113A',
  P1101: 'P-1101A', P1118: 'P-1118', P1119: 'P-1119', P1122: 'P-1122',
  P1110: 'P-1110', P1114: 'P-1114', P1115: 'P-1115',
});
/** Standby / utility pumps: field valves only (P-401A/B cooling water: at least one must be lined up). */
export const SPARE_PUMPS = Object.freeze({
  P1106B: 'P-1106B', P1105B: 'P-1105B', P1104B: 'P-1104B', P1103B: 'P-1103B',
  P1102B: 'P-1102B', P1107B: 'P-1107B', P1112B: 'P-1112B', P1113B: 'P-1113B',
  P1101B: 'P-1101B', P401A: 'P-401A', P401B: 'P-401B',
});

export const FIELD_MOTORS =Object.freeze(['P6001', 'P1101', 'P1106', 'P1102', 'P1114', 'P1110', 'B1101', 'E1111']);

export const EQUIPMENT_META = Object.freeze({
  'TK-6001': {
    id: 'TK-6001', name: 'Crude Tankage (TK-6001A/B)',
    role: 'Fixed-roof crude storage inside a concrete bund. Feeds the crude charge pumps P-6001 (Bach Ho / Dubai blend set by HIC-002).',
    tags: ['HIC-002', 'FEED'], dcsPage: 'preheat', alarmTags: [],
  },
  'P-6001': {
    id: 'P-6001', name: 'Crude Charge Pumps (P-6001A/B)',
    role: 'Duty/standby crude charge pumps from tankage. Each has suction & discharge block valves, a check valve and a local START/STOP station. Discharge goes through FV-092 (PIC-011) and FT-069 to the preheat train.',
    tags: ['P-6001', 'PIC-011', 'FIC-069'], dcsPage: 'preheat', alarmTags: ['P-6001', 'PIC-011', 'FIC-069'],
  },
  'E-1101': {
    id: 'E-1101', name: 'Preheat Structure (E-1101…E-1109, E-1134)',
    role: '3-level preheat structure: grade = cold train E-1101…E-1104 (2 branches, TDIC-007), level 1 = hot train E-1105…E-1108, level 2 = E-1109 / E-1134 (TDIC-015). Stairs on the south face.',
    tags: ['TDIC-007', 'TDIC-015'], dcsPage: 'preheat', alarmTags: ['TDIC-007', 'TDIC-015', 'TI-DES'],
  },
  'D-1101': {
    id: 'D-1101', name: 'Desalters (A-1101-D-01 / D-02)',
    role: 'Two-stage electrostatic desalters with mixing valves PDV-503/506, transformers TR-01/02, recycle water P-1118 and wash water P-1119. Pressure PIC-011, interfaces LIC-003 / LIC-006.',
    tags: ['PIC-011', 'LIC-003', 'LIC-006', 'HS-001'], dcsPage: 'preheat', alarmTags: ['PIC-011', 'LIC-003', 'LIC-006', 'AI-SALT', 'AI-BSW', 'TR-01/02', 'HS-001', 'UX-001', 'PSV-005', 'PDIC-506'],
  },
  'P-1101': {
    id: 'P-1101', name: 'Crude Booster Pumps (P-1101A/B)',
    role: 'Pump desalted crude from D-02 up to the hot preheat train on level 1 of the preheat structure.',
    tags: ['P-1101', 'FIC-069'], dcsPage: 'preheat', alarmTags: ['P-1101'],
  },
  'H-1101': {
    id: 'H-1101', name: 'Crude Heater (H-1101)',
    role: 'Box heater, 8 passes, 16 fuel-gas burners, FD fans B-1101. Heats the crude to the coil outlet temperature (TIC-066).',
    tags: ['TIC-066', 'AIC-063', 'TI-SKIN'], dcsPage: 'heater', alarmTags: ['TIC-066', 'TI-SKIN', 'FI-PASS', 'AIC-063', 'B-1101', 'H-1101', 'PI-123'],
  },
  [HEATER_TRANSFER]: {
    id: HEATER_TRANSFER, name: 'Heater transfer · H-1101 → T-1101',
    role: 'Carries heated crude from the heater outlet to the fractionator feed nozzle. The exposed line shares one stream reading from TIC-066. Contact can cause burns while the line is hot.',
    tags: ['TIC-066'], dcsPage: 'heater', alarmTags: ['TIC-066', 'TZHH-066'],
  },
  'T-1101': {
    id: 'T-1101', name: 'Main Fractionator (T-1101)',
    role: '48-tray atmospheric column with pumparounds and side strippers: naphtha, kerosene, LGO, HGO and atmospheric residue.',
    tags: ['TIC-076', 'LIC-007', 'PI-TOP'], dcsPage: 'fract', alarmTags: ['TIC-076', 'LIC-007', 'PI-TOP', 'FI-OF', 'P-1102', 'P-1106', 'PSV-161'],
  },
  'T-1102': {
    id: 'T-1102', name: 'Side Strippers (T-1102 / T-1103 / T-1104)',
    role: 'Stacked side-stripper column: kerosene T-1102 (top, reboiled by E-1110), LGO T-1103 (middle) and HGO T-1104 (bottom, steam stripped). Draws from T-1101 trays 15 / 26 / 38, vapour returns above each draw.',
    tags: ['LIC-011', 'LIC-013', 'LIC-016', 'FIC-052', 'FIC-053'], dcsPage: 'fract', alarmTags: ['LIC-011', 'LIC-013', 'LIC-016'],
  },
  'P-1102': {
    id: 'P-1102', name: 'Pump Alley (under the pipe rack)',
    role: 'Duty/standby pumps: P-1102 top PA, P-1103 kero PA, P-1104 LGO PA, P-1105 HGO PA, P-1106 residue, P-1107 kero product, P-1112 LGO, P-1113 HGO product, P-1122 tempered water. Duty pumps spin when running in the DCS. Each duty pump has field block valves HV-xxxxS (suction) and HV-xxxxD (discharge): the field operator must open both before the board can start it, and closing one on a running pump trips it.',
    tags: ['P-1102', 'P-1106', 'UIC-029', 'UIC-032'], dcsPage: 'fract', alarmTags: ['P-1102', 'P-1106', 'UIC-032'],
  },
  'E-1111': {
    id: 'E-1111', name: 'Overhead Air Condenser (E-1111)',
    role: 'Fin-fan condenser on the T-1101 overhead. Loss of fans sends off gas to flare through PIC-064.',
    tags: ['E-1111', 'PIC-064'], dcsPage: 'overhead', alarmTags: ['E-1111', 'PIC-064'],
  },
  'D-1103': {
    id: 'D-1103', name: 'Overhead Accumulator (D-1103)',
    role: 'Reflux drum with water boot. Naphtha level LIC-038, water boot LIC-040, pressure PIC-064 (≈ 1.3 kg/cm²g).',
    tags: ['LIC-038', 'LIC-040', 'PIC-064'], dcsPage: 'overhead', alarmTags: ['LIC-038', 'LIC-040', 'PIC-064'],
  },
  'P-1110': {
    id: 'P-1110', name: 'Stabilizer Feed Pumps (P-1110)',
    role: 'Pump naphtha from D-1103 to the stabilizer T-1107 under LIC-038 level control.',
    tags: ['P-1110', 'LIC-038'], dcsPage: 'overhead', alarmTags: [],
  },
  'E-1110': {
    id: 'E-1110', name: 'Kerosene Stripper Reboiler (E-1110)',
    role: 'Kettle reboiler heated by steam from the utility area; strips light ends from the kerosene side draw.',
    tags: ['LP STEAM', 'LIC-011'], dcsPage: 'fract', alarmTags: ['LIC-011'],
  },
  'E-1120': {
    id: 'E-1120', name: 'Residue Cooler (E-1120)',
    role: 'Tempered-water cooler for atmospheric residue to storage (TIC-111, keep < 95 °C).',
    tags: ['TIC-111', 'LIC-007'], dcsPage: 'rundown', alarmTags: ['TIC-111'],
  },
  'E-1112': {
    id: 'E-1112', name: 'Top Pumparound Air Cooler (E-1112)',
    role: 'Fin-fan cooler on top of the pipe rack cooling the T-1101 top pumparound (P-1102, TIC-076). Ladder to the cooler deck at 8.6 m.',
    tags: ['TIC-076', 'E-1112', 'P-1102'], dcsPage: 'fract', alarmTags: ['TIC-076', 'P-1102'],
  },
  'T-1107': {
    id: 'T-1107', name: 'Naphtha Stabilizer (T-1107)',
    role: '32-tray stabilizer at 7.9 kg/cm²g: HP-steam reboiler E-1121, overhead condenser E-1122, reflux drum D-1104, reflux pump P-1114 and LPG pump P-1115.',
    tags: ['TIC-060', 'PIC-068', 'LIC-047', 'LIC-042', 'FQIC-037'], dcsPage: 'overhead', alarmTags: ['TIC-060', 'PIC-068', 'LIC-047', 'LIC-042', 'P-1114', 'PSV-237'],
  },
  'T-1105': {
    id: 'T-1105', name: 'Vacuum Dryers T-1105 (LGO) / T-1106 (HGO)',
    role: 'LGO and HGO dried under vacuum (−0.9 kg/cm²g, PIC-049) by the A-1102 MP-steam ejector package before rundown.',
    tags: ['PIC-049', 'LIC-019', 'LIC-022', 'A-1102'], dcsPage: 'rundown', alarmTags: ['PIC-049', 'LIC-019', 'LIC-022'],
  },
  'A-1102': {
    id: 'A-1102', name: 'A-1102 Vacuum Ejectors',
    role: 'The two-stage steam ejector skid maintains vacuum on the LGO and HGO dryers.',
    tags: ['PIC-049', 'A-1102'], dcsPage: 'rundown', alarmTags: ['PIC-049'],
  },
  'E-1114': {
    id: 'E-1114', name: 'Kerosene Coolers (E-1114 / E-1115)',
    role: 'Cool the kerosene product to the KTU / storage.',
    tags: ['KERO'], dcsPage: 'rundown', alarmTags: [],
  },
  'FL-901': {
    id: 'FL-901', name: 'Flare Stack (FL-901) & KO Drum (D-901)',
    role: 'Elevated flare. Receives PSV reliefs and off gas from PIC-064 / PIC-068. Flame size follows the flare load.',
    tags: ['FL-901', 'D-901'], dcsPage: 'utilities', alarmTags: ['FL-901', 'D-901', 'PSV-161', 'PSV-237'],
  },
  'CT-101': {
    id: 'CT-101', name: 'Cooling Tower (CT-101)',
    role: 'Utility area: cooling water supply to the unit coolers by P-401A/B. Each CW pump has field block valves HV-401AS/AD and HV-401BS/BD — if both pumps are isolated the unit loses cooling water.',
    tags: ['TI-CW', 'UTILITY'], dcsPage: 'utilities', alarmTags: ['TI-CW'],
  },
  'B-101': {
    id: 'B-101', name: 'Steam Boiler (B-101)',
    role: 'Utility area: LP / MP / HP steam for stripping, ejectors, superheater and the stabilizer reboiler.',
    tags: ['PI-LPS', 'PI-MPS', 'PI-HPS'], dcsPage: 'utilities', alarmTags: ['PI-LPS', 'PI-MPS', 'PI-HPS'],
  },
  'CL-101': {
    id: 'CL-101', name: 'Administration Clinic (CL-101)',
    role: 'Carry a downed teammate to the treatment bed. Waiting chairs are available by the west wall.',
    tags: [], alarmTags: [],
  },
  'CR-101': {
    id: 'CR-101', name: 'Control Room (CR-101)',
    role: 'Blast-resistant control room with the CDU Unit 11 DCS (DCS-01). Press Q anywhere to open the DCS.',
    tags: ['DCS', 'ESD', 'ROOM'], dcsPage: 'index', alarmTags: ['UX-007'],
  },
  'MCC-101': {
    id: 'MCC-101', name: 'Substation & MCC (MCC-101)',
    role: 'Motor control centre for the unit pumps and fans. Walk inside and press E to restart tripped motors (standby units).',
    tags: ['MCC', 'POWER', 'ROOM'], dcsPage: 'preheat', alarmTags: [],
  },
  'LAB-101': {
    id: 'LAB-101', name: 'QC Laboratory (LAB-101)',
    role: 'Lab samples: kerosene / LGO flash, freeze, pour, residue < 360 °C, LPG C5+, naphtha C4. Press E inside for the latest results.',
    tags: ['LAB', 'QC', 'ROOM'], dcsPage: 'quality', alarmTags: ['LAB'],
  },
  'DCS-01': {
    id: 'DCS-01', name: 'DCS Workstation (DCS-01)',
    role: 'CDU Unit 11 DCS: preheat, heater, fractionator, overhead, rundown, utilities, trends, alarms, instructor. Press Q to open.',
    tags: ['DCS', 'Q'], dcsPage: 'index', alarmTags: [],
  },
  'OP-01': {
    id: 'OP-01', name: 'Field Operator (OP-01)',
    role: 'You. Walk with WASD (or the on-screen stick), press E to operate field equipment, Q for the DCS, hold Tab to talk on the radio.',
    tags: ['FIELD', 'PPE'], dcsPage: null, alarmTags: [],
  },
});
