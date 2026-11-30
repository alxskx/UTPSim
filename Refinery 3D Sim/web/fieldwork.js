// These distances describe the avatar and its warning zones, not plant safety limits.
const BODY_RADIUS = 0.35;
const TOUCH_MARGIN = 0.04;
const DANGER_DISTANCE = 0.55;

export const HEATER_TRANSFER = 'HEATER-TRANSFER';

export function streamTemperature(process, point) {
  return point && Number.isFinite(process?.[point]) ? process[point] : null;
}

export function heaterTransferTemperature(process) {
  return streamTemperature(process, 'COT');
}

export const HEATER_DRILL = 'field:heater-inspection';
export const DRILL_STEPS = [
  'Collect a harness and get the H-1101 permit issued in CR-101',
  'Reach the marked H-1101 access lane',
  'Clip onto the ladder lifeline and inspect the first platform',
  'Review and sign off the H-1101 permit at the platform',
  'Descend and collect a spot sample at LAB-101',
];

export function createFieldState() {
  return { health: 100, stamina: 100, harness: false, earmuffs: false, attached: null, heat: 0,
    temperatures: new Map(), lastBurn: -Infinity, shakeUntil: 0, coffeeUntil: 0, exhausted: false, step: 0 };
}

export function surfaceDistance(pose, surface) {
  const vertical = Math.max(surface.minY - (pose.y + (pose.bodyHeight ?? 1.75)), pose.y + 0.2 - surface.maxY, 0);
  const dx = (surface.endX ?? surface.x) - surface.x;
  const dz = (surface.endZ ?? surface.z) - surface.z;
  const lengthSquared = dx * dx + dz * dz;
  const along = lengthSquared ? ((pose.x - surface.x) * dx + (pose.z - surface.z) * dz) / lengthSquared : 0;
  const t = Math.max(0, Math.min(1, along));
  const horizontal = Math.max(0, Math.hypot(pose.x - surface.x - t * dx, pose.z - surface.z - t * dz) - surface.radius - BODY_RADIUS);
  return Math.hypot(horizontal, vertical);
}

// Simplified surface response for the game, with residual heat after the fluid cools.
const THERMAL = {
  bare: { exposure: 0.90, seconds: 24 },
  jacket: { exposure: 0.11, seconds: 40 },
  flange: { exposure: 0.80, seconds: 34 },
};

export function surfaceTemperature(state, surface, process, dt = 0) {
  const fluid = streamTemperature(process, surface.temperaturePoint);
  const thermal = THERMAL[surface.finish];
  if (fluid == null || !thermal) return fluid;
  const air = streamTemperature(process, 'Tair') ?? 25;
  const target = air + (fluid - air) * thermal.exposure;
  const previous = state.temperatures.get(surface) ?? target;
  const current = previous + (target - previous) * -Math.expm1(-dt / thermal.seconds);
  if (dt) state.temperatures.set(surface, current);
  return current;
}

export function updateFieldState(state, { dt, now, pose, running, surfaces, process }) {
  const recovery = now < state.coffeeUntil ? 22 : 13;
  const effort = pose.climbing && pose.moving ? 9 : running && pose.moving ? 17 : 0;
  state.stamina = Math.max(0, Math.min(100, state.stamina + dt * (effort ? -effort : recovery)));
  if (state.stamina === 0) state.exhausted = true;
  if (state.stamina >= 18) state.exhausted = false;

  let closest = null;
  let distance = Infinity;
  let contactTemperature = null;
  for (const surface of surfaces) {
    const temperature = surfaceTemperature(state, surface, process, dt);
    if (temperature == null || temperature < 68) continue;
    const d = surfaceDistance(pose, surface);
    if (d < distance) { distance = d; closest = surface; }
    if (d <= TOUCH_MARGIN) contactTemperature = Math.max(contactTemperature ?? 0, temperature);
  }
  state.heat = contactTemperature != null ? 3 : distance <= DANGER_DISTANCE ? 2 : distance <= 1.55 ? 1 : 0;
  const burned = contactTemperature != null && now - state.lastBurn >= 1.15 && state.health > 0;
  if (burned) {
    const damage = contactTemperature >= 120 ? 16 : 8;
    state.health = Math.max(0, state.health - damage);
    state.lastBurn = now;
    state.shakeUntil = now + 0.34;
  }
  return { surface: closest, burned };
}
