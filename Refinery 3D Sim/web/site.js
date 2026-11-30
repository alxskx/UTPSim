export const GATE = { x: 6, z: 42, minX: 2, maxX: 10 };
export const HOSTEL_COUNT = 7;
export const HOSTEL_Z = 54;
export const HOSTEL_WIDTH = 5;
export const CR_BOUNDS = { minX: 18.3, maxX: 31.7, minZ: 25.3, maxZ: 34.7 };
export const ROOM_COLORS = ['#b8c4c3', '#a8b9cd', '#d4bfa0', '#a7beaa'];
export const ROOM_FLOORS = ['#8f8476', '#aaa9a5', '#826c55'];
export const roomX = (slot) => 15 + slot * HOSTEL_WIDTH;
export const assignedRoom = (slot) => `HS-${String(slot + 1).padStart(2, '0')}`;
export const hostelSpawn = (slot) => ({ x: roomX(slot), z: HOSTEL_Z + 2.4 });
export const carSpawn = (slot) => ({ x: roomX(slot), z: 48, yaw: 0 });

export function isInControlRoom({ x, y, z }) {
  return y >= 0 && y <= 0.55 && x >= CR_BOUNDS.minX && x <= CR_BOUNDS.maxX &&
    z >= CR_BOUNDS.minZ && z <= CR_BOUNDS.maxZ;
}

export function loadRoomStyle(slot) {
  try {
    const saved = JSON.parse(localStorage.getItem(`utpsim-hostel-${slot}`) || '{}');
    return {
      wall: ROOM_COLORS[saved.wall] ? saved.wall : 0,
      floor: ROOM_FLOORS[saved.floor] ? saved.floor : 0,
      desk: saved.desk === true,
    };
  } catch {
    return { wall: 0, floor: 0, desk: false };
  }
}

export function saveRoomStyle(slot, style) {
  try {
    localStorage.setItem(`utpsim-hostel-${slot}`, JSON.stringify(style));
    return true;
  } catch {
    return false;
  }
}
