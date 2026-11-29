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
  'Collect a harness at the control room',
  'Reach the marked H-1101 access lane',
  'Clip onto the ladder lifeline and inspect the first platform',
  'Descend and collect a spot sample at LAB-101',
];

export function createFieldState() {
  return { health: 100, stamina: 100, harness: false, earmuffs: false, attached: null, heat: 0,
    lastBurn: -Infinity, shakeUntil: 0, coffeeUntil: 0, exhausted: false, step: 0 };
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

export function updateFieldState(state, { dt, now, pose, running, surfaces, process }) {
  const recovery = now < state.coffeeUntil ? 22 : 13;
  const effort = pose.climbing && pose.moving ? 9 : running && pose.moving ? 17 : 0;
  state.stamina = Math.max(0, Math.min(100, state.stamina + dt * (effort ? -effort : recovery)));
  if (state.stamina === 0) state.exhausted = true;
  if (state.stamina >= 18) state.exhausted = false;

  let closest = null;
  let distance = Infinity;
  for (const surface of surfaces) {
    const temperature = streamTemperature(process, surface.temperaturePoint);
    // Simplified gameplay threshold, applied to each registered exposed stream.
    if (temperature == null || temperature < 90) continue;
    const d = surfaceDistance(pose, surface);
    if (d < distance) { distance = d; closest = surface; }
  }
  const heat = distance <= DANGER_DISTANCE ? 2 : distance <= 1.55 ? 1 : 0;
  if (heat === 2 && state.heat !== 2) state.shakeUntil = now + 0.34;
  state.heat = heat;
  const burned = distance <= TOUCH_MARGIN && now - state.lastBurn >= 1.15 && state.health > 0;
  if (burned) {
    state.health = Math.max(0, state.health - 16);
    state.lastBurn = now;
    state.shakeUntil = now + 0.34;
  }
  return { surface: closest, burned };
}
