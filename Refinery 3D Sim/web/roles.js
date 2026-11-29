/**
 * Crew roles (7 seats) and character looks.
 * In solo play you can do everything; in co-op each role has its own permissions.
 */
export const ROLES = Object.freeze({
  board: {
    key: 'board', label: 'Board Operator (DCS panel)', short: 'Board Op', max: 2,
    dcs: true, field: false,
    desc: 'Runs the unit from the DCS-01 consoles in CR-101: set points, modes, start/stop from the faceplates.',
    outfit: { coverall: '#3b74b8', vest: null, helmet: '#f8fafc', vestText: '' },
  },
  field: {
    key: 'field', label: 'Field Operator', short: 'Field Op', max: 2,
    dcs: false, field: true,
    desc: 'Walks the plant: opens/closes block valves, traces the line-up, starts/stops pumps at the local stations, restarts motors in MCC-101.',
    outfit: { coverall: '#1f3a68', vest: '#c8f531', helmet: '#facc15', vestText: '' },
  },
  engineer: {
    key: 'engineer', label: 'Process Engineer', short: 'Engineer', max: 2,
    dcs: true, field: true,
    desc: 'Troubleshoots in the field and on the DCS, takes lab samples, supports the board and field operators.',
    outfit: { coverall: '#4b5563', vest: '#f97316', helmet: '#ffffff', vestText: '' },
  },
  hse: {
    key: 'hse', label: 'HSE / Safety Officer', short: 'HSE', max: 1,
    dcs: false, field: true, esd: true,
    desc: 'Watches the crew and the plant for hazards, can hit the field emergency stop and checks gas / flare / PSV events.',
    outfit: { coverall: '#1f3a68', vest: '#16a34a', helmet: '#16a34a', vestText: 'SAFETY' },
  },
});
export const ROLE_KEYS = Object.keys(ROLES);
export const MAX_CREW = ROLE_KEYS.reduce((n, k) => n + ROLES[k].max, 0); // 7

export const SKIN_TONES = ['#f1c9a5', '#d9a37e', '#c08a5c', '#8d5a3b', '#5c3a24'];
export const HAIR_STYLES = { short: 'Short', long: 'Long (pony tail)', bun: 'Bun', bald: 'Shaved' };
export const HAIR_COLORS = ['#1c140f', '#3b2a1c', '#6b4a2b', '#a36b3a', '#9ca3af'];
export const BUILDS = { m: 'Broad', f: 'Slim' };

export const DEFAULT_LOOK = Object.freeze({ skin: 1, hair: 'short', hairColor: 0, build: 'm' });

export function sanitizeLook(look) {
  const l = look && typeof look === 'object' ? look : {};
  return {
    skin: Number.isInteger(l.skin) && l.skin >= 0 && l.skin < SKIN_TONES.length ? l.skin : DEFAULT_LOOK.skin,
    hair: HAIR_STYLES[l.hair] ? l.hair : DEFAULT_LOOK.hair,
    hairColor: Number.isInteger(l.hairColor) && l.hairColor >= 0 && l.hairColor < HAIR_COLORS.length ? l.hairColor : 0,
    build: BUILDS[l.build] ? l.build : DEFAULT_LOOK.build,
  };
}

/** DCS command types a view-only role may still send (acknowledge, close pop-ups, samples). */
const VIEW_ONLY_OK = new Set(['ack', 'alertClose', 'spot']);
export function canSendDcs(roleKey, c, solo) {
  if (solo) return true;
  const r = ROLES[roleKey];
  if (!r || r.dcs) return true;
  if (c && c.type === 'esd' && r.esd) return true;
  return VIEW_ONLY_OK.has(c?.type);
}
export function canDoField(roleKey, solo) {
  if (solo) return true;
  return !!ROLES[roleKey]?.field;
}

export function loadProfile() {
  try {
    const p = JSON.parse(localStorage.getItem('cdugame.profile') || '{}');
    return {
      name: typeof p.name === 'string' && p.name ? p.name.slice(0, 24) : 'Engineer',
      role: ROLES[p.role] ? p.role : 'field',
      look: sanitizeLook(p.look),
    };
  } catch {
    return { name: 'Engineer', role: 'field', look: { ...DEFAULT_LOOK } };
  }
}
export function saveProfile(p) {
  try { localStorage.setItem('cdugame.profile', JSON.stringify(p)); } catch { /* private mode */ }
}
