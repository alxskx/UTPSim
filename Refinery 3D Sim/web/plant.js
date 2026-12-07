/**
 * CDU-101 detailed plant model (procedural Three.js geometry).
 *
 * Site layout (x = east, z = south, metres):
 *   - Process area (north of main walkway z≈12): tank farm, P-101A/B pump bay with
 *     block valves, FV-101 control valve station + FT-101 flow meter, E-101 preheat,
 *     F-101 furnace, C-101 column with E-102 overhead condenser, V-101 reflux drum,
 *     P-102 reflux pump, E-103 reboiler and E-104 residue cooler.
 *   - Utility area (east, x 34..62): CT-101 cooling tower, CW pumps, B-101 boiler,
 *     deaerator and demin tank, connected to the process by the pipe rack.
 *   - Admin area (south of the plant road): MCC-101, CR-101 control room, LAB-101.
 *   - Flare FL-101 with knock-out drum far north-west.
 *
 * All static meshes of each equipment group are merged per material for speed.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HEATER_TRANSFER } from './fieldwork.js';
import { FIELD_MOTORS } from './equipment.js';
import { GATE, HOSTEL_COUNT, HOSTEL_Z, ROOM_COLORS, ROOM_FLOORS, assignedRoom, carSpawn, roomX } from './site.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const toV = (p) => (p.isVector3 ? p.clone() : V(p[0], p[1], p[2]));

// ---------------------------------------------------------------------------
// Canvas texture helpers
// ---------------------------------------------------------------------------
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function canvasTex(canvas, repeat) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  return tex;
}

function noise(ctx, w, h, count, alpha) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
}

function grassTexture() {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4f6f3c';
  ctx.fillRect(0, 0, 512, 512);
  const cols = ['#466535', '#587b43', '#64854b', '#6d6b47', '#3e5c30'];
  for (let i = 0; i < 5000; i++) {
    ctx.fillStyle = cols[i % cols.length];
    ctx.globalAlpha = 0.28;
    const r = 1 + Math.random() * 4;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, r, r);
  }
  ctx.globalAlpha = 1;
  return canvasTex(c, [40, 40]);
}

function concreteTexture(base = '#9a9a94', joints = true) {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);
  noise(ctx, 512, 512, 2600, 0.06);
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = 'rgba(40,40,40,0.05)';
    ctx.beginPath();
    ctx.arc(Math.random() * 512, Math.random() * 512, 10 + Math.random() * 40, 0, Math.PI * 2);
    ctx.fill();
  }
  if (joints) {
    ctx.strokeStyle = 'rgba(30,30,30,0.28)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 128) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
    }
  }
  return c;
}

function asphaltTexture() {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2d3138';
  ctx.fillRect(0, 0, 256, 256);
  noise(ctx, 256, 256, 2500, 0.08);
  return canvasTex(c, [30, 2]);
}

function wallPanelCanvas(base) {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  noise(ctx, 256, 256, 1400, 0.05);
  // Precast panel joints
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, 0, 3, 256);
  ctx.fillRect(0, 150, 256, 3);
  // Weathering streaks
  for (let i = 0; i < 10; i++) {
    const x = Math.random() * 256;
    const g = ctx.createLinearGradient(0, 0, 0, 120);
    g.addColorStop(0, 'rgba(60,60,60,0.10)');
    g.addColorStop(1, 'rgba(60,60,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 6 + Math.random() * 8, 120);
  }
  return c;
}

function louverCanvas() {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#5f7383';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    const g = ctx.createLinearGradient(0, y, 0, y + 16);
    g.addColorStop(0, '#9fb3c2');
    g.addColorStop(0.6, '#6f8494');
    g.addColorStop(1, '#2f3c46');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, 256, 14);
  }
  ctx.fillStyle = '#3c4852';
  for (let x = 0; x < 256; x += 64) ctx.fillRect(x, 0, 6, 256);
  return c;
}

function finTubeCanvas() {
  const c = makeCanvas(256, 64);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#9aa3ab';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#6b737b';
  for (let x = 0; x < 256; x += 4) ctx.fillRect(x, 0, 1, 64);
  return c;
}

function signCanvas(lines, { bg = '#0f3d6e', fg = '#ffffff', w = 1024, h = 256, border = '#ffffff' } = {}) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = border;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const n = lines.length;
  lines.forEach((ln, i) => {
    const size = i === 0 ? Math.floor(h * (n > 1 ? 0.34 : 0.5)) : Math.floor(h * 0.2);
    ctx.font = `bold ${size}px Arial, sans-serif`;
    const y = n === 1 ? h / 2 : h * (0.38 + i * 0.32);
    ctx.fillText(ln, w / 2, y, w - 60);
  });
  return c;
}

function dcsScreenCanvas() {
  const c = makeCanvas(256, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0b1a2e';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = '#334155';
  ctx.fillRect(22, 50, 34, 42);
  ctx.fillRect(88, 22, 26, 78);
  ctx.fillRect(148, 32, 34, 24);
  ctx.fillRect(198, 48, 30, 20);
  ctx.strokeStyle = '#e2e8f0';
  ctx.beginPath(); ctx.moveTo(56, 72); ctx.lineTo(88, 72); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(101, 22); ctx.lineTo(101, 14); ctx.lineTo(165, 14); ctx.lineTo(165, 32); ctx.stroke();
  ctx.strokeStyle = '#22c55e';
  ctx.beginPath();
  for (let x = 140; x < 242; x += 6) {
    const y = 98 + Math.sin(x * 0.15) * 8;
    if (x === 140) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  return c;
}

// ---------------------------------------------------------------------------
// Mesh helpers
// ---------------------------------------------------------------------------
function std(color, metalness = 0.2, roughness = 0.6, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
}

function shade(m) {
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function box(p, w, h, d, mat, x, y, z) {
  const m = shade(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat));
  m.position.set(x, y, z);
  p.add(m);
  return m;
}

function cyl(p, r, h, mat, x, y, z, axis = 'y', seg = 20, rTop = null, open = false) {
  const m = shade(new THREE.Mesh(new THREE.CylinderGeometry(rTop ?? r, r, h, seg, 1, open), mat));
  if (axis === 'x') m.rotation.z = -Math.PI / 2;
  else if (axis === 'z') m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  p.add(m);
  return m;
}

function sphere(p, r, mat, x, y, z, seg = 16, sy = 1) {
  const m = shade(new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(8, seg / 2)), mat));
  m.position.set(x, y, z);
  m.scale.y = sy;
  p.add(m);
  return m;
}

function torus(p, R, tube, mat, x, y, z, rotX = Math.PI / 2, arc = Math.PI * 2) {
  const m = shade(new THREE.Mesh(new THREE.TorusGeometry(R, tube, 6, 28, arc), mat));
  m.rotation.x = rotX;
  m.position.set(x, y, z);
  p.add(m);
  return m;
}

function seg(p, a, b, r, mat, radial = 14) {
  const v1 = toV(a);
  const v2 = toV(b);
  const dir = new THREE.Vector3().subVectors(v2, v1);
  const len = dir.length();
  if (len < 1e-4) return null;
  const m = shade(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, radial), mat));
  m.position.copy(v1).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  p.add(m);
  return m;
}

function plane(p, w, h, mat, x, y, z, rotY = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.rotation.y = rotY;
  m.receiveShadow = true;
  p.add(m);
  return m;
}

/** Orient a group so local +X follows `dir` and local +Y follows `up`. */
function orient(obj, dir, up) {
  const X = dir.clone().normalize();
  const Y = up.clone().sub(X.clone().multiplyScalar(up.dot(X))).normalize();
  const Z = new THREE.Vector3().crossVectors(X, Y);
  obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
}

function tagEquipment(group, equipId) {
  group.userData.equipId = equipId;
  group.traverse((obj) => { obj.userData.equipId = equipId; });
  return group;
}

/** Merge all static meshes inside `root` per material to cut draw calls. */
export function optimize(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const removed = [];
  root.traverse((obj) => {
    if (!obj.isMesh || Array.isArray(obj.material)) return;
    let cur = obj;
    while (cur && cur !== root) {
      if (cur.userData.dynamic) return;
      cur = cur.parent;
    }
    const geo = obj.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, obj.matrixWorld));
    for (const name of Object.keys(geo.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') geo.deleteAttribute(name);
    }
    if (!geo.attributes.uv || !geo.attributes.normal) return;
    const key = `${obj.material.uuid}|${geo.index ? 'i' : 'n'}`;
    if (!buckets.has(key)) buckets.set(key, { mat: obj.material, geos: [] });
    buckets.get(key).geos.push(geo);
    removed.push(obj);
  });
  for (const o of removed) o.parent.remove(o);
  for (const { mat, geos } of buckets.values()) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
}

// ---------------------------------------------------------------------------
// Main builder
// ---------------------------------------------------------------------------
export function buildPlant(scene) {
  const M = {
    pipe: std('#d2d6db', 0.9, 0.24),
    flange: std('#a3aab2', 0.8, 0.38),
    steel: std('#8a929b', 0.65, 0.42),
    struct: std('#4d5966', 0.5, 0.55),
    grating: std('#59636e', 0.6, 0.6, { side: THREE.DoubleSide }),
    rail: std('#e8b923', 0.3, 0.5),
    concrete: std('#a9a69e', 0.02, 0.9),
    concreteDark: std('#8c8a84', 0.02, 0.92),
    cladding: std('#d3d8dd', 0.75, 0.3),
    tank: std('#eceff2', 0.25, 0.5),
    pumpCasing: std('#244968', 0.18, 0.52),
    motor: std('#456886', 0.24, 0.5),
    motorDark: std('#2d3d4f', 0.5, 0.5),
    guard: std('#f0b429', 0.25, 0.5),
    valve: std('#30363c', 0.55, 0.48),
    wheel: std('#c0262d', 0.3, 0.45),
    actuator: std('#2f6db5', 0.35, 0.45),
    instrument: std('#1d4f91', 0.4, 0.45),
    white: std('#f1f5f9', 0.1, 0.6),
    black: std('#15191e', 0.3, 0.7),
    refractory: std('#4a4f55', 0.45, 0.65),
    roof: std('#6b727b', 0.3, 0.75),
    frame: std('#3b4148', 0.6, 0.4),
    glass: new THREE.MeshPhysicalMaterial({ color: '#6f95b3', metalness: 0.3, roughness: 0.06, transparent: true, opacity: 0.6 }),
    glassIn: new THREE.MeshStandardMaterial({ color: '#cfe6f5', emissive: '#9cc7e6', emissiveIntensity: 0.25, transparent: true, opacity: 0.45 }),
    rubber: std('#1b1d21', 0.1, 0.9),
    green: std('#16a34a', 0.2, 0.45),
    redPaint: std('#b91c1c', 0.25, 0.5),
    ctPanel: std('#9cb0c0', 0.15, 0.6),
    water: new THREE.MeshStandardMaterial({ color: '#3d7ea6', metalness: 0.2, roughness: 0.15, transparent: true, opacity: 0.85 }),
    yellowPaint: std('#d9a11b', 0.1, 0.72),
    whiteLine: new THREE.MeshBasicMaterial({ color: '#e5e7eb' }),
  };

  const equipGroups = {};
  const labelAnchors = {};
  const enterableRooms = [];
  const colliders = [];
  const proximity = [];
  const fieldStations = [];
  const hotSurfaces = [];
  function markHot(pts, r, name, temperaturePoint, finish) {
    const surfaces = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      surfaces.push({ name, temperaturePoint, finish, x: a.x, z: a.z, endX: b.x, endZ: b.z,
        radius: r, minY: Math.min(a.y, b.y) - r, maxY: Math.max(a.y, b.y) + r });
    }
    hotSurfaces.push(...surfaces);
    return surfaces;
  }
  const roomFloors = new Set();
  const lampMaterials = [];
  const floodLights = [];
  const dyn = {}; // animated parts

  /** Axis-aligned solid box; minY/maxY let you walk under (pipes overhead) or over it (low walls from a stair). */
  const addCollider = (minX, maxX, minZ, maxZ, minY = 0, maxY = Infinity) => colliders.push({ minX, maxX, minZ, maxZ, minY, maxY });
  /** Round solid (tanks, column, stacks, poles). */
  const addCircle = (cx, cz, r, minY = 0, maxY = Infinity) => colliders.push({ cx, cz, r, minX: cx - r, maxX: cx + r, minZ: cz - r, maxZ: cz + r, minY, maxY });
  const _bb = new THREE.Box3();
  /** Solid box around a placed object (valves, instruments). */
  const colliderFrom = (obj, pad = 0.03) => {
    obj.updateMatrixWorld(true);
    _bb.setFromObject(obj);
    if (_bb.isEmpty()) return;
    addCollider(_bb.min.x - pad, _bb.max.x + pad, _bb.min.z - pad, _bb.max.z + pad, _bb.min.y, _bb.max.y);
  };
  // Walkable surfaces above the ground (stairs, platforms, roofs) and ladders
  const walk = { surfaces: [], ladders: [] };
  const addFloor = (minX, maxX, minZ, maxZ, y) => walk.surfaces.push({ type: 'box', minX, maxX, minZ, maxZ, y });
  /** Straight stair: height goes y0 → y1 as `axis` coordinate goes a0 → a1. */
  const addStair = (minX, maxX, minZ, maxZ, axis, a0, a1, y0, y1) => walk.surfaces.push({ type: 'ramp', minX, maxX, minZ, maxZ, axis, a0, a1, y0, y1 });
  /** Circular platform segment; angle θ measured as (x = cos θ, z = −sin θ) like RingGeometry rotated flat. */
  const addRingFloor = (cx, cz, rIn, rOut, a0, len, y) => walk.surfaces.push({ type: 'ring', cx, cz, rIn, rOut, a0, len, y });
  /** Spiral stair around a tank; angle θ measured as (x = cos θ, z = sin θ). */
  const addSpiral = (cx, cz, rIn, rOut, a0, a1, y0, y1) => walk.surfaces.push({ type: 'spiral', cx, cz, rIn, rOut, a0, a1, y0, y1 });
  /** Conical tank roof. */
  const addCone = (cx, cz, r, yEdge, yTop) => walk.surfaces.push({ type: 'cone', cx, cz, r, yEdge, yTop });
  /**
   * Caged ladder from y0 to y1. Climber stands on the cage side (local +Z of the ladder group).
   * bottom / top are where you step off at each level (must be on walkable ground / platform).
   */
  const addLadder = (x, z, rotY, y0, y1, bottom, top, name) => {
    const ox = Math.sin(rotY) * 0.35;
    const oz = Math.cos(rotY) * 0.35;
    walk.ladders.push({
      id: `L${walk.ladders.length}`, name, y0, y1,
      requiresHarness: true,
      x: x + ox, z: z + oz, yaw: rotY + Math.PI,
      bottom: { x: bottom ? bottom[0] : x + ox * 1.6, z: bottom ? bottom[1] : z + oz * 1.6 },
      top: { x: top[0], z: top[1] },
    });
  };

  function finishEquip(group, id, anchor) {
    optimize(group);
    tagEquipment(group, id);
    scene.add(group);
    equipGroups[id] = group;
    if (anchor) labelAnchors[id] = anchor;
  }

  // =========================================================================
  // GROUND, ROADS, WALKWAYS, FENCE, TREES
  // =========================================================================
  const ground = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), std('#ffffff', 0.02, 0.95, { map: grassTexture() }));
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.08;
  outer.receiveShadow = true;
  ground.add(outer);

  const gravelMat = std('#77776f', 0.02, 0.96);
  const gravel = new THREE.Mesh(new THREE.BoxGeometry(132, 0.1, 92), gravelMat);
  gravel.position.set(2, -0.06, -2);
  gravel.receiveShadow = true;
  ground.add(gravel);

  function slab(x0, x1, z0, z1, color, y = 0.0, joints = true) {
    const w = x1 - x0;
    const d = z1 - z0;
    const tex = canvasTex(concreteTexture(color, joints), [w / 12, d / 12]);
    const bump = tex.clone();
    bump.colorSpace = THREE.NoColorSpace;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), std('#ffffff', 0.02, 0.87, { map: tex, bumpMap: bump, bumpScale: 0.036 }));
    m.position.set((x0 + x1) / 2, y - 0.04, (z0 + z1) / 2);
    m.receiveShadow = true;
    ground.add(m);
    return m;
  }
  slab(-58, 33.2, -20, 9.5, '#9b9a94');           // process pad
  slab(33.5, 62, -36, 3, '#8f9497');            // utility pad
  slab(-42, 50, 22, 37, '#a4a39d');             // admin pad
  slab(-56, -38, -44, -24, '#8e8c86');          // flare pad

  // Utility area curb
  for (const [x0, z0, x1, z1] of [[33.5, -36, 62, -36], [62, -36, 62, 3], [33.5, 3, 44, 3], [50, 3, 62, 3], [33.5, -36, 33.5, -18], [33.5, -10, 33.5, 3]]) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const c = new THREE.Mesh(new THREE.BoxGeometry(x0 === x1 ? 0.25 : len, 0.22, x0 === x1 ? len : 0.25), M.rail);
    c.position.set((x0 + x1) / 2, 0.11, (z0 + z1) / 2);
    ground.add(c);
  }

  // Plant road & access road
  const roadMat = std('#ffffff', 0.02, 0.9, { map: asphaltTexture() });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(124, 6), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(2, 0.03, 18);
  road.receiveShadow = true;
  ground.add(road);
  const access = new THREE.Mesh(new THREE.PlaneGeometry(7, 60), roadMat);
  access.rotation.x = -Math.PI / 2;
  access.position.set(6, 0.028, 51);
  access.receiveShadow = true;
  ground.add(access);
  for (let x = -56; x <= 60; x += 5) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.15), M.whiteLine);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(x, 0.04, 18);
    ground.add(dash);
  }
  for (const zEdge of [15.15, 20.85]) {
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(124, 0.12), M.whiteLine);
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(2, 0.04, zEdge);
    ground.add(edge);
  }

  // Walkways (wide concrete with painted yellow borders)
  const walkMat = std('#b7b4aa', 0.02, 0.85);
  function walkway(x0, x1, z0, z1) {
    const w = x1 - x0;
    const d = z1 - z0;
    const wk = new THREE.Mesh(new THREE.PlaneGeometry(w, d), walkMat);
    wk.rotation.x = -Math.PI / 2;
    wk.position.set((x0 + x1) / 2, 0.035, (z0 + z1) / 2);
    wk.receiveShadow = true;
    ground.add(wk);
    const horiz = w >= d;
    for (const s of [-1, 1]) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(horiz ? w : 0.14, horiz ? 0.14 : d), M.yellowPaint);
      line.rotation.x = -Math.PI / 2;
      if (horiz) line.position.set((x0 + x1) / 2, 0.04, (z0 + z1) / 2 + s * (d / 2 - 0.12));
      else line.position.set((x0 + x1) / 2 + s * (w / 2 - 0.12), 0.04, (z0 + z1) / 2);
      ground.add(line);
    }
  }
  walkway(-57, 61, 10.5, 13.5);       // main plant walkway
  walkway(-42, 50, 22, 24.2);         // admin front walkway
  walkway(-38, 30, -10.8, -9.0);      // north service walkway
  walkway(-18.6, -17.0, -10.8, -4.8); // west lane (north part)
  walkway(-26.4, -16.4, 9.0, 10.5);    // desalter front aisle
  walkway(4.0, 5.6, -10.8, 10.5);     // furnace/column lane
  walkway(28.9, 30.5, 0.6, 10.5);     // east lane (south of the stabilizer)
  walkway(-28.2, -26.6, 1.8, 10.5);   // pump bay access
  for (const z of [1.8, 6.3]) walkway(-29.9, -28.2, z, z + 1.1);
  walkway(39, 40.6, 3, 10.5);         // utility gate access
  // Zebra crossings over the road at each building
  for (const zx of [-33, 21.5, 39]) {
    for (let i = 0; i < 6; i++) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.5), M.whiteLine);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(zx, 0.045, 15.6 + i * 0.95);
      ground.add(stripe);
    }
  }
  scene.add(ground);

  // Perimeter fence (chain-link panels)
  const fence = new THREE.Group();
  const meshMat = std('#9aa3ab', 0.5, 0.5, { transparent: true, opacity: 0.35, side: THREE.DoubleSide });
  function fenceRun(x1, z1, x2, z2) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(1, Math.round(len / 3.5));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      cyl(fence, 0.05, 2.4, M.steel, x1 + (x2 - x1) * t, 1.2, z1 + (z2 - z1) * t, 'y', 6);
    }
    seg(fence, [x1, 2.35, z1], [x2, 2.35, z2], 0.03, M.steel, 6);
    seg(fence, [x1, 0.15, z1], [x2, 0.15, z2], 0.03, M.steel, 6);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.2), meshMat);
    panel.position.set((x1 + x2) / 2, 1.25, (z1 + z2) / 2);
    panel.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    fence.add(panel);
  }
  fenceRun(-62, -46, 66, -46);
  fenceRun(-62, -46, -62, 42);
  fenceRun(66, -46, 66, 42);
  fenceRun(-62, 42, 2, 42);
  fenceRun(10, 42, 66, 42);
  // Separate hostel grounds, with the west entrance opening onto the access road.
  fenceRun(10, 44, 51, 44);
  fenceRun(51, 44, 51, 63);
  fenceRun(51, 63, 10, 63);
  fenceRun(10, 52.8, 10, 63);
  optimize(fence);
  scene.add(fence);
  addCollider(-62, GATE.minX, 41.88, 42.12);
  addCollider(GATE.maxX, 66, 41.88, 42.12);
  addCollider(10, 51, 43.9, 44.1);
  addCollider(50.9, 51.1, 44, 63);
  addCollider(10, 51, 62.9, 63.1);
  addCollider(9.9, 10.1, 52.8, 63);
  const gate = new THREE.Group();
  gate.position.set(GATE.x, 0, GATE.z);
  box(gate, 7.9, 0.16, 0.12, M.guard, 0, 1.1, 0);
  for (const x of [-3.2, -1.6, 0, 1.6, 3.2]) box(gate, 0.47, 0.17, 0.13, M.black, x, 1.1, 0);
  scene.add(gate);

  // Trees outside the fence
  const trees = new THREE.Group();
  const trunkMat = std('#6b4c35', 0, 0.9);
  const leafMats = [std('#3b6e34', 0, 0.88), std('#4c843c', 0, 0.88), std('#2f5a2b', 0, 0.9)];
  const treeSpots = [];
  for (let x = -70; x <= 74; x += 9) { treeSpots.push([x + Math.sin(x) * 2, -52]); treeSpots.push([x + Math.cos(x) * 2, 49]); }
  for (let z = -40; z <= 40; z += 9) { treeSpots.push([-69, z + Math.sin(z) * 2]); treeSpots.push([73, z + Math.cos(z) * 2]); }
  treeSpots.forEach(([tx, tz], idx) => {
    if (Math.abs(tx - 6) < 6 && tz > 40) return; // keep access road clear
    const s = 0.8 + ((idx * 37) % 10) / 18;
    cyl(trees, 0.24 * s, 2.8 * s, trunkMat, tx, 1.4 * s, tz, 'y', 7);
    const lm = leafMats[idx % 3];
    const c1 = shade(new THREE.Mesh(new THREE.DodecahedronGeometry(2.1 * s, 1), lm));
    c1.position.set(tx, 3.8 * s, tz);
    trees.add(c1);
    const c2 = shade(new THREE.Mesh(new THREE.DodecahedronGeometry(1.5 * s, 1), lm));
    c2.position.set(tx + 0.7, 4.9 * s, tz - 0.3);
    trees.add(c2);
  });
  optimize(trees);
  scene.add(trees);

  // Floodlight poles
  const lights = new THREE.Group();
  const poles = [[-45, 14], [-20, 14], [5, 14], [30, 14], [52, 14], [-30, -11.5], [0, -11.5], [25, -11.5], [45, -20], [25, 24.5], [-36.8, 24.4], [-46, -27]];
  poles.forEach(([px, pz], poleIdx) => {
    cyl(lights, 0.12, 11, M.struct, px, 5.5, pz, 'y', 8, 0.08);
    addCircle(px, pz, 0.16);
    box(lights, 1.2, 0.08, 0.08, M.struct, px, 10.9, pz);
    const lMat = new THREE.MeshStandardMaterial({ color: '#ffefc4', emissive: '#ffd580', emissiveIntensity: 0.15 });
    lampMaterials.push(lMat);
    for (const dx of [-0.45, 0.45]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.4), lMat);
      lamp.position.set(px + dx, 10.75, pz);
      lights.add(lamp);
    }
    void poleIdx;
  });
  optimize(lights);
  scene.add(lights);

  // Area signboards
  const signs = new THREE.Group();
  function signBoard(x, z, rotY, lines, opts = {}) {
    const g = new THREE.Group();
    const w = opts.w ?? 4.2;
    const h = opts.h ?? 1.05;
    for (const dx of [-w / 2 + 0.25, w / 2 - 0.25]) cyl(g, 0.06, 2.4, M.steel, dx, 1.2, 0, 'y', 6);
    const mat = new THREE.MeshStandardMaterial({ map: canvasTex(signCanvas(lines, { ...opts, w: 1024, h: 256 })), roughness: 0.5 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), [M.frame, M.frame, M.frame, M.frame, mat, mat]);
    board.position.y = 2.2;
    board.castShadow = true;
    g.add(board);
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    signs.add(g);
    for (const dx of [-w / 2 + 0.25, w / 2 - 0.25]) addCircle(x + Math.cos(rotY) * dx, z - Math.sin(rotY) * dx, 0.1);
    addCollider(x - w / 2, x + w / 2, z - 0.05, z + 0.05, 2.2 - h / 2, 2.2 + h / 2);
  }
  signBoard(-8, 9.6, 0, ['CDU-101 PROCESS AREA', 'Hard hat · FR clothing · H2S monitor required']);
  signBoard(41.5, 4.0, 0, ['UTILITY AREA', 'Cooling water · Steam · Boiler'], { bg: '#14532d' });
  signBoard(6, 22.6, 0, ['ADMIN & CONTROL', 'CR-101 · LAB-101 · CL-101'], { bg: '#334155' });
  signBoard(14.4, 22.6, 0, ['← CRUDE CHARGE', 'P-6001 A/B · west service road'], { bg: '#294057', w: 2.4, h: 0.65 });
  signBoard(4.6, 22.5, 0, ['← WEST PROCESS WALKWAY', 'P-6001 charge pumps'], { bg: '#294057', w: 2.7, h: 0.65 });
  signBoard(-25.0, 10.1, 0, ['P-6001 A/B', 'Local stations ahead · hearing protection'], { bg: '#294057', w: 2.7, h: 0.65 });
  signBoard(-44, -23.5, 0, ['FLARE ZONE', 'Authorised entry only'], { bg: '#991b1b' });
  // Emergency assembly points (same positions as the plant map, plantdocs.js ASSEMBLY_POINTS)
  for (const [name, ax, az] of [['AP-1', 11, 21], ['AP-2', -46, 18], ['AP-3', 48, -1]]) {
    signBoard(ax, az, 0, ['EMERGENCY', `ASSEMBLY POINT ${name}`], { bg: '#15803d', w: 1.9, h: 0.9 });
  }
  scene.add(signs);

  // =========================================================================
  // PIPE SYSTEM (silver pipes + ASME-style labels)
  // =========================================================================
  const pipeGroup = new THREE.Group();
  const labelGroup = new THREE.Group();
  const labelQueue = [];
  const labelMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 });
  const LABEL_STYLES = {
    hc: { bg: '#facc15', fg: '#111111' },
    water: { bg: '#15803d', fg: '#ffffff' },
    steam: { bg: '#e5e7eb', fg: '#111111' },
    flare: { bg: '#b91c1c', fg: '#ffffff' },
    gas: { bg: '#f59e0b', fg: '#111111' },
  };

  function labelSleeve(a, b, r, text, style) {
    const st = LABEL_STYLES[style] || LABEL_STYLES.hc;
    const rs = r * 1.07;
    const W = 512;
    const tmp = makeCanvas(8, 8).getContext('2d');
    const fontPx = 56;
    tmp.font = `bold ${fontPx}px Arial, sans-serif`;
    const tw = tmp.measureText(text).width;
    const H = Math.ceil(tw + 230);
    const c = makeCanvas(W, H);
    const ctx = c.getContext('2d');
    ctx.fillStyle = st.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = st.fg;
    ctx.font = `bold ${fontPx}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let k = 0; k < 3; k++) {
      ctx.save();
      ctx.translate((k + 0.5) * (W / 3), H / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(text, -45, 4);
      // Flow arrow pointing towards b
      ctx.beginPath();
      ctx.moveTo(H / 2 - 22, 0);
      ctx.lineTo(H / 2 - 78, -30);
      ctx.lineTo(H / 2 - 78, 30);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    const pxPerM = W / (2 * Math.PI * rs);
    const L = H / pxPerM;
    const va = toV(a);
    const vb = toV(b);
    const dir = new THREE.Vector3().subVectors(vb, va);
    const len = dir.length();
    const Luse = Math.min(L, len * 0.8);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rs, rs, Luse, 24, 1, true), labelMat);
    m.position.copy(va).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    labelGroup.add(m);
    labelQueue.push({ canvas: c, mesh: m });
  }

  /** Pack every pipe label into one texture atlas so all labels draw in a single call. */
  function buildLabelAtlas() {
    if (!labelQueue.length) return;
    const scale = 0.5;
    const AW = 4096;
    const pad = 4;
    let x = 0;
    let y = 0;
    let rowH = 0;
    const placed = [];
    for (const item of labelQueue) {
      const w = Math.ceil(item.canvas.width * scale);
      const h = Math.ceil(item.canvas.height * scale);
      if (x + w + pad > AW) { x = 0; y += rowH + pad; rowH = 0; }
      placed.push({ ...item, x, y, w, h });
      x += w + pad;
      rowH = Math.max(rowH, h);
    }
    const AH = Math.min(8192, 2 ** Math.ceil(Math.log2(y + rowH + pad)));
    const atlas = makeCanvas(AW, AH);
    const ctx = atlas.getContext('2d');
    for (const pl of placed) {
      ctx.drawImage(pl.canvas, pl.x, pl.y, pl.w, pl.h);
      const uv = pl.mesh.geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i);
        const v = uv.getY(i);
        uv.setXY(i, (pl.x + u * pl.w) / AW, 1 - (pl.y + (1 - v) * pl.h) / AH);
      }
      uv.needsUpdate = true;
    }
    labelMat.map = canvasTex(atlas);
    labelMat.needsUpdate = true;
    optimize(labelGroup);
  }

  function pipeSupport(x, y, z, r) {
    const top = y - r;
    if (top < 0.35) return;
    box(pipeGroup, 0.14, top, 0.14, M.struct, x, top / 2, z);
    box(pipeGroup, 0.5, 0.06, 0.14, M.struct, x, top - 0.03, z);
    box(pipeGroup, 0.32, 0.04, 0.32, M.concreteDark, x, 0.02, z);
    addCollider(x - 0.12, x + 0.12, z - 0.12, z + 0.12, 0, top);
  }

  /**
   * Silver pipe run through `points` with joints, end flanges, labels,
   * automatic supports for low pipes and walking colliders for knee-height pipes.
   */
  const pipeRuns = [];
  const pipeTemperaturePoints = {
    'CRUDE TO DESALTERS': 'Tcold',
    'D-01 → D-02': 'Tdes',
    'DESALTED CRUDE': 'Tdes',
    'TO HOT TRAIN': 'Tdes',
    'PREHEATED CRUDE': 'Tin',
    'HEATED CRUDE · TIC-066': 'COT',
    'OVERHEAD VAPOUR': 'Ttop',
    'TOP PA DRAW': 'Ttop',
    'CONDENSED OVERHEAD': 'T1103',
    'STABILIZER FEED': 'T1103',
    'REBOILER FEED': 'Tbot',
    'T-1101 BOTTOMS': 'Tbot',
    'ATM RESIDUE TO COOLER': 'TresB',
    'ATM RESIDUE TO STORAGE': 'TresSto',
    'NAPHTHA FROM STABILIZER': 'Tst',
    'NAPHTHA PRODUCT': 'Tnap',
    'COOLING WATER SUPPLY': 'cwS',
    'STABILIZER OVHD': 'Ttst',
    'KERO DRAW': 'Tk',
    'LGO DRAW': 'Tl',
    'HGO DRAW': 'Th',
    'KERO PA DRAW': 'Tk',
    'LGO PA DRAW': 'Tl',
    'HGO PA DRAW': 'Th',
    'KERO EX T-1102': 'TkP',
    'KERO TO E-1114': 'TkP',
    'LGO EX T-1103': 'TlP',
    'LGO TO T-1105': 'TlP',
    'HGO EX T-1104': 'ThP',
    'HGO TO T-1106': 'ThP',
  };
  const nearestOnPipe = new THREE.Vector3();
  const pipeSegment = new THREE.Line3();

  function pipeAt(point) {
    let nearest = null;
    let best = Infinity;
    for (const run of pipeRuns) {
      for (let i = 1; i < run.pts.length; i++) {
        pipeSegment.set(run.pts[i - 1], run.pts[i]);
        const distance = pipeSegment.closestPointToPoint(point, true, nearestOnPipe).distanceTo(point);
        if (distance <= run.r * 1.8 && distance < best) {
          best = distance;
          nearest = run;
        }
      }
    }
    return nearest;
  }

  function pipe(points, r, opts = {}) {
    const pts = points.map(toV).filter((point, i, all) => !i || point.distanceToSquared(all[i - 1]) > 1e-8);
    if (pts.length < 2) return pts;
    const run = {
      pts, r, label: opts.label || '', name: opts.label ?? opts.streamName ?? 'Process pipe',
      temperaturePoint: opts.temperaturePoint ?? pipeTemperaturePoints[opts.label] ?? null,
      surfaces: [],
    };
    pipeRuns.push(run);
    const finish = opts.finish ?? (opts.material === M.steel ? 'bare' : 'jacket');
    if (run.temperaturePoint) run.surfaces.push(...markHot(pts, r, run.name, run.temperaturePoint, finish));
    const group = opts.group ?? pipeGroup;
    const material = opts.material ?? M.pipe;
    for (let i = 0; i < pts.length - 1; i++) {
      seg(group, pts[i], pts[i + 1], r, material);
      if (i > 0) sphere(group, r * 1.04, material, pts[i].x, pts[i].y, pts[i].z, 12);
    }
    if (opts.flanges !== false) {
      for (const [p, q] of [[pts[0], pts[1]], [pts[pts.length - 1], pts[pts.length - 2]]]) {
        const d = new THREE.Vector3().subVectors(q, p).normalize();
        const end = p.clone().addScaledVector(d, 0.09);
        const f = seg(group, p, end, r * 1.75, M.flange, 16);
        if (f) f.userData.flange = true;
        if (run.temperaturePoint) run.surfaces.push(...markHot([p, end], r * 1.75, run.name + ' flange', run.temperaturePoint, 'flange'));
      }
    }
    // Labels on the longest segments
    if (opts.label) {
      const segsByLen = [];
      for (let i = 0; i < pts.length - 1; i++) segsByLen.push({ i, len: pts[i].distanceTo(pts[i + 1]) });
      segsByLen.sort((a, b) => b.len - a.len);
      const maxLabels = opts.maxLabels ?? 2;
      let placed = 0;
      for (const s of segsByLen) {
        if (placed >= maxLabels || s.len < 2.2) break;
        const a = pts[s.i];
        const b = pts[s.i + 1];
        if (s.len > 18) {
          for (const t of [0.25, 0.75]) {
            const mid = a.clone().lerp(b, t);
            const dir = new THREE.Vector3().subVectors(b, a).normalize();
            labelSleeve(mid.clone().addScaledVector(dir, -1.5), mid.clone().addScaledVector(dir, 1.5), r, opts.label, opts.style);
          }
        } else {
          labelSleeve(a, b, r, opts.label, opts.style);
        }
        placed++;
      }
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (Math.abs(a.y - b.y) > 1e-3) continue;
      const y = a.y;
      const len = a.distanceTo(b);
      if (!opts.noSupports && y < 5.2 && len > 3.5) {
        const n = Math.floor(len / 5);
        for (let k = 1; k <= n; k++) {
          const p = a.clone().lerp(b, k / (n + 1));
          pipeSupport(p.x, y, p.z, r);
        }
      }
    }
    if (!opts.noCollide) {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const pad = r + (opts.collisionPadding ?? 0.06);
        addCollider(Math.min(a.x, b.x) - pad, Math.max(a.x, b.x) + pad, Math.min(a.z, b.z) - pad, Math.max(a.z, b.z) + pad,
          Math.min(a.y, b.y) - r - 0.05, Math.max(a.y, b.y) + r + 0.05);
      }
    }
    return pts;
  }

  // ---- valves & instruments ------------------------------------------------
  const fieldValves = {};
  /**
   * Gate (block) valve. With opts.id it becomes an operable field valve:
   * the handwheel turns when it is opened/closed and a lamp shows the position.
   */
  function gateValve(p, pos, dir, up, r, opts = {}) {
    const g = new THREE.Group();
    cyl(g, r * 1.35, r * 3.0, M.valve, 0, 0, 0, 'x', 16);
    for (const s of [-1, 1]) cyl(g, r * 1.85, 0.08, M.flange, s * r * 1.55, 0, 0, 'x', 16);
    cyl(g, r * 0.85, r * 2.6, M.valve, 0, r * 2.2, 0, 'y', 12);
    box(g, r * 2.0, 0.06, r * 1.1, M.valve, 0, r * 3.5, 0);
    cyl(g, 0.022, r * 2.0, M.steel, 0, r * 4.4, 0, 'y', 6);
    const wr = Math.max(0.16, r * 1.5);
    const wheel = new THREE.Group();
    wheel.position.y = r * 5.2;
    torus(wheel, wr, 0.026, M.wheel, 0, 0, 0);
    box(wheel, wr * 2, 0.03, 0.03, M.wheel, 0, 0, 0);
    box(wheel, 0.03, 0.03, wr * 2, M.wheel, 0, 0, 0);
    box(wheel, 0.05, 0.05, 0.05, M.guard, wr * 0.9, 0.03, 0);
    g.add(wheel);
    g.position.copy(toV(pos));
    orient(g, dir, up);
    p.add(g);
    colliderFrom(g);
    if (opts.id) {
      wheel.userData.dynamic = true;
      const lampMat = new THREE.MeshStandardMaterial({ color: '#22c55e', emissive: '#22c55e', emissiveIntensity: 1.0 });
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), lampMat);
      lamp.position.set(r * 1.2, r * 3.6, 0);
      g.add(lamp);
      const c = makeCanvas(256, 80);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#facc15'; ctx.fillRect(0, 0, 256, 80);
      ctx.fillStyle = '#111'; ctx.font = 'bold 40px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(opts.tag || opts.id, 128, 42, 240);
      const tagMat = new THREE.MeshStandardMaterial({ map: canvasTex(c), side: THREE.DoubleSide });
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.11), tagMat);
      plate.position.set(0, r * 3.0, r * 1.0 + 0.02);
      g.add(plate);
      fieldValves[opts.id] = { wheel, lampMat, open: true, spin: 0, label: opts.label || opts.id, tag: opts.tag || opts.id };
      proximity.push({ id: opts.id, kind: 'valve', pos: V(opts.stand[0], opts.stand[2] || 0, opts.stand[1]), target: wheel.getWorldPosition(new THREE.Vector3()), radius: 1.5 });
    }
    return g;
  }

  function checkValve(p, pos, dir, up, r) {
    const g = new THREE.Group();
    cyl(g, r * 1.35, r * 3.4, M.valve, 0, 0, 0, 'x', 16);
    for (const s of [-1, 1]) cyl(g, r * 1.85, 0.08, M.flange, s * r * 1.75, 0, 0, 'x', 16);
    box(g, r * 1.9, r * 0.9, r * 1.9, M.valve, 0, r * 1.3, 0);
    box(g, r * 2.1, 0.06, r * 2.1, M.flange, 0, r * 1.78, 0);
    g.position.copy(toV(pos));
    orient(g, dir, up);
    p.add(g);
    colliderFrom(g);
    return g;
  }

  function strainer(p, pos, dir, r) {
    const g = new THREE.Group();
    cyl(g, r * 1.3, r * 2.6, M.valve, 0, 0, 0, 'x', 14);
    const leg = cyl(g, r * 0.9, r * 2.4, M.valve, r * 0.6, -r * 1.2, 0, 'y', 12);
    leg.rotation.z = 0.7;
    for (const s of [-1, 1]) cyl(g, r * 1.8, 0.08, M.flange, s * r * 1.35, 0, 0, 'x', 16);
    g.position.copy(toV(pos));
    orient(g, dir, V(0, 1, 0));
    p.add(g);
    colliderFrom(g);
  }

  /** Line leaving (or entering) the unit at grade: riser to `topY`, B/L block valve and a grade sleeve. */
  function batteryLimit(x, z, topY, r, style) {
    pipe([[x, topY, z], [x, 0.05, z]], r, { style, flanges: false, noSupports: true });
    gateValve(pipeGroup, [x, 1.35, z], V(0, 1, 0), V(1, 0, 0), r);
    cyl(pipeGroup, r + 0.14, 0.3, M.concrete, x, 0.15, z, 'y', 16);
  }
  function tagPlate(p, text, x, y, z, rotY = 0, w = 0.5, h = 0.18) {
    const c = makeCanvas(256, 96);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 248, 88);
    ctx.fillStyle = '#111';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 50, 236);
    const mat = new THREE.MeshStandardMaterial({ map: canvasTex(c), roughness: 0.5 });
    const plate = plane(p, w, h, mat, x, y, z, rotY);
    box(plate, w, h, 0.020, M.frame, 0, 0, -0.011);
    return plate;
  }

  function vesselPlate(p, text, x, y, z, radius, width, height) {
    const faceZ = z + radius + 0.028;
    const span = Math.min(width * 0.32, radius * 0.36);
    const shellZ = z + Math.sqrt(radius * radius - span * span);
    for (const offset of [-span, span]) {
      box(p, 0.09, height * 0.62, faceZ - shellZ, M.steel, x + offset, y, (faceZ + shellZ) / 2 - 0.012);
    }
    return tagPlate(p, text, x, y, faceZ, 0, width, height);
  }

  function controlValve(p, pos, dir, up, r, tag) {
    const g = new THREE.Group();
    const body = sphere(g, r * 1.55, M.valve, 0, 0, 0, 16);
    body.scale.set(1.3, 1, 1);
    for (const s of [-1, 1]) cyl(g, r * 1.85, 0.08, M.flange, s * r * 1.95, 0, 0, 'x', 16);
    cyl(g, r * 0.6, r * 1.2, M.valve, 0, r * 1.7, 0, 'y', 12);
    const yb = r * 2.3;
    for (const s of [-1, 1]) box(g, 0.045, 0.5, 0.045, M.steel, s * r * 0.6, yb + 0.25, 0);
    cyl(g, 0.02, 0.5, M.steel, 0, yb + 0.25, 0, 'y', 6);
    const ya = yb + 0.5;
    cyl(g, 0.38, 0.1, M.actuator, 0, ya + 0.05, 0, 'y', 24);
    cyl(g, 0.38, 0.22, M.actuator, 0, ya + 0.21, 0, 'y', 24, 0.2);
    cyl(g, 0.1, 0.16, M.actuator, 0, ya + 0.4, 0, 'y', 12);
    box(g, 0.16, 0.22, 0.14, M.instrument, r * 0.6 + 0.16, yb + 0.28, 0);
    cyl(g, 0.045, 0.02, M.white, r * 0.6 + 0.16, yb + 0.3, 0.08, 'z', 12);
    const bracketDepth = r * 0.6 + 0.027;
    box(g, 0.42, 0.13, bracketDepth, M.steel, 0, yb + 0.06, bracketDepth / 2);
    tagPlate(g, tag, 0, yb + 0.06, bracketDepth + 0.013, 0, 0.42, 0.13);
    g.position.copy(toV(pos));
    orient(g, dir, up);
    p.add(g);
    colliderFrom(g);
    return g;
  }

  function lcdCanvasDraw(ctx, w, h, tag, value, unit) {
    ctx.fillStyle = '#1c2430';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#a8c49a';
    ctx.fillRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#16210f';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = 'bold 30px monospace';
    ctx.fillText(tag, 22, 16);
    ctx.textAlign = 'right';
    ctx.font = 'bold 74px monospace';
    ctx.fillText(value, w - 24, 52);
    ctx.font = 'bold 30px monospace';
    ctx.fillText(unit, w - 24, h - 46);
  }

  function makeLcd(tag, unit) {
    const c = makeCanvas(320, 180);
    const ctx = c.getContext('2d');
    lcdCanvasDraw(ctx, 320, 180, tag, '---', unit);
    const tex = canvasTex(c);
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.35, roughness: 0.4 });
    return {
      mat,
      set(value) {
        lcdCanvasDraw(ctx, 320, 180, tag, value, unit);
        tex.needsUpdate = true;
      },
    };
  }

  /** Orifice flow element + DP transmitter + field indicator (FT-101 / FI-101). */
  function orificeMeter(p, pos, r, tag) {
    const g = new THREE.Group();
    for (const s of [-1, 1]) cyl(g, r * 2.0, 0.1, M.flange, s * 0.07, 0, 0, 'x', 18);
    box(g, 0.02, r * 1.4, 0.16, M.steel, 0, r * 2.4, 0);
    for (const s of [-1, 1]) seg(g, [s * 0.07, r * 2, 0.1], [s * 0.07, 0.72, 0.1], 0.012, M.steel, 6);
    box(g, 0.22, 0.1, 0.12, M.steel, 0, 0.76, 0.1);
    cyl(g, 0.085, 0.3, M.instrument, 0, 0.92, 0.1, 'x', 14);
    cyl(g, 0.09, 0.08, M.instrument, 0, 0.92, 0.22, 'z', 14);
    const lcd = makeLcd(tag.replace('FT', 'FI'), 't/h');
    // Large field indicator on its own stand for readability
    const st = new THREE.Group();
    cyl(st, 0.04, 1.6, M.steel, 0, 0.8, 0, 'y', 8);
    box(st, 0.62, 0.42, 0.12, M.instrument, 0, 1.72, 0);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.26), lcd.mat);
    face.position.set(0, 1.72, 0.065);
    st.add(face);
    tagPlate(st, tag.replace('FT', 'FI'), 0, 1.89, 0.072, 0, 0.4, 0.08);
    st.position.set(0, -toV(pos).y, 0.9);
    g.position.copy(toV(pos));
    p.add(g);
    colliderFrom(g);
    g.add(st);
    const pp = toV(pos);
    addCollider(pp.x - 0.33, pp.x + 0.33, pp.z + 0.82, pp.z + 0.98, 0, 2.3);
    return lcd;
  }

  function gaugeCanvas(maxVal, unit) {
    const c = makeCanvas(128, 128);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath(); ctx.arc(64, 64, 62, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#111'; ctx.lineWidth = 4; ctx.stroke();
    ctx.lineWidth = 2;
    for (let i = 0; i <= 10; i++) {
      const a = (-225 + i * 27) * Math.PI / 180;
      ctx.beginPath();
      ctx.moveTo(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50);
      ctx.lineTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58);
      ctx.stroke();
    }
    ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(64, 64, 54, (-225 + 230) * Math.PI / 180, 45 * Math.PI / 180); ctx.stroke();
    ctx.fillStyle = '#111'; ctx.font = 'bold 16px Arial'; ctx.textAlign = 'center';
    ctx.fillText(`0-${maxVal} ${unit}`, 64, 100);
    return c;
  }

  /** Dial pressure gauge facing `rotY`; returns needle pivot to animate. */
  function pressureGauge(p, x, y, z, rotY, maxVal) {
    const g = new THREE.Group();
    cyl(g, 0.015, 0.25, M.steel, 0, -0.14, 0, 'y', 6);
    cyl(g, 0.1, 0.05, M.black, 0, 0, 0, 'z', 18);
    const faceMat = new THREE.MeshStandardMaterial({ map: canvasTex(gaugeCanvas(maxVal, 'bar')), roughness: 0.4 });
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.088, 24), faceMat);
    face.position.z = 0.027;
    g.add(face);
    const pivot = new THREE.Group();
    pivot.position.z = 0.03;
    pivot.userData.dynamic = true;
    const needle = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.075, 0.004), M.redPaint);
    needle.position.y = 0.032;
    pivot.add(needle);
    g.add(pivot);
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    p.add(g);
    return { pivot, max: maxVal, value: 0 };
  }

  // ---- rotating equipment --------------------------------------------------
  /**
   * API-style horizontal end-suction centrifugal pump with motor on a baseplate.
   * Local frame: shaft along +X (pump at -X, motor at +X).
   */
  function buildPump(parent, { x, z, rotY = 0, s = 1, tag }) {
    const g = new THREE.Group();
    box(g, 4.4, 0.3, 1.5, M.concrete, 0, 0.15, 0);
    box(g, 4.1, 0.16, 1.15, M.struct, 0, 0.38, 0);
    box(g, 4.1, 0.06, 0.06, M.struct, 0, 0.48, 0.55);
    box(g, 4.1, 0.06, 0.06, M.struct, 0, 0.48, -0.55);
    // Pump end
    box(g, 0.55, 0.42, 0.85, M.pumpCasing, -1.25, 0.67, 0);
    cyl(g, 0.58, 0.5, M.pumpCasing, -1.25, 1.12, 0, 'x', 28);
    cyl(g, 0.62, 0.22, M.pumpCasing, -1.25, 1.12, 0, 'x', 28);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      cyl(g, 0.035, 0.56, M.steel, -1.25, 1.12 + Math.sin(a) * 0.55, Math.cos(a) * 0.55, 'x', 6);
    }
    cyl(g, 0.17, 0.42, M.pumpCasing, -1.25, 1.76, 0, 'y', 16);
    cyl(g, 0.3, 0.08, M.flange, -1.25, 1.95, 0, 'y', 18);
    cyl(g, 0.2, 0.45, M.pumpCasing, -1.72, 1.12, 0, 'x', 16);
    cyl(g, 0.33, 0.08, M.flange, -1.95, 1.12, 0, 'x', 18);
    cyl(g, 0.23, 0.85, M.pumpCasing, -0.58, 1.12, 0, 'x', 16);
    cyl(g, 0.06, 0.14, M.glassIn, -0.6, 1.42, 0.18, 'y', 8);
    // Coupling guard
    cyl(g, 0.25, 0.55, M.guard, 0.12, 1.12, 0, 'x', 16);
    box(g, 0.55, 0.06, 0.5, M.guard, 0.12, 0.87, 0);
    // Motor
    cyl(g, 0.48, 1.5, M.motor, 1.22, 1.12, 0, 'x', 28);
    for (let k = 0; k < 9; k++) cyl(g, 0.515, 0.045, M.motor, 0.6 + k * 0.155, 1.12, 0, 'x', 28);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      box(g, 1.4, 0.05, 0.05, M.motorDark, 1.22, 1.12 + Math.sin(a) * 0.5, Math.cos(a) * 0.5);
    }
    box(g, 1.2, 0.3, 0.9, M.motor, 1.22, 0.62, 0);
    box(g, 0.38, 0.32, 0.36, M.motor, 1.0, 1.75, 0);
    seg(g, [1.0, 1.6, 0.2], [1.0, 0.5, 0.55], 0.04, M.steel, 8);
    cyl(g, 0.5, 0.32, M.motorDark, 2.12, 1.12, 0, 'x', 28);
    torus(g, 0.46, 0.02, M.steel, 2.29, 1.12, 0, 0).rotation.y = Math.PI / 2;
    const fan = new THREE.Group();
    fan.userData.dynamic = true;
    fan.position.set(2.27, 1.12, 0);
    for (let b = 0; b < 6; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.36, 0.1), M.black);
      blade.position.y = 0.2;
      const holder = new THREE.Group();
      holder.rotation.x = (b / 6) * Math.PI * 2;
      holder.add(blade);
      fan.add(holder);
    }
    cyl(fan, 0.07, 0.05, M.steel, 0, 0, 0, 'x', 10);
    g.add(fan);
    tagPlate(g, tag, 1.22, 1.12, 0.53, 0, 0.6, 0.18);
    tagPlate(g, tag, 1.22, 1.12, -0.53, Math.PI, 0.6, 0.18);

    g.scale.setScalar(s);
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    parent.add(g);
    g.updateMatrixWorld(true);
    const world = (lx, ly, lz) => g.localToWorld(V(lx, ly, lz));
    return {
      group: g,
      fan,
      suction: world(-1.99, 1.12, 0),
      discharge: world(-1.25, 1.99, 0),
    };
  }

  /** Local control station with START (green) & STOP (red) push buttons. */
  function buildLCS(parent, x, z, rotY, tag) {
    const g = new THREE.Group();
    cyl(g, 0.05, 1.25, M.steel, 0, 0.62, -0.05, 'y', 8);
    box(g, 0.32, 0.04, 0.32, M.concreteDark, 0, 0.02, -0.05);
    box(g, 0.38, 0.5, 0.16, std('#cbd2d9', 0.3, 0.5), 0, 1.38, 0);
    const c = makeCanvas(192, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(0, 0, 192, 256);
    ctx.fillStyle = '#111';
    ctx.font = 'bold 34px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(tag, 96, 40);
    ctx.font = 'bold 22px Arial';
    ctx.fillStyle = '#15803d';
    ctx.fillText('START', 52, 222);
    ctx.fillStyle = '#b91c1c';
    ctx.fillText('STOP', 140, 222);
    ctx.fillStyle = '#111';
    ctx.font = '16px Arial';
    ctx.fillText('RUN', 96, 78);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.48), new THREE.MeshStandardMaterial({ map: canvasTex(c), roughness: 0.6 }));
    face.position.set(0, 1.38, 0.082);
    g.add(face);
    const lampMat = new THREE.MeshStandardMaterial({ color: '#22c55e', emissive: '#22c55e', emissiveIntensity: 1.2 });
    const lamp = sphere(g, 0.03, lampMat, 0, 1.52, 0.09, 10);
    lamp.userData.dynamic = true;
    const startBtn = cyl(g, 0.045, 0.05, std('#16a34a', 0.2, 0.4, { emissive: '#14532d', emissiveIntensity: 0.4 }), -0.09, 1.34, 0.105, 'z', 16);
    startBtn.userData.dynamic = true;
    const stopBtn = cyl(g, 0.06, 0.06, std('#dc2626', 0.2, 0.4, { emissive: '#7f1d1d', emissiveIntensity: 0.4 }), 0.09, 1.34, 0.11, 'z', 16);
    stopBtn.userData.dynamic = true;
    const guardRing = torus(g, 0.07, 0.012, M.guard, 0.09, 1.34, 0.09, 0);
    guardRing.rotation.x = 0;
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    parent.add(g);
    return { group: g, lampMat, startBtn, stopBtn, baseZ: { start: 0.105, stop: 0.11 }, press: { start: -Infinity, stop: -Infinity } };
  }

  // ---- structural helpers ---------------------------------------------------
  function ladder(p, x, z, y0, y1, rotY, cage = true) {
    const g = new THREE.Group();
    const h = y1 - y0;
    for (const s of [-0.22, 0.22]) box(g, 0.05, h, 0.06, M.rail, s, y0 + h / 2, 0);
    for (let y = y0 + 0.3; y < y1; y += 0.3) box(g, 0.44, 0.03, 0.03, M.rail, 0, y, 0);
    box(g, 0.025, h + 0.35, 0.025, M.steel, 0, y0 + h / 2 + 0.175, 0.07);
    if (cage && h > 3) {
      for (let y = y0 + 2.4; y <= y1; y += 0.9) {
        const hoop = torus(g, 0.36, 0.018, M.rail, 0, y, 0.36, Math.PI / 2, Math.PI);
        hoop.rotation.z = 0;
      }
      for (const a of [0.25, 0.6, 1.0, 1.4, 1.75]) {
        const angle = a * Math.PI / 2;
        box(g, 0.025, h - 2.4, 0.025, M.rail, Math.cos(angle * 1.0) * 0.36, y0 + 2.4 + (h - 2.4) / 2, 0.36 + Math.sin(angle) * 0.36);
      }
    }
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    p.add(g);
    return g;
  }

  function handrail(p, [x0, y0, z0], [x1, y1, z1], { toeBoard = false, treads = 0 } = {}) {
    const length = Math.hypot(x1 - x0, z1 - z0);
    if (length < 0.04) return;
    for (const height of [0.55, 1.05]) {
      seg(p, [x0, y0 + height, z0], [x1, y1 + height, z1], 0.025, M.rail, 6);
    }
    const bays = Math.ceil(length / 1.5);
    for (let i = 0; i <= bays; i++) {
      const t = i / bays;
      const baseT = treads ? (Math.min(treads - 1, Math.floor(t * treads)) + 0.5) / treads : t;
      const baseY = y0 + (y1 - y0) * baseT;
      const topY = y0 + (y1 - y0) * t + 1.05;
      box(p, 0.04, topY - baseY, 0.04, M.rail, x0 + (x1 - x0) * t, (baseY + topY) / 2, z0 + (z1 - z0) * t);
    }
    if (toeBoard) {
      box(p, Math.abs(x1 - x0) || 0.03, 0.1, Math.abs(z1 - z0) || 0.03, M.rail, (x0 + x1) / 2, y0 + 0.05, (z0 + z1) / 2);
    }
  }

  /**
   * Guardrail along a straight edge (axis-aligned): top rail 1.1 m, knee rail 0.55 m, posts ≤ 1.5 m apart
   * and a 150 mm toe plate. `collide` makes it a solid edge so nobody walks off the platform.
   */
  function guardRail(p, a, b, y, collide = false) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.05) return;
    for (const hy of [0.55, 1.1]) seg(p, [a[0], y + hy, a[1]], [b[0], y + hy, b[1]], 0.025, M.rail, 6);
    const n = Math.max(1, Math.round(len / 1.5));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      box(p, 0.05, 1.1, 0.05, M.rail, a[0] + (b[0] - a[0]) * t, y + 0.55, a[1] + (b[1] - a[1]) * t);
    }
    box(p, Math.abs(b[0] - a[0]) || 0.02, 0.15, Math.abs(b[1] - a[1]) || 0.02, M.rail, (a[0] + b[0]) / 2, y + 0.075, (a[1] + b[1]) / 2);
    if (collide) {
      addCollider(Math.min(a[0], b[0]) - 0.04, Math.max(a[0], b[0]) + 0.04, Math.min(a[1], b[1]) - 0.04, Math.max(a[1], b[1]) + 0.04, y - 0.1, y + 1.15);
    }
  }
  /**
   * Guardrails round a rectangular platform. `skip` lists edges left open ('n', 's', 'w', 'e') or
   * openings `{ e: 's', from, to }` (along the edge) where a stair or ladder arrives.
   */
  function handrailBox(p, x0, x1, z0, z1, y, skip = [], { collide = false } = {}) {
    const edges = [
      ['n', [x0, z0], [x1, z0], 'x'],
      ['s', [x0, z1], [x1, z1], 'x'],
      ['w', [x0, z0], [x0, z1], 'z'],
      ['e', [x1, z0], [x1, z1], 'z'],
    ];
    for (const [id, a, b, ax] of edges) {
      if (skip.includes(id)) continue;
      const gaps = skip.filter((g) => typeof g === 'object' && g.e === id).sort((g, h) => g.from - h.from);
      const i0 = ax === 'x' ? 0 : 1;
      let cur = a[i0];
      const at = (v) => (ax === 'x' ? [v, a[1]] : [a[0], v]);
      for (const g of gaps) {
        if (g.from > cur) guardRail(p, at(cur), at(g.from), y, collide);
        cur = Math.max(cur, g.to);
      }
      if (b[i0] > cur) guardRail(p, at(cur), at(b[i0]), y, collide);
    }
  }

  function platformArc(p, cx, cz, y, rIn, rOut, thetaStart, thetaLen) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 32, 1, thetaStart, thetaLen), M.grating);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(cx, y, cz);
    ring.castShadow = true;
    p.add(ring);
    for (const hy of [0.55, 1.05]) {
      const holder = new THREE.Group();
      holder.rotation.x = -Math.PI / 2;
      holder.position.set(cx, y + hy, cz);
      const t = new THREE.Mesh(new THREE.TorusGeometry(rOut - 0.04, 0.025, 6, 40, thetaLen), M.rail);
      t.rotation.z = thetaStart;
      holder.add(t);
      p.add(holder);
    }
    const n = Math.max(3, Math.round((thetaLen * rOut) / 1.4));
    for (let i = 0; i <= n; i++) {
      const th = thetaStart + (thetaLen * i) / n;
      box(p, 0.04, 1.05, 0.04, M.rail, cx + Math.cos(th) * (rOut - 0.04), y + 0.53, cz - Math.sin(th) * (rOut - 0.04));
    }
    // Support brackets
    for (let i = 0; i <= 4; i++) {
      const th = thetaStart + (thetaLen * i) / 4;
      seg(p, [cx + Math.cos(th) * rIn, y - 0.6, cz - Math.sin(th) * rIn], [cx + Math.cos(th) * rOut, y - 0.02, cz - Math.sin(th) * rOut], 0.035, M.struct, 6);
    }
  }

  /** Horizontal pressure vessel with ellipsoidal heads along X or Z. */
  function hVessel(p, x, y, z, len, r, axis, mat, saddles = true) {
    cyl(p, r, len, mat, x, y, z, axis, 28);
    for (const s of [-1, 1]) {
      const h = sphere(p, r, mat, x + (axis === 'x' ? s * len / 2 : 0), y, z + (axis === 'z' ? s * len / 2 : 0), 24);
      if (axis === 'x') h.scale.set(0.45, 1, 1);
      else h.scale.set(1, 1, 0.45);
    }
    if (saddles) {
      for (const s of [-0.32, 0.32]) {
        const sx = x + (axis === 'x' ? s * len : 0);
        const sz = z + (axis === 'z' ? s * len : 0);
        const hh = y - r * 0.55;
        box(p, axis === 'x' ? 0.4 : r * 1.7, hh, axis === 'x' ? r * 1.7 : 0.4, M.concrete, sx, hh / 2, sz);
      }
    }
  }

  /** Shell & tube exchanger along X from x0 (channel end) to x1. */
  function shellTube(p, x0, x1, y, z, r) {
    const chLen = 0.9;
    cyl(p, r * 1.05, chLen, M.cladding, x0 + chLen / 2, y, z, 'x', 24);
    for (const fx of [x0 + 0.05, x0 + chLen - 0.05, x0 + chLen + 0.08]) cyl(p, r * 1.25, 0.1, M.flange, fx, y, z, 'x', 24);
    const sh = sphere(p, r * 1.05, M.cladding, x0, y, z, 20);
    sh.scale.set(0.35, 1, 1);
    cyl(p, r, x1 - x0 - chLen, M.cladding, (x0 + chLen + x1) / 2, y, z, 'x', 24);
    const hd = sphere(p, r, M.cladding, x1, y, z, 20);
    hd.scale.set(0.4, 1, 1);
    for (let xx = x0 + chLen + 0.8; xx < x1 - 0.3; xx += 1.0) cyl(p, r + 0.012, 0.04, M.steel, xx, y, z, 'x', 24);
  }

  /** Pipe crossover stile: steps over a low pipe running along X (crossing in Z). */
  function crossover(x, z, topY, width = 1.0) {
    const g = new THREE.Group();
    const half = width / 2;
    const n = Math.ceil(topY / 0.3);
    const rise = topY / n;
    for (let i = 0; i < n; i++) {
      const y = rise * (i + 1);
      box(g, width, 0.05, 0.28, M.grating, x, y, z + 1.6 - i * 0.32);
      box(g, width, 0.05, 0.28, M.grating, x, y, z - 1.6 + i * 0.32);
    }
    box(g, width, 0.06, 0.9, M.grating, x, topY, z);
    for (const sx of [-half, half]) {
      seg(g, [x + sx, 1.0, z + 1.75], [x + sx, topY + 1.0, z + 0.45], 0.025, M.rail, 6);
      seg(g, [x + sx, topY + 1.0, z + 0.45], [x + sx, topY + 1.0, z - 0.45], 0.025, M.rail, 6);
      seg(g, [x + sx, topY + 1.0, z - 0.45], [x + sx, 1.0, z - 1.75], 0.025, M.rail, 6);
      for (const pz of [z + 1.75, z - 1.75]) box(g, 0.04, 1.0, 0.04, M.rail, x + sx, 0.5, pz);
    }
    optimize(g);
    scene.add(g);
    // solid side handrails: the stile can only be entered from its ends
    for (const sx of [x - half - 0.06, x + half + 0.06]) addCollider(sx - 0.04, sx + 0.04, z - 1.75, z + 1.75);
    addStair(x - half, x + half, z + 0.45, z + 1.8, 'z', z + 1.8, z + 0.45, 0, topY);
    addFloor(x - half, x + half, z - 0.45, z + 0.45, topY);
    addStair(x - half, x + half, z - 1.8, z - 0.45, 'z', z - 0.45, z - 1.8, topY, 0);
  }

  // =========================================================================
  // PIPE RACK (z = -14) from flare corridor to utility area
  // =========================================================================
  const rack = new THREE.Group();
  for (let x = -50; x <= 52; x += 6) {
    for (const zc of [-16, -12]) {
      box(rack, 0.3, 7.6, 0.3, M.struct, x, 3.8, zc);
      box(rack, 0.6, 0.3, 0.6, M.concrete, x, 0.15, zc);
      addCollider(x - 0.25, x + 0.25, zc - 0.25, zc + 0.25, 0, 7.7);
    }
    for (const by of [5.2, 6.7]) box(rack, 0.25, 0.25, 4.3, M.struct, x, by, -14);
    box(rack, 0.25, 0.25, 4.3, M.struct, x, 7.6, -14);
  }
  for (const zc of [-16, -12]) {
    box(rack, 102, 0.2, 0.2, M.struct, 1, 7.6, zc);
    box(rack, 102, 0.18, 0.18, M.struct, 1, 4.0, zc);
  }
  for (let x = -50; x < 52; x += 18) {
    for (const zc of [-16, -12]) seg(rack, [x, 0.3, zc], [x + 6, 4.0, zc], 0.07, M.struct, 6);
  }
  optimize(rack);
  scene.add(rack);

  // =========================================================================
  // T-101A/B CRUDE TANK FARM
  // =========================================================================
  const tankGroup = new THREE.Group();
  for (const [pos, sz] of [
    [[-47, 0.6, -13], [14, 1.2, 0.4]],
    [[-47, 0.6, 11.5], [14, 1.2, 0.4]],
    [[-54, 0.6, -0.75], [0.4, 1.2, 24.5]],
    [[-40, 0.6, -0.75], [0.4, 1.2, 24.5]],
  ]) {
    box(tankGroup, sz[0], sz[1], sz[2], M.concrete, pos[0], pos[1], pos[2]);
  }
  addCollider(-54.3, -53.7, -13.3, 11.8, 0, 1.2);
  addCollider(-54.3, -39.7, -13.3, -12.7, 0, 1.2);
  addCollider(-54.3, -39.7, 11.2, 11.8, 0, 1.2);
  // East wall with a gap where the access stair crosses it (z -0.1 … 1.1)
  addCollider(-40.3, -39.7, -13.3, -0.3, 0, 1.2);
  addCollider(-40.3, -39.7, 1.3, 11.8, 0, 1.2);
  // Bund access stair: steps up along the corridor (z 3.2 → 1.4), landing over the wall top,
  // then steps down inside the bund (x -40.3 → -42.1)
  for (let i = 0; i < 4; i++) {
    const h = 0.3 * (i + 1);
    box(tankGroup, 1.2, h, 0.45, M.concreteDark, -39.0, h / 2, 2.98 - i * 0.45);
    box(tankGroup, 0.45, h, 1.6, M.concreteDark, -42.0 + i * 0.45, h / 2, 0.5);
  }
  box(tankGroup, 1.9, 1.2, 1.7, M.concreteDark, -39.35, 0.6, 0.55);
  seg(tankGroup, [-38.4, 1.0, 3.2], [-38.4, 2.2, 1.4], 0.025, M.rail, 6);
  seg(tankGroup, [-38.4, 2.2, 1.4], [-38.4, 2.2, -0.3], 0.025, M.rail, 6);
  seg(tankGroup, [-38.4, 2.2, -0.3], [-40.3, 2.2, -0.3], 0.025, M.rail, 6);
  // north rail stops 0.6 m short of the stair foot so the north half of the bund (TK-6001B) is reachable
  seg(tankGroup, [-40.3, 2.2, -0.36], [-42.1, 1.0, -0.36], 0.025, M.rail, 6);
  seg(tankGroup, [-40.3, 2.2, 1.36], [-41.5, 1.4, 1.36], 0.025, M.rail, 6);
  addCollider(-38.45, -38.3, -0.3, 3.2);                      // outer handrail of the corridor steps
  addCollider(-40.3, -38.35, -0.4, -0.3);                     // landing south handrail
  addCollider(-39.7, -38.4, -0.3, 1.4, 0, 1.15);              // solid landing block (ground level)
  addCollider(-42.1, -40.3, -0.4, -0.32);   // inner stair rails
  addCollider(-41.5, -40.3, 1.32, 1.4);
  addStair(-39.65, -38.4, 1.4, 3.25, 'z', 3.25, 1.4, 0, 1.2);
  addFloor(-40.3, -38.4, -0.3, 1.4, 1.2);
  addStair(-42.1, -40.25, -0.3, 1.3, 'x', -40.25, -42.1, 1.2, 0);
  for (const [tid, tz, a0] of [['TK-6001A', -5.5, 0.6], ['TK-6001B', 4.5, -0.6]]) {
    const tx = -47;
    const R = 4.2;
    const H = 9;
    cyl(tankGroup, R + 0.25, 0.25, M.concreteDark, tx, 0.12, tz, 'y', 32);
    cyl(tankGroup, R, H, M.tank, tx, 0.25 + H / 2, tz, 'y', 40);
    for (let k = 1; k < 6; k++) cyl(tankGroup, R + 0.015, 0.05, M.steel, tx, 0.25 + k * 1.5, tz, 'y', 40);
    cyl(tankGroup, R + 0.12, 0.18, M.steel, tx, H + 0.1, tz, 'y', 40);
    const roof = cyl(tankGroup, R + 0.1, 0.9, M.tank, tx, H + 0.7, tz, 'y', 40, 0.35);
    roof.scale.y = 1;
    cyl(tankGroup, 0.25, 0.5, M.steel, tx, H + 1.35, tz, 'y', 12);
    cyl(tankGroup, 0.18, 0.4, M.steel, tx + 2, H + 0.9, tz + 1, 'y', 12);
    // Leave a gap in the roof guardrail where the spiral stair reaches it.
    const sweep = a0 > 0 ? 1.6 : -1.6;
    const exit = a0 + sweep;
    const roofRailR = R - 0.1;
    const roofRailY = H + 0.25 + 0.9 * (1 - (roofRailR - 0.35) / (R + 0.1 - 0.35));
    const roofOpening = 0.13;
    const railStart = exit + roofOpening;
    const railSweep = Math.PI * 2 - 2 * roofOpening;
    for (const height of [0.55, 1.05]) {
      const rail = torus(tankGroup, roofRailR, 0.025, M.rail, tx, roofRailY + height, tz, Math.PI / 2, railSweep);
      rail.rotation.z = railStart;
    }
    for (let i = 0; i <= 20; i++) {
      const a = railStart + railSweep * i / 20;
      box(tankGroup, 0.04, 1.05, 0.04, M.rail,
        tx + Math.cos(a) * roofRailR, roofRailY + 0.525, tz + Math.sin(a) * roofRailR);
    }
    // The spiral foot sits between the outlet lines, accessible from the bund stair.
    addCircle(tx, tz, R + 0.02, 0, H + 0.2);
    addSpiral(tx, tz, R + 0.05, R + 0.9, a0, a0 + sweep, 0.25, H + 0.2);
    addCone(tx, tz, R + 0.1, H + 0.25, H + 1.15);
    const spiralRailR = R + 0.82;
    for (let i = 0; i <= 30; i++) {
      const t = i / 30;
      const a = a0 + t * sweep;
      const y = 0.25 + t * (H - 0.05);
      const sx = tx + Math.cos(a) * (R + 0.45);
      const sz = tz + Math.sin(a) * (R + 0.45);
      const step = box(tankGroup, 0.8, 0.05, 0.3, M.grating, sx, y, sz);
      step.rotation.y = -a;
      if (i % 3 === 0) {
        box(tankGroup, 0.04, 1.05, 0.04, M.rail, tx + Math.cos(a) * spiralRailR, y + 0.525, tz + Math.sin(a) * spiralRailR);
      }
      if (i > 0) {
        const previous = a - sweep / 30;
        for (const height of [0.55, 1.05]) seg(tankGroup,
          [tx + Math.cos(previous) * spiralRailR, y - (H - 0.05) / 30 + height, tz + Math.sin(previous) * spiralRailR],
          [tx + Math.cos(a) * spiralRailR, y + height, tz + Math.sin(a) * spiralRailR],
          0.025, M.rail, 6);
      }
    }
    // Shell manway, nozzles, level gauge
    cyl(tankGroup, 0.4, 0.4, M.tank, tx - R - 0.1, 1.2, tz, 'x', 16);
    cyl(tankGroup, 0.5, 0.08, M.flange, tx - R - 0.3, 1.2, tz, 'x', 16);
    seg(tankGroup, [tx + R * 0.7, 0.6, tz - R * 0.72], [tx + R * 0.7, H, tz - R * 0.72], 0.05, M.steel, 8);
    // Tank name decal
    const c = signCanvas([tid], { bg: '#eceff2', fg: '#1e3a8a', border: '#eceff2', w: 512, h: 160 });
    const decal = new THREE.Mesh(
      new THREE.CylinderGeometry(R + 0.02, R + 0.02, 1.6, 32, 1, true, Math.PI / 2 - 0.55, 1.1),
      new THREE.MeshStandardMaterial({ map: canvasTex(c), transparent: true, roughness: 0.5 })
    );
    decal.position.set(tx, 6.5, tz);
    tankGroup.add(decal);
  }
  finishEquip(tankGroup, 'TK-6001', V(-47, 12.5, -0.5));
  proximity.push({ id: 'TK-6001', pos: V(-39, 0, -0.5), radius: 6 });

  // Tank outlet valves and suction header
  gateValve(pipeGroup, [-42.0, 1.12, -4.6], V(1, 0, 0), V(0, 1, 0), 0.2, { id: 'TKA', tag: 'XV-TKA', label: 'TK-6001A outlet valve', stand: [-41.8, -3.3] });
  gateValve(pipeGroup, [-42.0, 1.12, 6.0], V(1, 0, 0), V(0, 1, 0), 0.2, { id: 'TKB', tag: 'XV-TKB', label: 'TK-6001B outlet valve', stand: [-41.5, 4.75] });
  pipe([[-43.2, 1.12, -4.6], [-37.5, 1.12, -4.6], [-37.5, 1.12, 3.5]], 0.2, { label: 'CRUDE FROM TK-6001A', style: 'hc' });
  pipe([[-43.2, 1.12, 6.0], [-37.5, 1.12, 6.0], [-37.5, 1.12, 3.5]], 0.2, { label: 'CRUDE FROM TK-6001B', style: 'hc', flanges: false });
  // Shell outlet nozzles (reinforcing pad + flange) where the outlet lines leave the tanks
  for (const [nx, nz] of [[-42.9, -4.6], [-43.08, 6.0]]) {
    cyl(pipeGroup, 0.36, 0.12, M.tank, nx + 0.02, 1.12, nz, 'x', 18);
    cyl(pipeGroup, 0.27, 0.34, M.pipe, nx - 0.05, 1.12, nz, 'x', 16);
  }
  crossover(-38.73, 6.0, 1.7, 1.6);   // access to the bund stair between the two tank lines

  // =========================================================================
  // P-101A/B CRUDE CHARGE PUMPS (+ block valves, LCS, FV-101, FT-101)
  // =========================================================================
  const pumpGroup = new THREE.Group();
  const PX = -31;
  const pumps = {};
  for (const [pid, pz] of [['A', -1], ['B', 3.5]]) {
    const pmp = buildPump(pumpGroup, { x: PX, z: pz, tag: `P-6001${pid}` });
    box(pumpGroup, 1.55, 0.014, 0.07, M.rail, PX + 1.35, 0.018, pz + 2.75);
    addCollider(PX - 2.3, PX + 2.3, pz - 0.8, pz + 0.8);
    // Suction: header branch -> suction block valve -> strainer -> pump
    pipe([[-37.5, 1.12, pz], [pmp.suction.x, 1.12, pz]], 0.18, { label: 'SUCTION', style: 'hc', flanges: false });
    gateValve(pumpGroup, [-35.9, 1.12, pz], V(1, 0, 0), V(0, 1, 0), 0.18, { id: `SUC${pid}`, tag: `HV-${pid}1`, label: `P-6001${pid} suction block valve`, stand: [-35.9, pz + 1.15] });
    strainer(pumpGroup, [-34.6, 1.12, pz], V(1, 0, 0), 0.18);
    const gS = pressureGauge(pumpGroup, -33.5, 1.55, pz + 0.2, 0, 6);
    // Discharge: nozzle -> check valve -> discharge block valve -> header
    const d = pmp.discharge;
    pipe([[d.x, d.y, pz], [d.x, 3.9, pz]], 0.15, { flanges: false });
    checkValve(pumpGroup, [d.x, 2.45, pz], V(0, 1, 0), V(1, 0, 0), 0.15);
    gateValve(pumpGroup, [d.x, 3.2, pz], V(0, 1, 0), V(0, 0, 1), 0.15, { id: `DIS${pid}`, tag: `HV-${pid}2`, label: `P-6001${pid} discharge block valve`, stand: [d.x, pz + 1.25] });
    const gD = pressureGauge(pumpGroup, d.x + 0.22, 2.15, pz + 0.05, Math.PI / 2, 25);
    const lcs = buildLCS(pumpGroup, PX + 1.6, pz + 1.3, 0, `P-6001${pid}`);
    tagPlate(pumpGroup, `P-6001${pid} · LOCAL STATION`, PX + 1.6, 1.55, pz + 1.49, 0, 0.95, 0.19);
    tagPlate(pumpGroup, 'PI-6001S · SUCTION', -33.5, 1.8, pz + 0.24, 0, 0.70, 0.14);
    tagPlate(pumpGroup, 'PI-6001D · DISCHARGE', d.x + 0.28, 2.4, pz + 0.05, Math.PI / 2, 0.78, 0.14);
    addCollider(PX + 1.45, PX + 1.75, pz + 1.15, pz + 1.45);
    pumps[pid] = { ...pmp, lcs, gaugeS: gS, gaugeD: gD, spin: pid === 'A' ? 1 : 0 };
    proximity.push({ id: 'P-6001', kind: 'pump_lcs', pump: pid, pos: V(PX + 1.6, 0, pz + 2.0), target: V(PX + 1.6, 1.34, pz + 1.4), radius: 1.6 });
  }
  dyn.pumps = pumps;
  finishEquip(pumpGroup, 'P-6001', V(PX, 3.6, 1.25));
  proximity.push({ id: 'P-6001', pos: V(PX, 0, 1.25), radius: 5.5 });

  // Common discharge header -> FCV station (block valves, FV-101, bypass) -> FT-101 -> E-101
  pipe([
    [-32.25, 3.9, 3.5], [-32.25, 3.9, -3.2], [-28.3, 3.9, -3.2], [-28.3, 1.3, -3.2],
    [-18.6, 1.3, -3.2], [-18.6, 3.2, -3.2], [-16.6, 3.2, -3.2],
  ], 0.18, { label: 'CRUDE CHARGE 16"-P-6001', style: 'hc', maxLabels: 3 });
  const fcvGroup = new THREE.Group();
  gateValve(fcvGroup, [-26.9, 1.3, -3.2], V(1, 0, 0), V(0, 1, 0), 0.18, { id: 'FVIN', tag: 'HV-092A', label: 'FV-092 upstream isolation valve', stand: [-26.9, -1.9] });
  const fv101 = controlValve(fcvGroup, [-24.6, 1.3, -3.2], V(1, 0, 0), V(0, 1, 0), 0.18, 'FV-092');
  gateValve(fcvGroup, [-22.3, 1.3, -3.2], V(1, 0, 0), V(0, 1, 0), 0.18, { id: 'FVOUT', tag: 'HV-092B', label: 'FV-092 downstream isolation valve', stand: [-22.3, -1.9] });
  pipe([[-27.7, 1.3, -3.2], [-27.7, 1.3, -4.4], [-21.5, 1.3, -4.4], [-21.5, 1.3, -3.2]], 0.12, { label: 'BYPASS', style: 'hc', flanges: false, noSupports: true });
  gateValve(fcvGroup, [-24.6, 1.3, -4.4], V(1, 0, 0), V(0, 1, 0), 0.12, { id: 'FVBYP', tag: 'HV-092C', label: 'FV-092 bypass valve', stand: [-24.6, -5.7] });
  const ft101 = orificeMeter(fcvGroup, [-20.2, 1.3, -3.2], 0.18, 'FT-069');
  const fvLcd = makeLcd('FV-092 OUT', '% open');
  const fvPanel = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.24), fvLcd.mat);
  fvPanel.position.set(-24.6, 2.6, -2.62);
  fcvGroup.add(fvPanel);
  box(fcvGroup, 0.48, 0.3, 0.06, M.instrument, -24.6, 2.6, -2.67);
  cyl(fcvGroup, 0.04, 2.5, M.steel, -24.6, 1.25, -2.72, 'y', 8);
  optimize(fcvGroup);
  scene.add(fcvGroup);
  dyn.ft101 = ft101;
  dyn.fvLcd = fvLcd;
  void fv101;
  proximity.push({ id: 'FV-092', kind: 'instrument', pos: V(-24.6, 0, -1.9), radius: 2.0 });
  proximity.push({ id: 'FT-069', kind: 'instrument', pos: V(-20.2, 0, -1.6), radius: 1.8 });

  // =========================================================================
  // Generic process pump: spins when its CDU motor (S.eq[eqKey]) is running
  // =========================================================================
  dyn.procPumps = [];
  /** Local START/STOP station for a DCS pump (face towards +z by default); E at the stand point. */
  function localStation(parent, x, z, rotY, eq, tag, stand) {
    buildLCS(parent, x, z, rotY, tag);
    addCollider(x - 0.2, x + 0.2, z - 0.2, z + 0.2, 0, 1.7);
    proximity.push({ id: `LCS-${eq}`, kind: 'local_lcs', eq, tag, pos: V(stand[0], 0, stand[1]), target: V(x, 1.34, z), radius: 1.4 });
  }
  function procPump(parent, { x, z, rotY = 0, s = 0.6, tag, eqKey }) {
    const pm = buildPump(parent, { x, z, rotY, s, tag });
    const half = 2.2 * s;
    const cr = Math.abs(Math.sin(rotY)) > 0.5;
    addCollider(x - (cr ? 0.8 * s : half), x + (cr ? 0.8 * s : half), z - (cr ? half : 0.8 * s), z + (cr ? half : 0.8 * s), 0, 2.1 * s);
    dyn.procPumps.push({ fan: pm.fan, eqKey, spin: 0 });
    return pm;
  }
  function stairFlight(p, x0, x1, z0, z1, axis, a0, a1, y0, y1) {
    // visual treads + walkable surface
    const len = Math.abs(a1 - a0);
    const n = Math.max(2, Math.round(Math.abs(y1 - y0) / 0.22));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const a = a0 + (a1 - a0) * t;
      const y = y0 + (y1 - y0) * t;
      if (axis === 'x') box(p, len / n + 0.02, 0.05, z1 - z0, M.grating, a, y, (z0 + z1) / 2);
      else box(p, x1 - x0, 0.05, len / n + 0.02, M.grating, (x0 + x1) / 2, y, a);
    }
    const sides = axis === 'x' ? [z0, z1] : [x0, x1];
    for (const edge of sides) {
      if (axis === 'x') handrail(p, [a0, y0, edge], [a1, y1, edge], { treads: n });
      else handrail(p, [edge, y0, a0], [edge, y1, a1], { treads: n });
    }
    seg(p, axis === 'x' ? [a0, Math.max(0, y0 - 0.1), (z0 + z1) / 2] : [(x0 + x1) / 2, Math.max(0, y0 - 0.1), a0], axis === 'x' ? [a1, y1 - 0.1, (z0 + z1) / 2] : [(x0 + x1) / 2, y1 - 0.1, a1], 0.07, M.struct, 6);
    addStair(Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1), axis, a0, a1, y0, y1);
  }

  // =========================================================================
  // 100 PREHEAT & DESALTING
  // 3-level preheat structure: grade = cold train E-1101…E-1104 (2 branches),
  // level 1 (4.5 m) = hot train E-1105…E-1108, level 2 (8.5 m) = E-1109 / E-1134.
  // Desalters A-1101-D-01/D-02 + P-1101 boosters, P-1118 recycle, P-1119 wash water.
  // =========================================================================
  const exchGroup = new THREE.Group();
  const sx0 = -16.2, sx1 = -7.6, sz0 = -7.2, sz1 = 0.0;
  const L1 = 4.5, L2 = 8.5;
  const frameX0 = sx0 + 0.24, frameX1 = sx1 - 0.24;
  const frameZ0 = sz0 + 0.24, frameZ1 = sz1 - 0.12;
  const upperTie = L2 + 2.2;
  const columnHeight = upperTie + 0.11;
  for (const cx of [frameX0, (sx0 + sx1) / 2, frameX1]) {
    for (const cz of [frameZ0, (sz0 + sz1) / 2, frameZ1]) {
      box(exchGroup, 0.3, columnHeight, 0.3, M.struct, cx, columnHeight / 2, cz);
      box(exchGroup, 0.6, 0.2, 0.6, M.concrete, cx, 0.1, cz);
      addCollider(cx - 0.2, cx + 0.2, cz - 0.2, cz + 0.2);
    }
  }
  for (const y of [L1, L2]) {
    box(exchGroup, sx1 - sx0 + 0.3, 0.08, sz1 - sz0 + 0.3, M.grating, (sx0 + sx1) / 2, y, (sz0 + sz1) / 2);
    for (const cz of [frameZ0, frameZ1]) box(exchGroup, frameX1 - frameX0, 0.25, 0.22, M.struct, (sx0 + sx1) / 2, y - 0.16, cz);
    for (const cx of [frameX0, frameX1]) box(exchGroup, 0.22, 0.25, frameZ1 - frameZ0, M.struct, cx, y - 0.16, (sz0 + sz1) / 2);
    addFloor(sx0 - 0.15, sx1 + 0.15, sz0 - 0.15, sz1 + 0.15, y);
  }
  // Solid guardrails all round both levels, open only where the stair landings join
  handrailBox(exchGroup, sx0 - 0.15, sx1 + 0.15, sz0 - 0.15, sz1 + 0.15, L1, [{ e: 's', from: -14.85, to: -13.1 }], { collide: true });
  handrailBox(exchGroup, sx0 - 0.15, sx1 + 0.15, sz0 - 0.15, sz1 + 0.15, L2, [{ e: 's', from: -8.65, to: -7.45 }], { collide: true });
  // L1 landing: west + south rails (east side is where both flights meet it)
  guardRail(exchGroup, [-14.85, sz1 + 0.15], [-14.85, 2.25], L1, true);
  guardRail(exchGroup, [-14.85, 2.25], [-13.15, 2.25], L1, true);
  // L2 landing: east + south rails, west rail only beside the drop to the lower flight
  guardRail(exchGroup, [-7.55, sz1 + 0.15], [-7.55, 2.25], L2, true);
  guardRail(exchGroup, [-8.65, 2.25], [-7.55, 2.25], L2, true);
  guardRail(exchGroup, [-8.65, sz1 + 0.15], [-8.65, 1.15], L2, true);
  // Keep each post below its deck and the landing guardrails.
  for (const [x, z, level] of [[-14.72, 2.12, L1], [-14.72, 0.27, L1], [-7.68, 2.12, L2]]) {
    const top = level - 0.04;
    box(exchGroup, 0.16, top, 0.16, M.struct, x, top / 2, z);
    addCollider(x - 0.1, x + 0.1, z - 0.1, z + 0.1, 0, top);
  }
  for (const cz of [frameZ0, frameZ1]) box(exchGroup, frameX1 - frameX0, 0.22, 0.22, M.struct, (sx0 + sx1) / 2, upperTie, cz);
  // Exchanger shells (x from west channel to east head)
  const shell = (x0, x1, y, z, r, floorY) => {
    shellTube(exchGroup, x0, x1, y, z, r);
    for (const sx of [x0 + 1.4, x1 - 1.0]) box(exchGroup, 0.3, y - r - floorY, r * 1.6, M.struct, sx, floorY + (y - r - floorY) / 2, z);
    addCollider(x0 - 0.3, x1 + 0.4, z - r - 0.05, z + r + 0.05, floorY, y + r + 0.1);
  };
  // grade: cold train, branch A (z -5.4) and B (z -1.8), two shells stacked each
  for (const z of [-5.4, -1.8]) {
    shell(-15.4, -9.0, 1.05, z, 0.55, 0);
    shell(-15.4, -9.0, 2.35, z, 0.55, 1.6);
  }
  // level 1: hot train E-1105…E-1108
  // (shells kept north so a 1.2 m access aisle runs along the south edge from the stair landing)
  for (const z of [-6.4, -4.8, -3.2, -1.6]) shell(-15.4, -9.2, L1 + 0.85, z, 0.45, L1);
  // level 2: E-1109 and E-1134
  for (const z of [-5.4, -2.6]) shell(-15.4, -9.2, L2 + 0.9, z, 0.55, L2);
  // Equipment tag boards on each level
  const preheatPlateZ = frameZ1 + 0.122;
  tagPlate(exchGroup, 'E-1101…E-1104 COLD TRAIN', -12.2, L1 - 0.16, preheatPlateZ, 0, 2.6, 0.20);
  tagPlate(exchGroup, 'E-1105…E-1108 HOT TRAIN', -12.2, L2 - 0.16, preheatPlateZ, 0, 2.6, 0.20);
  tagPlate(exchGroup, 'E-1109 / E-1134', -12.2, upperTie, preheatPlateZ, 0, 2.0, 0.19);
  // Stair tower on the south face: grade → L1 (flight along -x), L1 → L2 (flight along +x)
  box(exchGroup, 1.75, 0.08, 2.2, M.grating, -13.975, L1, 1.15);
  box(exchGroup, 1.1, 0.08, 2.2, M.grating, -8.1, L2, 1.15);
  for (const [y, x0, x1] of [[L1, -14.63, -13.37], [L2, -8.41, -7.79]]) {
    for (const x of [x0, x1]) {
      box(exchGroup, 0.14, 0.20, 2.25 - frameZ1, M.struct, x, y - 0.14, (frameZ1 + 2.25) / 2);
    }
  }
  stairFlight(exchGroup, -13.15, -8.2, 0.1, 1.1, 'x', -8.2, -13.15, 0, L1);
  stairFlight(exchGroup, -13.15, -8.6, 1.2, 2.2, 'x', -13.15, -8.6, L1, L2);
  addFloor(-14.85, -13.1, 0.05, 2.25, L1);
  addFloor(-8.65, -7.55, 0.05, 2.25, L2);
  addCollider(-13.1, -8.65, 1.12, 1.18, 0, L2 + 1.2);      // rail between the flights
  addCollider(-14.9, -7.6, 2.25, 2.33, L1 - 0.2, L2 + 1.2); // outer rail of the upper flight
  addCollider(-13.1, -8.25, 0.02, 0.08, 0, L1 + 1.2);      // inner rail of the lower flight
  finishEquip(exchGroup, 'E-1101', V(-12.2, L2 + 3.2, -3.6));
  proximity.push({ id: 'E-1101', pos: V(-12.0, 0, -3.6), radius: 4.0 });

  // Crude through the cold train: split header → 2 branches → combined outlet → desalters
  pipe([[-16.6, 3.2, -3.2], [-16.6, 3.2, -5.4], [-16.6, 1.05, -5.4], [-16.0, 1.05, -5.4]], 0.15, { flanges: false });
  pipe([[-16.6, 3.2, -3.2], [-16.6, 3.2, -1.8], [-16.6, 1.05, -1.8], [-16.0, 1.05, -1.8]], 0.15, { flanges: false, noSupports: true });
  for (const z of [-5.4, -1.8]) pipe([[-8.6, 2.35, z], [-8.1, 2.35, z], [-8.1, 3.75, z]], 0.15, { flanges: false });
  pipe([[-8.1, 3.75, -5.4], [-8.1, 3.75, -0.5], [-17.4, 3.75, -0.5], [-17.4, 3.75, 3.2], [-18.9, 3.75, 3.2], [-18.9, 3.4, 3.2]], 0.17, { label: 'CRUDE TO DESALTERS', style: 'hc', maxLabels: 2 });
  // ---- preheat train field valves (isolations, bypasses, drains, vent) — tied to the model via cdubridge
  const chainWheel = (x, y, z, low = 1.25) => seg(pipeGroup, [x, y, z], [x, low, z], 0.012, M.steel, 4);   // chain operator
  for (const [br, z] of [['A', -5.4], ['B', -1.8]]) {
    gateValve(pipeGroup, [-16.6, 2.2, z], V(0, 1, 0), V(-1, 0, 0), 0.15, { id: `C${br}I`, tag: `HV-1101${br}I`, label: `Cold train branch ${br} inlet`, stand: [-17.35, z] });
    gateValve(pipeGroup, [-8.1, 3.05, z], V(0, 1, 0), V(1, 0, 0), 0.15, { id: `C${br}O`, tag: `HV-1101${br}O`, label: `Cold train branch ${br} outlet`, stand: [-7.0, z] });
  }
  // cold-train bypass: split tee → over the walkway between the branches → outlet header (chain-operated)
  pipe([[-16.6, 3.2, -3.2], [-8.1, 3.2, -3.2], [-8.1, 3.75, -3.2]], 0.12, { label: 'COLD TRAIN BYPASS', style: 'hc', maxLabels: 1, noSupports: true, flanges: false });
  gateValve(pipeGroup, [-13.4, 3.2, -3.2], V(1, 0, 0), V(0, -1, 0), 0.12, { id: 'CBY', tag: 'HV-1101C', label: 'Cold train bypass (chain wheel)', stand: [-13.4, -3.0] });
  chainWheel(-13.3, 2.55, -3.2);
  // hot train: inlet on the "to hot train" line, outlet on the riser to E-1134, bypass along the north side to the preheated-crude line
  gateValve(pipeGroup, [-16.9, 6.2, -0.4], V(0, 0, -1), V(0, 1, 0), 0.15, { id: 'HTI', tag: 'HV-1105I', label: 'Hot train inlet', stand: [-15.85, -0.6, 4.5] });   // operated from the E-1101 structure deck
  gateValve(pipeGroup, [-9.6, 6.95, -3.2], V(0, 1, 0), V(1, 0, 0), 0.15, { id: 'HTO', tag: 'HV-1105O', label: 'Hot train outlet', stand: [-8.9, -3.2, 4.5] });
  pipe([[-16.9, 6.2, -4.8], [-16.9, 6.2, -6.95], [-7.2, 6.2, -6.95], [-7.2, 9.4, -6.95], [-7.2, 9.4, -5.4]], 0.12, { label: 'HOT TRAIN BYPASS', style: 'hc', maxLabels: 1, noSupports: true, flanges: false });
  gateValve(pipeGroup, [-8.4, 6.2, -6.95], V(1, 0, 0), V(0, 0, 1), 0.12, { id: 'HBY', tag: 'HV-1105C', label: 'Hot train bypass', stand: [-8.4, -6.3, 4.5] });
  // drains to the closed drain hub, vent on top of E-1134
  pipe([[-13.6, 0.5, -5.4], [-13.6, 0.32, -5.4], [-13.6, 0.32, -4.4], [-13.6, 0.2, -4.4]], 0.05, { flanges: false, noSupports: true, noCollide: true });
  gateValve(pipeGroup, [-13.6, 0.32, -4.95], V(0, 0, 1), V(0, 1, 0), 0.05, { id: 'CDR', tag: 'HV-1101DR', label: 'Cold train drain', stand: [-13.6, -3.95] });
  cyl(pipeGroup, 0.16, 0.25, M.steel, -13.6, 0.12, -4.4, 'y', 12);    // drain hub
  // hot-train drain off the east head, valve kept inside the exchanger bay (clear of the aisles)
  pipe([[-9.4, 4.95, -1.6], [-9.4, 4.72, -1.6], [-8.85, 4.72, -1.6], [-8.85, -0.05, -1.6]], 0.05, { flanges: false, noSupports: true, noCollide: true });
  gateValve(pipeGroup, [-9.1, 4.72, -1.6], V(1, 0, 0), V(0, 1, 0), 0.05, { id: 'HDR', tag: 'HV-1105DR', label: 'Hot train drain', stand: [-8.3, -1.6, 4.5] });
  pipe([[-12.5, 9.95, -2.6], [-12.5, 10.5, -2.6]], 0.05, { flanges: false, noSupports: true, noCollide: true });
  gateValve(pipeGroup, [-12.5, 10.25, -2.6], V(0, 1, 0), V(0, 0, 1), 0.05, { id: 'VNT', tag: 'HV-1134V', label: 'E-1134 vent', stand: [-12.5, -1.6, 8.5] });

  const dsGroup = new THREE.Group();
  const xfmrGlow = new THREE.MeshStandardMaterial({ color: '#fde68a', emissive: '#facc15', emissiveIntensity: 0.2 });
  for (const [dz, tag] of [[3.2, 'D-01'], [7.0, 'D-02']]) {
    hVessel(dsGroup, -21.5, 1.95, dz, 7.4, 1.45, 'x', M.cladding);
    for (let xx = -24.5; xx <= -18.5; xx += 1.0) cyl(dsGroup, 1.465, 0.04, M.steel, xx, 1.95, dz, 'x', 28);
    // transformers + bushings on top
    box(dsGroup, 1.1, 0.8, 0.9, std('#64748b', 0.4, 0.5), -22.6, 3.75, dz);
    box(dsGroup, 1.1, 0.8, 0.9, std('#64748b', 0.4, 0.5), -20.4, 3.75, dz);
    for (const tx of [-22.6, -20.4]) {
      cyl(dsGroup, 0.06, 0.35, std('#a16207', 0.2, 0.4), tx, 4.3, dz, 'y', 8);
      box(dsGroup, 0.3, 0.08, 0.04, xfmrGlow, tx, 3.85, dz + 0.47);
    }
    tagPlate(dsGroup, `A-1101-${tag} DESALTER`, -21.5, 1.95, dz + 1.47, 0, 2.4, 0.32);
    addCollider(-25.4, -17.6, dz - 1.5, dz + 1.5);
  }
  // mixing valves PDV-503/506 upstream of each desalter
  controlValve(pipeGroup, [-17.4, 3.75, 1.6], V(0, 0, 1), V(1, 0, 0), 0.17, 'PDV-503');
  pipe([[-24.9, 1.95, 4.6], [-24.9, 1.95, 5.6]], 0.15, { label: 'D-01 → D-02', style: 'hc', flanges: true, noSupports: true });
  // Boosters P-1101A/B, recycle water P-1118, wash water P-1119
  const p1101a = procPump(dsGroup, { x: -15.2, z: 5.2, s: 0.65, tag: 'P-1101A', eqKey: 'P1101' });
  const p1101b = procPump(dsGroup, { x: -15.2, z: 7.2, s: 0.65, tag: 'P-1101B', eqKey: '__standby' });
  // P-1101A block valves sit on the desalted-crude suction and the "to hot train" riser (below)
  gateValve(pipeGroup, [-16.8, 0.73, 6.15], V(0, 0, -1), V(0, 1, 0), 0.15, { id: 'P1101S', tag: 'HV-1101S', label: 'P-1101A suction', stand: [-17.05, 4.35] });
  gateValve(pipeGroup, [-16.0, 2.2, 5.2], V(0, 1, 0), V(0, 0, -1), 0.15, { id: 'P1101D', tag: 'HV-1101D', label: 'P-1101A discharge', stand: [-16.0, 4.3] });
  localStation(dsGroup, -14.2, 4.1, Math.PI, 'P1101', 'P-1101A', [-14.2, 3.5]);
  // P-1101B: suction tee off the desalted-crude line, discharge into the A riser
  {
    const s = p1101b.suction, d = p1101b.discharge;
    pipe([[-16.8, 0.73, 7.0], [-16.8, 0.73, 7.2], [s.x, s.y, 7.2]], 0.15, { flanges: false, noSupports: true, material: M.steel, collisionPadding: 0, temperaturePoint: 'Tdes', streamName: 'P-1101B suction' });
    gateValve(pipeGroup, [-16.64, s.y, 7.2], V(1, 0, 0), V(0, 1, 0), 0.11, { id: 'P1101BS', tag: 'HV-1101BS', label: 'P-1101B suction', stand: [-17.05, 8.2] });
    pipe([[d.x, d.y, 7.2], [d.x, 3.0, 7.2], [d.x, 3.0, 5.2]], 0.15, { noSupports: true, temperaturePoint: 'Tdes', streamName: 'P-1101B discharge' });
    gateValve(pipeGroup, [d.x, 2.1, 7.2], V(0, 1, 0), V(0, 0, 1), 0.15, { id: 'P1101BD', tag: 'HV-1101BD', label: 'P-1101B discharge', stand: [-16.0, 8.3] });
  }
  // P-1118 recycle water / P-1119 wash water: buried water lines rise to the pumps
  for (const [pz, ptag, key, dzOut] of [[5.2, 'P-1118', 'P1118', -0.9], [7.2, 'P-1119', 'P1119', 0.9]]) {
    const pm = procPump(dsGroup, { x: -11.4, z: pz, s: 0.45, tag: ptag, eqKey: key });
    const s = pm.suction, d = pm.discharge;
    pipe([[s.x, s.y, pz], [-12.95, s.y, pz], [-12.95, -0.05, pz]], 0.08, { noSupports: true });
    gateValve(pipeGroup, [-12.62, s.y, pz], V(-1, 0, 0), V(0, 1, 0), 0.08, { id: `${key}S`, tag: `HV-${ptag.slice(2)}S`, label: `${ptag} suction`, stand: [-12.6, pz + dzOut * 1.25] });
    pipe([[d.x, d.y, pz], [d.x, 1.9, pz], [d.x, 1.9, pz + dzOut], [d.x, -0.05, pz + dzOut]], 0.07, { flanges: false, noSupports: true });
    gateValve(pipeGroup, [d.x, 1.45, pz], V(0, 1, 0), V(0, 0, Math.sign(dzOut)), 0.07, { id: `${key}D`, tag: `HV-${ptag.slice(2)}D`, label: `${ptag} discharge`, stand: [-11.3, pz + dzOut * 1.25] });
    localStation(dsGroup, -9.85, pz, Math.PI / 2, key, ptag, [-9.3, pz]);
  }
  labelAnchors['P-1101'] = V(-13.3, 2.4, 6.2);
  finishEquip(dsGroup, 'D-1101', V(-21.5, 5.6, 5.1));
  dyn.xfmrGlow = xfmrGlow;
  proximity.push({ id: 'D-1101', pos: V(-21.5, 0, 9.4), radius: 3.5 });
  proximity.push({ id: 'P-1101', pos: V(-15.2, 0, 6.2), radius: 2.0 });
  // Desalted crude: D-02 → P-1101 suction → discharge up to the hot train (level 1)
  pipe([[-17.85, 1.95, 7.0], [-16.8, 1.95, 7.0], [-16.8, 0.73, 7.0], [-16.8, 0.73, 5.2], [p1101a.suction.x, p1101a.suction.y, p1101a.suction.z]], 0.15,
    { label: 'DESALTED CRUDE', style: 'hc', noSupports: true, material: M.steel, collisionPadding: 0 });
  signBoard(-17.9, 9.0, 0, ['CAUTION', 'HOT SURFACE'], { bg: '#eab308', fg: '#161616', w: 1.35, h: 0.48 });
  pipe([p1101a.discharge, [-16.0, p1101a.discharge.y, 5.2], [-16.0, 6.2, 5.2], [-16.0, 6.2, 2.6], [-16.9, 6.2, 2.6], [-16.9, 6.2, -4.8], [-16.9, 5.35, -4.8], [-16.0, 5.35, -4.8]], 0.15, { label: 'TO HOT TRAIN', style: 'hc', maxLabels: 2 });
  // hot train outlet → E-1134 (L2): rises from the shell top inside the exchanger bay, clear of the access aisles
  pipe([[-9.6, 5.78, -3.2], [-9.6, 7.6, -3.2], [-9.6, 7.6, -2.6], [-9.6, 8.87, -2.6]], 0.15, { flanges: false });
  pipe([[-8.7, 9.4, -5.4], [-7.2, 9.4, -5.4], [-7.2, 9.4, -3.2], [-2.05, 9.4, -3.2]], 0.18, { label: 'PREHEATED CRUDE', style: 'hc' });

  // =========================================================================
  // F-101 FIRED HEATER
  // =========================================================================
  const furnace = new THREE.Group();
  const fx0 = -3.5, fx1 = 2.5, fz0 = -5.7, fz1 = -0.7;
  const fcx = (fx0 + fx1) / 2, fcz = (fz0 + fz1) / 2;
  for (const lx of [fx0 + 0.2, fcx, fx1 - 0.2]) for (const lz of [fz0 + 0.2, fz1 - 0.2]) {
    box(furnace, 0.32, 1.8, 0.32, M.struct, lx, 0.9, lz);
    box(furnace, 0.6, 0.15, 0.6, M.concrete, lx, 0.07, lz);
  }
  box(furnace, 6.2, 0.25, 5.2, M.refractory, fcx, 1.85, fcz);
  box(furnace, 6, 6.2, 5, M.refractory, fcx, 5.05, fcz);
  for (let bx = fx0; bx <= fx1 + 0.01; bx += 1.0) {
    box(furnace, 0.14, 6.2, 0.14, M.struct, bx, 5.05, fz1 + 0.04);
    box(furnace, 0.14, 6.2, 0.14, M.struct, bx, 5.05, fz0 - 0.04);
  }
  for (const y of [3.2, 6.4]) {
    box(furnace, 6.2, 0.14, 0.14, M.struct, fcx, y, fz1 + 0.05);
    box(furnace, 6.2, 0.14, 0.14, M.struct, fcx, y, fz0 - 0.05);
  }
  const glowMat = new THREE.MeshStandardMaterial({ color: '#ff6a1a', emissive: '#ff5500', emissiveIntensity: 1.8, roughness: 0.3 });
  for (const px of [-2.4, -0.5, 1.4]) {
    for (const py of [2.6, 5.4]) {
      box(furnace, 0.32, 0.26, 0.08, glowMat, px, py, fz1 + 0.06);
      box(furnace, 0.42, 0.36, 0.06, M.black, px, py, fz1 + 0.03);
    }
  }
  for (const bx of [-2.4, -1.2, 0, 1.2]) {
    for (const bz of [-4.2, -2.2]) {
      cyl(furnace, 0.22, 0.5, M.steel, bx + 0.3, 1.45, bz, 'y', 12);
      cyl(furnace, 0.12, 0.08, glowMat, bx + 0.3, 1.18, bz, 'y', 10);
    }
  }
  box(furnace, 3.4, 2.6, 3.4, M.refractory, fcx, 9.45, fcz);
  for (const s of [-1, 1]) box(furnace, 0.5, 2.2, 3.0, M.steel, fcx + s * 1.95, 9.45, fcz);
  const hood = cyl(furnace, 1.7, 1.2, M.refractory, fcx, 11.35, fcz, 'y', 4, 0.7);
  hood.rotation.y = Math.PI / 4;
  cyl(furnace, 0.68, 14, M.steel, fcx, 18.9, fcz, 'y', 20, 0.6);
  for (const y of [13, 17, 21, 25]) cyl(furnace, 0.7, 0.08, M.struct, fcx, y, fcz, 'y', 20);
  platformArc(furnace, fcx, fcz, 22.6, 0.75, 1.6, 0, Math.PI * 2);
  const aviation = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 1.5 });
  sphere(furnace, 0.12, aviation, fcx, 26.0, fcz + 0.7, 10);
  // Side platform at peep door level + ladder
  box(furnace, 6.6, 0.08, 1.0, M.grating, fcx, 4.3, fz1 + 0.6);
  handrail(furnace, [fx0 - 0.3, 4.3, fz1 + 1.1], [fx1 + 0.9, 4.3, fz1 + 1.1], { toeBoard: true });
  handrail(furnace, [fx1 + 0.9, 4.3, fz1 + 0.1], [fx1 + 0.9, 4.3, fz1 + 1.1], { toeBoard: true });
  ladder(furnace, fx0 - 0.6, fz1 + 0.6, 0, 4.3, -Math.PI / 2, true);
  seg(furnace, [fx0 - 0.78, 0.62, fz1 + 0.84], [fx0 - 0.78, 4.48, fz1 + 0.84], 0.018, M.guard, 8);
  tagPlate(furnace, 'CLIP TO LIFELINE', fx0 - 0.64, 1.37, fz1 + 0.93, 0, 0.60, 0.18);
  tagPlate(furnace, 'H-1101 INSPECTION', -1.6, 5.62, fz1 + 0.14, 0, 0.82, 0.20);
  const upperHeaterEdge = fx1 + 0.3;
  box(furnace, upperHeaterEdge + 2.4, 0.08, 1.0, M.grating, (upperHeaterEdge - 2.4) / 2, 8.0, fz1 + 0.4);
  for (const [y, edge, mounts] of [[4.3, fz1 + 1.1, [-2.5, -0.5, 1.5, 2.5]], [8.0, fz1 + 0.9, [-1.5, -0.5, 0.5, 1.5]]]) {
    for (const x of mounts) {
      box(furnace, 0.14, 0.18, edge - fz1, M.struct, x, y - 0.13, (fz1 + edge) / 2);
      seg(furnace, [x, y - 0.64, fz1 + 0.045], [x, y - 0.13, edge - 0.14], 0.043, M.struct, 8);
    }
  }
  handrailBox(furnace, -2.4, upperHeaterEdge, fz1 - 0.1, fz1 + 0.9, 8.0, ['n', 'e']);
  ladder(furnace, fx1 + 0.5, fz1 + 0.4, 4.3, 8.0, Math.PI / 2, true);
  box(furnace, 0.6, 0.08, 1.0, M.grating, fx1 + 0.6, 4.3, fz1 + 0.6);
  addFloor(fx0 - 0.3, fx1 + 0.9, fz1 + 0.1, fz1 + 1.1, 4.3);
  addFloor(-2.4, upperHeaterEdge, fz1 - 0.1, fz1 + 0.9, 8.0);
  addLadder(fx0 - 0.6, fz1 + 0.6, -Math.PI / 2, 0, 4.3, [fx0 - 1.15, fz1 + 0.6], [fx0 + 0.3, fz1 + 0.6], 'H-1101 platform 4.3 m');
  addLadder(fx1 + 0.5, fz1 + 0.4, Math.PI / 2, 4.3, 8.0, [fx1 + 0.45, fz1 + 0.6], [fx1 - 0.3, fz1 + 0.4], 'H-1101 convection platform 8 m');
  const furnaceLight = new THREE.PointLight('#ff6b1a', 5, 16);
  furnaceLight.position.set(fcx, 1.0, fcz);
  furnace.add(furnaceLight);
  box(furnace, 1.62, 0.50, 0.12, M.frame, fcx, 7.6, fz1 + 0.105);
  tagPlate(furnace, 'H-1101', fcx, 7.6, fz1 + 0.178, 0, 1.6, 0.48);
  finishEquip(furnace, 'H-1101', V(fcx, 27.5, fcz));
  addCollider(fx0 - 0.4, fx1 + 0.4, fz0 - 0.3, fz1 + 0.1, 0, 7.95);     // radiant box (platforms are outside it)
  addCollider(fcx - 1.8, fcx + 1.8, fcz - 1.8, fcz + 1.8, 7.95, 12);    // convection section + hood
  addCircle(fcx, fcz, 0.72, 12, 27);                                     // stack
  dyn.furnace = { glowMat, light: furnaceLight };
  proximity.push({ id: 'H-1101', pos: V(fcx, 0, fz1 + 1.6), radius: 4.5 });

  // Fuel gas to burners with FV-102
  batteryLimit(52, -13.7, 5.5, 0.1, 'gas');
  signBoard(52, -14.7, 0, ['BATTERY LIMIT', 'Fuel gas from refinery FG system'], { bg: '#1e3a8a', w: 2.6, h: 0.8 });
  pipe([[52, 5.5, -13.7], [-5.5, 5.5, -13.7], [-5.5, 5.5, -7], [-5.5, 0.9, -7], [-5.5, 0.9, -3.2], [2.0, 0.9, -3.2]], 0.1, { label: 'FUEL GAS', style: 'gas', maxLabels: 3, noCollide: true });
  controlValve(pipeGroup, [-5.5, 0.9, -5.4], V(0, 0, 1), V(0, 1, 0), 0.1, 'PV-120');
  for (const bx of [-2.1, -0.9, 0.3, 1.5]) seg(pipeGroup, [bx, 0.9, -3.2], [bx, 1.2, -3.2], 0.05, M.pipe, 8);
  addCollider(-5.8, -5.2, -7.2, -0.6);

  // Drop the exposed transfer run to operator height before it rises to the tower feed.
  const heaterTransfer = new THREE.Group();
  const transferRadius = 0.24;
  const transferElevation = 1.45;
  const transferZ = -3.2;
  const transferOptions = { group: heaterTransfer, temperaturePoint: 'COT', style: 'hc', collisionPadding: 0, flanges: false };
  pipe([[2.48, 3.2, transferZ], [3.55, 3.2, transferZ], [3.55, transferElevation, transferZ], [4.2, transferElevation, transferZ]],
    transferRadius * 1.13, { ...transferOptions, material: M.cladding, streamName: 'Heated crude · insulated inlet' });
  pipe([[4.2, transferElevation, transferZ], [6.5, transferElevation, transferZ], [6.5, 5.0, transferZ], [9.18, 5.0, transferZ]],
    transferRadius, { ...transferOptions, material: M.steel, label: 'HEATED CRUDE · TIC-066', flanges: true });
  pipeSupport(6.4, transferElevation, transferZ, transferRadius);
  finishEquip(heaterTransfer, HEATER_TRANSFER, V(5.1, 2.2, transferZ));
  proximity.push({ id: HEATER_TRANSFER, kind: 'instrument', pos: V(5.1, 0, transferZ), radius: 3 });
  signBoard(5.85, -3.6, 0, ['CAUTION', 'HOT SURFACE'], { bg: '#eab308', fg: '#161616', w: 1.35, h: 0.48 });
  // Keep the designated platform approach on the west side, clear of the outlet piping.
  for (const x of [-4.65, -4.05]) box(pipeGroup, 0.09, 0.015, 3.0, M.rail, x, 0.025, 1.5);
  signBoard(-5.65, 0.8, 0, ['H-1101 ACCESS', 'HARNESS REQUIRED'], { bg: '#1e3a5f', w: 1.15, h: 0.42 });
  fieldStations.push({ id: 'heater-platform', room: null, x: -1.6, z: -0.1, y: 4.3, radius: 0.8 });


  // =========================================================================
  // C-101 ATMOSPHERIC DISTILLATION COLUMN
  // =========================================================================
  const colGroup = new THREE.Group();
  const CX = 11, CZ = -3.2;
  cyl(colGroup, 2.6, 0.4, M.concrete, CX, 0.2, CZ, 'y', 8);
  cyl(colGroup, 1.95, 2.8, M.struct, CX, 1.8, CZ, 'y', 28);
  box(colGroup, 0.9, 1.4, 0.06, M.black, CX, 1.3, CZ + 1.95);
  cyl(colGroup, 1.9, 11.8, M.cladding, CX, 9.1, CZ, 'y', 32);
  cyl(colGroup, 1.9, 1.2, M.cladding, CX, 15.6, CZ, 'y', 32, 1.4);
  cyl(colGroup, 1.4, 9.2, M.cladding, CX, 20.8, CZ, 'y', 32);
  const topHead = sphere(colGroup, 1.4, M.cladding, CX, 25.4, CZ, 28);
  topHead.scale.y = 0.5;
  for (let y = 3.8; y < 15; y += 1.0) cyl(colGroup, 1.915, 0.04, M.steel, CX, y, CZ, 'y', 32);
  for (let y = 16.8; y < 25.3; y += 1.0) cyl(colGroup, 1.415, 0.04, M.steel, CX, y, CZ, 'y', 32);
  // Manways with davits
  for (const [my, r, ang] of [[5.6, 1.9, 0.6], [11.0, 1.9, 0.6], [18.8, 1.4, 0.9], [23.4, 1.4, 0.9]]) {
    const mx = CX + Math.sin(ang) * (r + 0.25);
    const mz = CZ + Math.cos(ang) * (r + 0.25);
    const mw = cyl(colGroup, 0.32, 0.5, M.cladding, mx, my, mz, 'z', 16);
    mw.rotation.set(Math.PI / 2, 0, 0);
    mw.rotation.y = 0;
    const g = new THREE.Group();
    cyl(g, 0.32, 0.55, M.cladding, 0, 0, 0.27, 'z', 16);
    cyl(g, 0.42, 0.08, M.flange, 0, 0, 0.56, 'z', 18);
    seg(g, [0.35, 0.2, 0.3], [0.35, 0.65, 0.3], 0.03, M.steel, 6);
    seg(g, [0.35, 0.65, 0.3], [0.35, 0.65, 0.65], 0.03, M.steel, 6);
    g.position.set(CX + Math.sin(ang) * r, my, CZ + Math.cos(ang) * r);
    g.rotation.y = ang;
    colGroup.add(g);
    colGroup.remove(mw);
  }
  // Platforms & ladders
  platformArc(colGroup, CX, CZ, 7.0, 1.95, 3.0, -Math.PI * 0.15, Math.PI * 1.2);
  platformArc(colGroup, CX, CZ, 12.6, 1.95, 3.0, -Math.PI * 0.15, Math.PI * 1.2);
  platformArc(colGroup, CX, CZ, 17.4, 1.45, 2.5, -Math.PI * 0.15, Math.PI * 1.2);
  platformArc(colGroup, CX, CZ, 22.0, 1.45, 2.5, -Math.PI * 0.15, Math.PI * 1.2);
  platformArc(colGroup, CX, CZ, 26.0, 0.0, 2.0, 0, Math.PI * 2);
  // lower ladder sits north of the feed nozzle: the bare heater transfer line enters T-1101 along z = CZ at 5 m
  ladder(colGroup, CX - 2.25, CZ - 1.2, 0, 12.6, -Math.PI / 2, true);
  ladder(colGroup, CX - 1.95, CZ - 0.9, 12.6, 26.0, -Math.PI / 2, true);
  // Top davit
  seg(colGroup, [CX + 0.9, 26, CZ + 0.9], [CX + 0.9, 28.2, CZ + 0.9], 0.06, M.struct, 8);
  seg(colGroup, [CX + 0.9, 28.2, CZ + 0.9], [CX + 2.6, 28.2, CZ + 0.9], 0.06, M.struct, 8);
  // Level gauge & instrument nozzles
  seg(colGroup, [CX + 1.95, 3.6, CZ + 0.4], [CX + 1.95, 6.4, CZ + 0.4], 0.06, M.steel, 8);
  for (const y of [8.5, 14.2, 20.0, 24.6]) cyl(colGroup, 0.12, 0.4, M.flange, CX - 1.6, y, CZ + 1.0, 'x', 10);
  vesselPlate(colGroup, 'T-1101', CX, 2.2, CZ, 1.95, 1.4, 0.45);
  const colAlarmMat = new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0, side: THREE.DoubleSide });
  const colAlarmRing = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.16, 12, 36), colAlarmMat);
  colAlarmRing.rotation.x = Math.PI / 2;
  colAlarmRing.position.set(CX, 20.0, CZ);
  colAlarmRing.userData.dynamic = true;
  colGroup.add(colAlarmRing);
  finishEquip(colGroup, 'T-1101', V(CX, 29.5, CZ));
  addCircle(CX, CZ, 1.97, 0, 15.6);
  addCircle(CX, CZ, 1.47, 15.6, 25.9);
  const arcA0 = -Math.PI * 0.15;
  const arcLen = Math.PI * 1.2;
  addRingFloor(CX, CZ, 1.95, 3.0, arcA0, arcLen, 7.0);
  addRingFloor(CX, CZ, 1.95, 3.0, arcA0, arcLen, 12.6);
  addRingFloor(CX, CZ, 1.45, 2.5, arcA0, arcLen, 17.4);
  addRingFloor(CX, CZ, 1.45, 2.5, arcA0, arcLen, 22.0);
  addRingFloor(CX, CZ, 0, 2.0, 0, Math.PI * 2, 26.0);
  // Step-off points on each platform are ~1.2 m apart so "up" and "down" prompts don't overlap
  addLadder(CX - 2.25, CZ - 1.2, -Math.PI / 2, 0, 7.0, [CX - 3.1, CZ - 1.2], [CX - 2.6, CZ + 0.05], 'T-1101 platform 7 m');
  addLadder(CX - 2.25, CZ - 1.2, -Math.PI / 2, 7.0, 12.6, [CX - 1.9, CZ - 1.95], [CX - 2.65, CZ + 0.25], 'T-1101 platform 12.6 m');
  addLadder(CX - 1.95, CZ - 0.9, -Math.PI / 2, 12.6, 17.4, [CX - 2.45, CZ - 1.1], [CX - 2.1, CZ - 0.9], 'T-1101 platform 17.4 m');
  addLadder(CX - 1.95, CZ - 0.9, -Math.PI / 2, 17.4, 22.0, [CX - 2.35, CZ + 0.3], [CX - 2.35, CZ + 0.3], 'T-1101 platform 22 m');
  addLadder(CX - 1.95, CZ - 0.9, -Math.PI / 2, 22.0, 26.0, [CX - 2.1, CZ - 0.9], [CX - 1.3, CZ - 0.6], 'T-1101 top platform 26 m');
  dyn.colAlarmMat = colAlarmMat;
  proximity.push({ id: 'T-1101', pos: V(CX - 3.4, 0, CZ + 1.5), radius: 3.6 });

  // Overhead vapour to condenser, PSV to flare
  pipe([[CX, 26.1, CZ], [CX, 27.2, CZ], [14.4, 27.2, CZ], [14.4, 11.0, CZ], [18.6, 11.0, CZ], [18.6, 10.45, CZ]], 0.26, { label: 'OVERHEAD VAPOUR', style: 'hc' });
  const psv = new THREE.Group();
  cyl(psv, 0.2, 0.5, M.valve, CX, 24.5, CZ - 1.65, 'z', 12);
  cyl(psv, 0.16, 0.7, M.redPaint, CX, 24.95, CZ - 1.95, 'y', 12);
  cyl(psv, 0.08, 0.3, M.redPaint, CX, 25.45, CZ - 1.95, 'y', 8);
  pipeGroup.add(psv);
  box(psv, 0.5, 0.16, 0.04, M.steel, CX, 24.95, CZ - 2.11);
  tagPlate(psv, 'PSV-161', CX, 24.95, CZ - 2.142, Math.PI, 0.5, 0.16);
  pipe([[CX, 24.5, CZ - 1.95], [CX, 24.5, -5.6], [CX, 7.0, -5.6], [CX, 7.0, -14.9], [-48, 7.0, -14.9], [-48, 7.0, -29.5], [-48, 2.7, -29.5]], 0.28, { label: 'FLARE HEADER', style: 'flare', maxLabels: 4 });
  controlValve(pipeGroup, [CX, 10.0, -5.6], V(0, -1, 0), V(0, 0, -1), 0.2, 'PV-064C');

  // =========================================================================
  // 300 SIDE STRIPPERS: stacked column T-1102 (kero, top) / T-1103 (LGO) / T-1104 (HGO)
  // =========================================================================
  const strGroup = new THREE.Group();
  const SXs = 13.6, SZs = -7.6, SR = 0.72;
  cyl(strGroup, 1.0, 0.4, M.concrete, SXs, 0.2, SZs, 'y', 8);
  cyl(strGroup, SR + 0.03, 2.4, M.struct, SXs, 1.6, SZs, 'y', 20);
  cyl(strGroup, SR, 17.2, M.cladding, SXs, 2.8 + 8.6, SZs, 'y', 24);
  const sTop = sphere(strGroup, SR, M.cladding, SXs, 20.0, SZs, 20);
  sTop.scale.y = 0.5;
  for (let y = 3.4; y < 19.8; y += 1.0) cyl(strGroup, SR + 0.012, 0.04, M.steel, SXs, y, SZs, 'y', 24);
  // section heads (stacked strippers are separated by internal heads → visible flange belts)
  for (const y of [8.3, 14.0]) cyl(strGroup, SR + 0.07, 0.16, M.flange, SXs, y, SZs, 'y', 24);
  const sTag = (txt, y) => vesselPlate(strGroup, txt, SXs, y, SZs, SR, 1.3, 0.24);
  sTag('T-1102 KERO', 16.8);
  sTag('T-1103 LGO', 11.2);
  sTag('T-1104 HGO', 5.6);
  platformArc(strGroup, SXs, SZs, 8.0, SR + 0.05, SR + 1.0, -Math.PI * 0.6, Math.PI * 1.4);
  addRingFloor(SXs, SZs, SR + 0.05, SR + 1.0, -Math.PI * 0.6, Math.PI * 1.4, 8.0);
  platformArc(strGroup, SXs, SZs, 14.5, SR + 0.05, SR + 1.0, -Math.PI * 0.6, Math.PI * 1.4);
  addRingFloor(SXs, SZs, SR + 0.05, SR + 1.0, -Math.PI * 0.6, Math.PI * 1.4, 14.5);
  ladder(strGroup, SXs, SZs + SR + 0.45, 0, 14.5, 0, true);
  addLadder(SXs, SZs + SR + 0.45, 0, 0, 8.0, [SXs, SZs + SR + 1.25], [SXs + 0.95, SZs + 0.9], 'T-1102/3/4 platform 8 m');
  addLadder(SXs, SZs + SR + 0.45, 0, 8.0, 14.5, [SXs - 0.3, SZs + 1.3], [SXs + 0.95, SZs + 0.9], 'T-1102 platform 14.5 m');
  addCircle(SXs, SZs, SR + 0.05, 0, 20.4);
  // side draws from T-1101 and vapour returns
  // nozzle on the shell at x = CX + 1 (lower section r 1.9, upper r 1.4)
  const colNoz = (y) => [CX + 1.0, y, CZ - Math.sqrt((y >= 15.6 ? 1.4 : 1.9) ** 2 - 1) + 0.03];
  for (const [yDraw, yIn, lbl] of [[19.4, 18.8, 'KERO DRAW'], [14.0, 13.4, 'LGO DRAW'], [8.6, 8.0, 'HGO DRAW']]) {
    pipe([colNoz(yDraw), [12.3, yDraw, -5.3], [12.3, yIn, -5.3], [SXs - 0.55, yIn, SZs + 0.5]], 0.09, { label: lbl, style: 'hc', maxLabels: 1, flanges: false });
    pipe([[SXs - 0.62, yIn + 2.6, SZs + 0.38], [12.0, yIn + 2.6, -5.0], colNoz(yDraw + 1.2)], 0.11, { flanges: false });
  }
  finishEquip(strGroup, 'T-1102', V(SXs, 22.0, SZs));
  proximity.push({ id: 'T-1102', pos: V(SXs, 0, SZs + 2.0), radius: 2.4 });

  // =========================================================================
  // PUMP ALLEY under the main pipe rack (duty A runs with the CDU motor, B is standby)
  // =========================================================================
  const alley = new THREE.Group();
  // Nozzle points on the T-1101 / stripper shells (slightly inside so the pipe meets the shell)
  const colFace = (x, y) => [x, y, CZ - Math.sqrt((y >= 15.6 ? 1.4 : 1.9) ** 2 - (x - CX) ** 2) + 0.03];
  const strFace = (x, y) => [x, y, SZs - Math.sqrt(SR * SR - (x - SXs) ** 2) + 0.03];
  // ZS = suction header line, LS / LR / LP = pipe-track lanes (suction / PA return / product)
  const ZS = -12.2, LS = -10.6, LR = -10.1, LP = -9.6, YD = 2.5;
  const alleyPumps = [
    { bx: -11, tag: 'P-1106', key: 'P1106', ys: 3.7, src: 'col', x: 9.2, draw: 3.7, lbl: 'T-1101 BOTTOMS', dis: 'residue' },
    { bx: -5, tag: 'P-1105', key: 'P1105', ys: 3.4, src: 'col', x: 9.55, draw: 5.6, lbl: 'HGO PA DRAW', dis: 'pa', yr: 5.0, ret: 6.5, rlbl: 'HGO PA RETURN' },
    { bx: 1, tag: 'P-1104', key: 'P1104', ys: 3.1, src: 'col', x: 9.9, draw: 11.1, lbl: 'LGO PA DRAW', dis: 'pa', yr: 4.7, ret: 12.0, rlbl: 'LGO PA RETURN' },
    { bx: 7, tag: 'P-1103', key: 'P1103', ys: 2.8, src: 'col', x: 10.25, draw: 16.3, lbl: 'KERO PA DRAW', dis: 'pa', yr: 4.4, ret: 16.95, rlbl: 'KERO PA RETURN' },
    { bx: 13, tag: 'P-1102', key: 'P1102', ys: 4.4, src: 'tpa', dis: 'e1112' },
    { bx: 19, tag: 'P-1107', key: 'P1107', ys: 2.8, src: 'str', x: 13.0, draw: 14.2, lbl: 'KERO EX T-1102', dis: 'rd', ya: 4.8, xt: 35.4, yb: 3.0, dest: [[20.3, 3.0, 9.8], [20.3, 3.0, 8.0], [20.3, 2.36, 8.0]], plbl: 'KERO TO E-1114' },
    { bx: 25, tag: 'P-1112', key: 'P1112', ys: 3.1, src: 'str', x: 13.4, draw: 8.45, lbl: 'LGO EX T-1103', dis: 'rd', ya: 4.5, xt: 35.0, yb: 4.0, dest: [[23.4, 4.0, 9.8], [23.4, 4.0, 8.28]], plbl: 'LGO TO T-1105' },
    { bx: 31, tag: 'P-1113', key: 'P1113', ys: 3.4, src: 'str', x: 13.8, draw: 3.4, lbl: 'HGO EX T-1104', dis: 'rd', ya: 4.2, xt: 34.6, yb: 4.4, dest: [[25.4, 4.4, 9.8], [25.4, 4.4, 8.28]], plbl: 'HGO TO T-1106' },
  ];
  const pumpStreamPoints = {
    P1102: 'Ttop', P1103: 'Tk', P1104: 'Tl', P1105: 'Th',
    P1106: 'Tbot', P1107: 'TkP', P1112: 'TlP', P1113: 'ThP',
  };
  const lane = { noSupports: true, style: 'hc', maxLabels: 1 };
  for (const b of alleyPumps) {
    const { bx, tag, key, ys } = b;
    const pms = [];
    for (const [dx, unit, eqKey] of [[-1.3, 'A', key], [1.3, 'B', '__standby']]) {
      const px = bx + dx;
      const pm = procPump(alley, { x: px, z: -14.0, rotY: Math.PI / 2, s: 0.55, tag: `${tag}${unit}`, eqKey });
      pms.push(pm);
      // suction block valve on the riser, check + block valve on the discharge.
      // Both block valves are field valves; the duty (A) pump needs them open before a DCS start.
      const vid = unit === 'A' ? key : `${key}B`;
      const hv = `HV-${tag.slice(2)}${unit === 'A' ? '' : 'B'}`;
      const fvS = { id: `${vid}S`, tag: `${hv}S`, label: `${tag}${unit} suction`, stand: [px - 0.45, -11.35] };
      const fvD = { id: `${vid}D`, tag: `${hv}D`, label: `${tag}${unit} discharge`, stand: [px + 0.45, -11.35] };
      gateValve(pipeGroup, [px, 1.7, ZS], V(0, 1, 0), V(0, 0, 1), 0.08, fvS);
      checkValve(pipeGroup, [px, 1.5, pm.discharge.z], V(0, 1, 0), V(0, 0, 1), 0.07);
      gateValve(pipeGroup, [px, 2.05, pm.discharge.z], V(0, 1, 0), V(0, 0, 1), 0.07, fvD);
      if (unit === 'A') localStation(alley, px - 1.05, -11.6, 0, key, `${tag}A`, [px - 1.05, -10.95]);
    }
    const [sa, sb] = pms.map((p) => p.suction);
    const [da, db] = pms.map((p) => p.discharge);
    const ZD = da.z;
    // common suction header (A/B) and common discharge header
    const pumpStream = { noSupports: true, temperaturePoint: pumpStreamPoints[key] };
    pipe([sa, [sa.x, sa.y, ZS], [sa.x, ys, ZS], [sb.x, ys, ZS], [sb.x, sb.y, ZS], sb],
      0.08, { ...pumpStream, streamName: `${tag} common suction` });
    pipe([da, [da.x, YD, ZD], [db.x, YD, ZD], db],
      0.07, { ...pumpStream, streamName: `${tag} common discharge` });
    // suction line from the draw nozzle
    if (b.src === 'col' || b.src === 'str') {
      const face = b.src === 'col' ? colFace : strFace;
      const zr = b.src === 'col' ? -5.7 : -8.9;
      const pts = [[bx, ys, ZS], [bx, ys, LS], [b.x, ys, LS]];
      if (Math.abs(b.draw - ys) < 0.01) pts.push(face(b.x, ys));
      else pts.push([b.x, ys, zr], [b.x, b.draw, zr], face(b.x, b.draw));
      pipe(pts, 0.08, { ...lane, label: b.lbl, flanges: false, noCollide: b.draw > 8 && b.draw < 9 });
    }
    // discharge
    if (b.dis === 'residue') {
      pipe([[bx, YD, ZD], [bx, YD, -12.5], [bx, 5.34, -12.5]], 0.07, { ...lane, flanges: false, temperaturePoint: 'Tbot', streamName: 'P-1106 residue discharge' });
    } else if (b.dis === 'pa') {
      pipe([[bx, YD, ZD], [bx, YD, LR], [bx, b.yr, LR], [b.x, b.yr, LR], [b.x, b.yr, -6.25], [b.x, b.ret, -6.25], colFace(b.x, b.ret)], 0.07,
        { ...lane, label: b.rlbl, flanges: false });
    } else if (b.dis === 'e1112') {
      pipe([[bx, YD, ZD], [bx, YD, -13.45], [bx, 9.15, -13.45], [8.0, 9.15, -13.45]], 0.09, { ...lane, label: 'TOP PA TO E-1112', temperaturePoint: 'Ttop' });
    } else if (b.dis === 'rd') {
      pipe([[bx, YD, ZD], [bx, YD, LP], [bx, b.ya, LP], [b.xt, b.ya, LP], [b.xt, b.ya, 9.8], [b.xt, b.yb, 9.8], ...b.dest], 0.07,
        { ...lane, label: b.plbl, maxLabels: 2 });
    }
    box(alley, 0.32, 0.10, 0.32, M.concreteDark, bx, 0.05, -12.03);
    box(alley, 0.10, 0.95, 0.10, M.struct, bx, 0.54, -12.03);
    box(alley, 0.92, 0.26, 0.05, M.frame, bx, 0.95, -11.99);
    tagPlate(alley, tag, bx, 0.95, -11.952, 0, 0.9, 0.24);
    addCollider(bx - 0.16, bx + 0.16, -12.19, -11.87, 0, 1.08);
  }
  // Pipe-track T-posts carrying the lanes between the pump alley and the column / rundown
  const trackPost = (x, z, arms, along) => {
    const top = Math.max(...arms);
    box(alley, 0.16, top, 0.16, M.struct, x, top / 2, z);
    for (const a of arms) {
      if (along === 'z') box(alley, 0.12, 0.08, 1.3, M.struct, x, a, z);
      else box(alley, 1.3, 0.08, 0.12, M.struct, x, a, z);
    }
    box(alley, 0.36, 0.04, 0.36, M.concreteDark, x, 0.02, z);
    addCollider(x - 0.1, x + 0.1, z - 0.1, z + 0.1, 0, top);
  };
  for (const x of [-8, -2, 4.5]) trackPost(x, -10.35, [2.68, 4.29], 'z');
  for (const x of [16, 22, 28]) trackPost(x, -10.1, [2.68, 4.09], 'z');
  for (const z of [-4, 2, 8]) trackPost(35.0, z, [4.09], 'x');
  for (const x of [29, 32]) trackPost(x, 9.8, [2.89], 'z');
  {
    // P-1122 tempered water: buried supply / return lines rise to the pump
    const pm = procPump(alley, { x: 37.0, z: -14.0, rotY: Math.PI / 2, s: 0.5, tag: 'P-1122', eqKey: 'P1122' });
    const s = pm.suction, d = pm.discharge;
    pipe([s, [37.0, s.y, -12.35], [37.0, -0.05, -12.35]], 0.08, { noSupports: true });
    gateValve(pipeGroup, [37.0, s.y, -12.68], V(0, 0, 1), V(0, 1, 0), 0.08, { id: 'P1122S', tag: 'HV-1122S', label: 'P-1122 suction', stand: [36.4, -11.4] });
    pipe([d, [37.0, 2.0, d.z], [37.9, 2.0, d.z], [37.9, -0.05, d.z]], 0.07, { flanges: false, noSupports: true });
    gateValve(pipeGroup, [37.0, 1.55, d.z], V(0, 1, 0), V(0, 0, 1), 0.07, { id: 'P1122D', tag: 'HV-1122D', label: 'P-1122 discharge', stand: [37.6, -11.4] });
    localStation(alley, 35.6, -11.6, 0, 'P1122', 'P-1122', [35.6, -10.95]);
  }
  finishEquip(alley, 'P-1102', V(9, 3.2, -14));
  proximity.push({ id: 'P-1102', pos: V(9, 0, -11.2), radius: 3.0 });

  // =========================================================================
  // E-103 KETTLE REBOILER + E-104 RESIDUE COOLER
  // =========================================================================
  const rebGroup = new THREE.Group();
  cyl(rebGroup, 0.65, 1.0, M.cladding, 8.5, 1.7, 3.2, 'x', 24);
  for (const fx of [8.05, 8.95]) cyl(rebGroup, 0.8, 0.12, M.flange, fx, 1.7, 3.2, 'x', 24);
  cyl(rebGroup, 0.65, 0.6, M.cladding, 9.3, 1.7, 3.2, 'x', 24, 1.0);
  cyl(rebGroup, 1.0, 4.8, M.cladding, 12.0, 1.7, 3.2, 'x', 28);
  const kh = sphere(rebGroup, 1.0, M.cladding, 14.4, 1.7, 3.2, 24);
  kh.scale.set(0.4, 1, 1);
  for (let xx = 10; xx < 14.2; xx += 1) cyl(rebGroup, 1.012, 0.04, M.steel, xx, 1.7, 3.2, 'x', 28);
  for (const sx of [10.2, 13.6]) box(rebGroup, 0.4, 0.75, 1.8, M.concrete, sx, 0.37, 3.2);
  tagPlate(rebGroup, 'E-1110 REBOILER', 12.0, 2.712, 3.2, 0, 1.6, 0.35).rotation.x = -Math.PI / 2;
  finishEquip(rebGroup, 'E-1110', V(12, 4.4, 3.2));
  addCollider(7.8, 14.9, 2.1, 4.3);
  proximity.push({ id: 'E-1110', pos: V(11.5, 0, 5.4), radius: 2.8 });

  pipe([[CX, 3.8, CZ + 1.9], [CX, 3.8, 0.4], [CX, 1.3, 0.4], [CX, 1.3, 2.25]], 0.2,
    { label: 'REBOILER FEED', style: 'hc', material: M.steel, collisionPadding: 0 });
  pipe([[12.8, 2.65, 3.2], [12.8, 6.4, 3.2], [12.8, 6.4, 0.2], [CX, 6.4, 0.2], [CX, 6.4, CZ + 1.87]], 0.24, { label: 'REBOILER RETURN', style: 'hc' });

  const coolGroup = new THREE.Group();
  shellTube(coolGroup, 16.4, 21.0, 1.25, 5.6, 0.45);
  for (const sx of [17.6, 20.2]) box(coolGroup, 0.3, 0.8, 1.0, M.concrete, sx, 0.4, 5.6);
  finishEquip(coolGroup, 'E-1120', V(18.7, 2.6, 5.6));
  addCollider(16.0, 21.5, 5.0, 6.2);
  proximity.push({ id: 'E-1120', pos: V(18.7, 0, 7.2), radius: 2.4 });
  pipe([[14.75, 1.2, 3.2], [17.5, 1.2, 3.2], [17.5, 1.2, 5.15]], 0.15,
    { label: 'ATM RESIDUE TO COOLER', style: 'hc', material: M.steel, collisionPadding: 0 });
  signBoard(19.4, 4.25, 0, ['CAUTION', 'HOT SURFACE'], { bg: '#eab308', fg: '#161616', w: 1.35, h: 0.48 });
  controlValve(pipeGroup, [16.1, 1.2, 3.2], V(1, 0, 0), V(0, 1, 0), 0.15, 'FV-027');
  pipe([[21.35, 1.25, 5.6], [27.5, 1.25, 5.6], [27.5, 5.5, 5.6], [27.5, 5.5, -12.5], [-50, 5.5, -12.5], [-50, 4.6, -12.5], [-50, 4.6, -15.5]], 0.16, { label: 'ATM RESIDUE TO STORAGE', style: 'hc', maxLabels: 4 });

  // =========================================================================
  // E-102 OVERHEAD AIR CONDENSER + V-101 REFLUX DRUM + P-102 REFLUX PUMP
  // =========================================================================
  const condGroup = new THREE.Group();
  const ex0 = 18, ex1 = 25.6, ez0 = -5.8, ez1 = -0.6;
  const condenserX0 = ex0 + 0.2, condenserX1 = ex1 - 0.2;
  const condenserZ0 = ez0 + 0.2, condenserZ1 = ez1 - 0.2;
  const fanDeckBeamZ = condenserZ1 - 0.24;
  const OH1 = 4.9;
  for (const lx of [condenserX0, condenserX1]) for (const lz of [condenserZ0, condenserZ1]) {
    box(condGroup, 0.3, 9.4, 0.3, M.struct, lx, 4.7, lz);
    box(condGroup, 0.6, 0.2, 0.6, M.concrete, lx, 0.1, lz);
    addCollider(lx - 0.25, lx + 0.25, lz - 0.25, lz + 0.25);
  }
  for (const [y, frontZ] of [[OH1 - 0.15, condenserZ1], [7.45, fanDeckBeamZ]]) {
    for (const z of [condenserZ0, frontZ]) {
      box(condGroup, condenserX1 - condenserX0, 0.22, 0.22, M.struct, (ex0 + ex1) / 2, y, z);
    }
    for (const x of [condenserX0, condenserX1]) {
      box(condGroup, 0.22, 0.22, frontZ - condenserZ0, M.struct, x, y, (condenserZ0 + frontZ) / 2);
    }
  }
  for (const lz of [condenserZ0, condenserZ1]) {
    const midpoint = (condenserX0 + condenserX1) / 2;
    seg(condGroup, [condenserX0, 0.3, lz], [midpoint, OH1 - 0.15, lz], 0.07, M.struct, 6);
    seg(condGroup, [condenserX1, 0.3, lz], [midpoint, OH1 - 0.15, lz], 0.07, M.struct, 6);
  }
  // Maintenance deck at 7.5 m
  box(condGroup, ex1 - ex0 + 1.2, 0.08, 1.0, M.grating, (ex0 + ex1) / 2, 7.6, ez1 + 0.5);
  for (const x of [condenserX0, (condenserX0 + condenserX1) / 2, condenserX1]) {
    box(condGroup, 0.16, 0.16, ez1 + 1 - fanDeckBeamZ, M.struct, x, 7.48, (fanDeckBeamZ + ez1 + 1) / 2);
  }
  handrailBox(condGroup, ex0 - 0.6, ex1 + 0.6, ez1, ez1 + 1.0, 7.6, ['n']);
  // Level 1 floor (4.9 m) carries D-1103; stair tower on the east face; ladder L1 → fan deck (7.6 m)
  box(condGroup, ex1 - ex0 + 0.3, 0.08, ez1 - ez0 + 0.3, M.grating, (ex0 + ex1) / 2, OH1, (ez0 + ez1) / 2);
  addFloor(ex0 - 0.15, ex1 + 0.15, ez0 - 0.15, ez1 + 0.15, OH1);
  // Solid guardrails round level 1: openings only for the stair landing (east) and the fan-deck ladder (south)
  handrailBox(condGroup, ex0 - 0.15, ex1 + 0.15, ez0 - 0.15, ez1 + 0.15, OH1,
    [{ e: 'e', from: -2.3, to: -1.0 }, { e: 's', from: 18.4, to: 19.6 }], { collide: true });
  guardRail(condGroup, [ex1 + 0.15, -2.3], [ex1 + 1.5, -2.3], OH1, true);   // landing north rail
  guardRail(condGroup, [ex1 + 1.5, -2.3], [ex1 + 1.5, -1.0], OH1, false);   // landing east rail (collider below)
  stairFlight(condGroup, ex1 + 0.4, ex1 + 1.5, -1.0, 2.8, 'z', 2.8, -1.0, 0, OH1);
  box(condGroup, 1.6, 0.08, 1.3, M.grating, ex1 + 0.7, OH1, -1.65);
  addFloor(ex1 - 0.1, ex1 + 1.5, -2.3, -1.0, OH1);
  addCollider(ex1 + 1.5, ex1 + 1.6, -2.3, 2.8);                 // outer stair rail
  addCollider(ex1 + 0.3, ex1 + 0.38, -0.9, 2.8, 0, OH1 + 1.2);  // inner stair rail
  ladder(condGroup, 19.0, -0.8, OH1, 7.6, 0, true);
  addFloor(ex0 - 0.6, ex1 + 0.6, ez1, ez1 + 1.0, 7.6);
  addLadder(19.0, -0.8, 0, OH1, 7.6, [19.0, -1.6], [20.2, 0.0], 'E-1111 fan deck 7.6 m');
  // Plenum + fin-tube bundle + headers
  box(condGroup, ex1 - ex0, 0.8, ez1 - ez0, M.steel, (ex0 + ex1) / 2, 8.9, (ez0 + ez1) / 2);
  const finMat = new THREE.MeshStandardMaterial({ map: canvasTex(finTubeCanvas(), [6, 1]), metalness: 0.6, roughness: 0.45 });
  box(condGroup, ex1 - ex0 - 1.0, 0.7, ez1 - ez0 - 0.2, finMat, (ex0 + ex1) / 2, 9.65, (ez0 + ez1) / 2);
  for (const hx of [ex0 + 0.4, ex1 - 0.4]) box(condGroup, 0.7, 0.9, ez1 - ez0 - 0.2, M.cladding, hx, 9.65, (ez0 + ez1) / 2);
  for (let hz = ez0 + 0.5; hz < ez1 - 0.3; hz += 0.5) {
    cyl(condGroup, 0.05, 0.05, M.steel, ex0 + 0.05, 9.65, hz, 'x', 8);
    cyl(condGroup, 0.05, 0.05, M.steel, ex1 - 0.05, 9.65, hz, 'x', 8);
  }
  handrailBox(condGroup, ex0, ex1, ez0, ez1, 10.0, []);
  // Fans under the plenum (forced draft)
  const fanRotors = [];
  for (const fxp of [20.0, 23.6]) {
    const ringM = cyl(condGroup, 1.45, 0.5, M.struct, fxp, 8.25, (ez0 + ez1) / 2, 'y', 32, 1.45, true);
    ringM.material = M.struct;
    box(condGroup, 0.3, 0.5, 0.3, M.motor, fxp, 7.1, (ez0 + ez1) / 2);
    cyl(condGroup, 0.22, 0.6, M.motor, fxp, 6.65, (ez0 + ez1) / 2, 'y', 16);
    const rotor = new THREE.Group();
    rotor.userData.dynamic = true;
    rotor.position.set(fxp, 8.25, (ez0 + ez1) / 2);
    cyl(rotor, 0.22, 0.25, M.guard, 0, 0, 0, 'y', 12);
    for (let b = 0; b < 4; b++) {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.03, 0.22), M.cladding);
      bl.position.x = 0.7;
      bl.rotation.x = 0.25;
      const h = new THREE.Group();
      h.rotation.y = (b * Math.PI) / 2;
      h.add(bl);
      rotor.add(h);
    }
    condGroup.add(rotor);
    fanRotors.push(rotor);
  }
  tagPlate(condGroup, 'E-1111 AIR CONDENSER', (ex0 + ex1) / 2, 8.9, ez1 + 0.02, 0, 2.6, 0.4);
  finishEquip(condGroup, 'E-1111', V((ex0 + ex1) / 2, 12.2, (ez0 + ez1) / 2));
  dyn.fanRotors = fanRotors;
  proximity.push({ id: 'E-1111', pos: V(ex1 + 1.8, 0, -1.2), radius: 2.6 });

  const drumGroup = new THREE.Group();
  hVessel(drumGroup, 21.8, 6.05, -3.2, 5.2, 1.05, 'x', M.cladding, false);
  for (const sx of [20.1, 23.5]) box(drumGroup, 0.4, 0.6, 1.7, M.struct, sx, 5.2, -3.2);
  cyl(drumGroup, 0.35, 1.0, M.cladding, 22.8, 4.6, -3.2, 'y', 16);
  const sgFrame = box(drumGroup, 0.18, 1.7, 0.12, M.frame, 19.0, 6.05, -2.0);
  void sgFrame;
  const sgFillMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
  const sgFill = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 0.1), sgFillMat);
  sgFill.position.set(19.0, 6.05, -1.93);
  sgFill.userData.dynamic = true;
  drumGroup.add(sgFill);
  tagPlate(drumGroup, 'D-1103', 21.8, 6.05, -2.12, 0, 0.8, 0.28);
  finishEquip(drumGroup, 'D-1103', V(21.8, 5.6, -3.2));
  addCollider(18.4, 25.2, -4.4, -2.0, OH1, 7.2);
  dyn.sgFill = sgFill;
  dyn.sgFillMat = sgFillMat;
  proximity.push({ id: 'D-1103', pos: V(21.8, 0, -0.8), radius: 2.4 });
  pipe([[25.2, 9.3, CZ], [25.2, 7.6, CZ], [23.6, 7.6, CZ], [23.6, 7.1, CZ]], 0.18, { label: 'CONDENSED OVERHEAD', style: 'hc' });

  const p102Group = new THREE.Group();
  const p102 = buildPump(p102Group, { x: 23.2, z: 1.8, s: 0.7, tag: 'P-1110' });
  finishEquip(p102Group, 'P-1110', V(23.2, 2.8, 1.8));
  addCollider(21.6, 24.8, 1.2, 2.4);
  dyn.p102 = { fan: p102.fan, spin: 1 };
  proximity.push({ id: 'P-1110', pos: V(23.2, 0, 3.2), radius: 2.0 });
  pipe([[20.2, 5.0, CZ], [20.2, p102.suction.y, CZ], [20.2, p102.suction.y, 1.8], [p102.suction.x, p102.suction.y, 1.8]], 0.13, { label: 'STABILIZER FEED', style: 'hc', noSupports: true });
  const pd = p102.discharge;
  // Cross the aisle in front of the E-1111 stair foot, clear of the flight and its rails.
  const feedCrossingZ = 4.25;
  pipe([[pd.x, pd.y, pd.z], [pd.x, 4.6, pd.z], [pd.x, 4.6, feedCrossingZ],
    [28.45, 4.6, feedCrossingZ], [28.45, 4.6, -6.0],
    [28.45, 10.5, -6.0], [29.98, 10.5, -6.0]], 0.13, { label: 'STABILIZER FEED', style: 'hc', maxLabels: 3 });
  controlValve(pipeGroup, [26.15, 4.6, feedCrossingZ], V(1, 0, 0), V(0, 1, 0), 0.13, 'FV-032');
  gateValve(pipeGroup, [21.15, p102.suction.y, 1.8], V(1, 0, 0), V(0, 1, 0), 0.13, { id: 'P1110S', tag: 'HV-1110S', label: 'P-1110 suction', stand: [21.15, 3.1] });
  gateValve(pipeGroup, [pd.x, 2.35, 1.8], V(0, 1, 0), V(0, 0, 1), 0.13, { id: 'P1110D', tag: 'HV-1110D', label: 'P-1110 discharge', stand: [pd.x, 3.1] });
  localStation(p102Group, 24.6, 2.9, 0, 'P1110', 'P-1110', [24.6, 3.55]);

  // Steam & condensate for reboiler, cooling water for E-104
  pipe([[49.5, 3.8, -6], [49.5, 7.0, -6], [49.5, 7.0, -13.9], [7.4, 7.0, -13.9], [7.4, 7.0, 3.2], [7.4, 1.95, 3.2], [8.0, 1.95, 3.2]], 0.18, { label: 'LP STEAM', style: 'steam', maxLabels: 4 });
  gateValve(pipeGroup, [7.4, 3.0, 3.2], V(0, -1, 0), V(-1, 0, 0), 0.18);
  pipe([[8.0, 1.3, 3.2], [6.6, 1.3, 3.2], [6.6, 6.6, 3.2], [6.6, 6.6, -13.2], [6.6, 7.0, -13.2], [55, 7.0, -13.2], [55, 7.6, -13.2], [55, 7.6, -8], [56.5, 7.6, -8], [56.5, 7.0, -8]], 0.1, { label: 'CONDENSATE RETURN', style: 'steam', maxLabels: 3, noCollide: true });
  pipe([[50, 3.9, -19.6], [44, 3.9, -19.6], [44, 3.9, -15.1], [44, 5.5, -15.1], [15.8, 5.5, -15.1], [15.8, 6.3, -15.1], [15.8, 6.3, 5.35], [15.8, 1.0, 5.35], [16.3, 1.0, 5.35]], 0.2, { label: 'COOLING WATER SUPPLY', style: 'water', maxLabels: 4 });
  pipe([[16.3, 1.5, 5.85], [15.2, 1.5, 5.85], [15.2, 6.0, 5.85], [15.2, 6.0, -14.4], [15.2, 5.5, -14.4], [41, 5.5, -14.4], [41, 5.5, -27], [41, 8.0, -27], [42.25, 8.0, -27]], 0.2, { label: 'COOLING WATER RETURN', style: 'water', maxLabels: 4 });

  // =========================================================================
  // E-1112 TOP PUMPAROUND AIR COOLER on top of the pipe rack (x 0…8)
  // =========================================================================
  const tpaGroup = new THREE.Group();
  box(tpaGroup, 8.2, 0.2, 4.2, M.struct, 4, 8.45, -14);
  for (const x of [0.5, 7.5]) for (const z of [-16, -12]) {
    box(tpaGroup, 0.32, 0.65, 0.22, M.struct, x, 8.025, z);
  }
  const tpaFin = new THREE.MeshStandardMaterial({ map: canvasTex(finTubeCanvas(), [5, 1]), metalness: 0.6, roughness: 0.45 });
  box(tpaGroup, 7.0, 0.6, 3.4, tpaFin, 4, 9.15, -14.1);
  for (const hx of [0.3, 7.7]) box(tpaGroup, 0.6, 0.8, 3.4, M.cladding, hx, 9.15, -14.1);
  const tpaFans = [];
  for (const fxp of [2.0, 6.0]) {
    cyl(tpaGroup, 1.35, 0.6, M.struct, fxp, 9.85, -14.1, 'y', 28, 1.35, true);
    const rotor = new THREE.Group();
    rotor.userData.dynamic = true;
    rotor.position.set(fxp, 9.9, -14.1);
    cyl(rotor, 0.2, 0.22, M.guard, 0, 0, 0, 'y', 12);
    for (let b = 0; b < 4; b++) {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.03, 0.2), M.cladding);
      bl.position.x = 0.65;
      bl.rotation.x = 0.25;
      const h = new THREE.Group();
      h.rotation.y = (b * Math.PI) / 2;
      h.add(bl);
      rotor.add(h);
    }
    tpaGroup.add(rotor);
    tpaFans.push(rotor);
  }
  const coolerDeckN = -12.1, coolerDeckS = -10.92, coolerLadderZ = -11.42;
  box(tpaGroup, 8.2, 0.08, coolerDeckS - coolerDeckN, M.grating, 4, 8.6, (coolerDeckN + coolerDeckS) / 2);
  for (const x of [0.18, 4, 7.82]) {
    box(tpaGroup, 0.16, 0.16, coolerDeckS - coolerDeckN, M.struct, x, 8.48, (coolerDeckN + coolerDeckS) / 2);
  }
  handrailBox(tpaGroup, -0.1, 8.1, coolerDeckN, coolerDeckS, 8.6, ['n', 'e']);
  addFloor(-0.1, 8.1, coolerDeckN, coolerDeckS, 8.6);
  ladder(tpaGroup, 8.5, coolerLadderZ, 0, 8.6, Math.PI / 2, true);
  addLadder(8.5, coolerLadderZ, Math.PI / 2, 0, 8.6, [9.35, -11.0], [7.4, coolerLadderZ], 'E-1112 cooler deck 8.6 m');
  tagPlate(tpaGroup, 'E-1112 TOP PA AIR COOLER', 4, 8.42, -11.885, 0, 2.6, 0.17);
  finishEquip(tpaGroup, 'E-1112', V(4, 11.3, -14));
  // inspect from the cooler deck (fans, louvres) or from grade beside the rack
  proximity.push({ id: 'E-1112', pos: V(4, 8.6, -11.5), radius: 4.6 });
  proximity.push({ id: 'E-1112', pos: V(4, 0, -8.6), radius: 2.4 });
  dyn.tpaFans = tpaFans;
  // Top pumparound loop: T-1101 draw → P-1102 (pump alley) → E-1112 → return above the draw
  pipe([[12.3, 23.0, -3.75], [12.3, 23.0, -10.7], [12.3, 4.4, -10.7], [13.0, 4.4, -10.7], [13.0, 4.4, -12.2]], 0.14, { label: 'TOP PA DRAW', style: 'hc', maxLabels: 2, flanges: false });
  pipe([[0.0, 9.15, -14.6], [-0.6, 9.15, -14.6], [-0.6, 9.15, -10.1], [11.8, 9.15, -10.1], [11.8, 24.6, -10.1], [11.8, 24.6, -4.33]], 0.12, { label: 'TOP PA RETURN', style: 'hc', maxLabels: 2 });

  // =========================================================================
  // 400 STABILIZER: T-1107 + E-1121 HP-steam reboiler, E-1122 condenser, D-1104, P-1114/P-1115
  // =========================================================================
  const stbGroup = new THREE.Group();
  const TX = 31.0, TZ = -6.0, TR = 1.05;
  cyl(stbGroup, TR + 0.4, 0.4, M.concrete, TX, 0.2, TZ, 'y', 8);
  cyl(stbGroup, TR + 0.03, 2.6, M.struct, TX, 1.7, TZ, 'y', 24);
  cyl(stbGroup, TR, 17.0, M.cladding, TX, 3.0 + 8.5, TZ, 'y', 28);
  const stTop = sphere(stbGroup, TR, M.cladding, TX, 20.0, TZ, 22);
  stTop.scale.y = 0.5;
  for (let y = 3.6; y < 19.8; y += 1.0) cyl(stbGroup, TR + 0.012, 0.04, M.steel, TX, y, TZ, 'y', 28);
  platformArc(stbGroup, TX, TZ, 8.0, TR + 0.05, TR + 1.0, Math.PI * 0.25, Math.PI * 1.5);
  addRingFloor(TX, TZ, TR + 0.05, TR + 1.0, Math.PI * 0.25, Math.PI * 1.5, 8.0);
  platformArc(stbGroup, TX, TZ, 16.0, TR + 0.05, TR + 1.0, Math.PI * 0.25, Math.PI * 1.5);
  addRingFloor(TX, TZ, TR + 0.05, TR + 1.0, Math.PI * 0.25, Math.PI * 1.5, 16.0);
  platformArc(stbGroup, TX, TZ, 20.6, 0, 1.4, 0, Math.PI * 2);
  addRingFloor(TX, TZ, 0, 1.4, 0, Math.PI * 2, 20.6);
  const LX = TX - TR - 0.45;
  ladder(stbGroup, LX, TZ, 0, 20.6, -Math.PI / 2, true);
  addLadder(LX, TZ, -Math.PI / 2, 0, 8.0, [LX - 0.95, TZ], [TX - 1.25, TZ - 0.9], 'T-1107 platform 8 m');
  addLadder(LX, TZ, -Math.PI / 2, 8.0, 16.0, [TX - 1.3, TZ + 0.7], [TX - 1.25, TZ - 0.9], 'T-1107 platform 16 m');
  addLadder(LX, TZ, -Math.PI / 2, 16.0, 20.6, [TX - 1.3, TZ + 0.7], [TX - 0.5, TZ - 0.3], 'T-1107 top 20.6 m');
  addCircle(TX, TZ, TR + 0.05, 0, 20.4);
  vesselPlate(stbGroup, 'T-1107 STABILIZER', TX, 2.2, TZ, TR + 0.03, 1.6, 0.36);
  // E-1121 kettle reboiler (HP steam) at grade, north of the tower
  cyl(stbGroup, 0.45, 0.8, M.cladding, 29.6, 1.3, -9.6, 'x', 20);
  cyl(stbGroup, 0.75, 3.0, M.cladding, 31.6, 1.3, -9.6, 'x', 24);
  const rbh = sphere(stbGroup, 0.75, M.cladding, 33.1, 1.3, -9.6, 18);
  rbh.scale.set(0.4, 1, 1);
  for (const sx of [30.6, 32.6]) box(stbGroup, 0.3, 0.6, 1.2, M.concrete, sx, 0.3, -9.6);
  tagPlate(stbGroup, 'E-1121', 31.6, 2.062, -9.6, 0, 0.8, 0.24).rotation.x = -Math.PI / 2;
  addCollider(29.1, 33.5, -10.4, -8.8, 0, 2.1);
  pipe([[TX, 3.4, TZ - TR], [TX, 3.4, -8.3], [30.6, 3.4, -8.3], [30.6, 3.4, -9.6], [30.6, 2.02, -9.6]], 0.12, { flanges: false, noSupports: true });
  pipe([[32.0, 2.02, -9.6], [32.0, 3.6, -9.6], [32.0, 3.6, -6.35]], 0.14, { flanges: false, noSupports: true });
  // E-1122 overhead condenser on a frame + D-1104 reflux drum below
  for (const fx of [29.2, 32.8]) for (const fz of [-3.9, -2.9]) box(stbGroup, 0.18, 4.6, 0.18, M.struct, fx, 2.3, fz);
  for (const x of [29.2, 32.8]) box(stbGroup, 0.18, 0.20, 1.18, M.struct, x, 4.52, -3.4);
  shellTube(stbGroup, 29.0, 33.0, 4.9, -3.4, 0.42);
  tagPlate(stbGroup, 'E-1122', 31.0, 5.332, -3.4, 0, 0.8, 0.24).rotation.x = -Math.PI / 2;
  hVessel(stbGroup, 31.0, 1.6, -1.6, 3.4, 0.7, 'x', M.cladding);
  tagPlate(stbGroup, 'D-1104', 31.0, 1.6, -0.89, 0, 0.8, 0.24);
  for (const fx of [29.2, 32.8]) for (const fz of [-3.9, -2.9]) addCollider(fx - 0.15, fx + 0.15, fz - 0.15, fz + 0.15);
  addCollider(28.9, 33.1, -2.35, -0.85, 0, 2.4);
  pipe([[TX, 20.4, TZ], [TX, 21.2, TZ], [TX, 21.2, -3.4], [32.4, 21.2, -3.4], [32.4, 5.3, -3.4]], 0.14, { label: 'STABILIZER OVHD', style: 'hc', maxLabels: 2 });
  pipe([[29.6, 4.5, -3.4], [29.6, 2.9, -3.4], [29.6, 2.9, -1.6], [29.6, 2.27, -1.6]], 0.1, { flanges: false, noSupports: true });
  // P-1114 reflux / P-1115 LPG pumps
  procPump(stbGroup, { x: 32.0, z: 2.4, s: 0.5, tag: 'P-1114', eqKey: 'P1114' });
  procPump(stbGroup, { x: 32.0, z: 4.0, s: 0.5, tag: 'P-1115', eqKey: 'P1115' });
  // D-1104 bottoms → P-1114 / P-1115 suctions; P-1114 reflux back to the top of T-1107
  pipe([[30.4, 0.93, -1.6], [30.4, 0.56, -1.6], [30.4, 0.56, 4.0], [30.98, 0.56, 4.0]], 0.08, { flanges: false, noSupports: true, noCollide: true });
  pipe([[30.4, 0.56, 2.4], [30.98, 0.56, 2.4]], 0.08, { flanges: false, noSupports: true, noCollide: true });
  for (const [pz, ptag, key, hz] of [[2.4, 'P-1114', 'P1114', 2.85], [4.0, 'P-1115', 'P1115', 4.45]]) {
    gateValve(pipeGroup, [30.7, 0.56, pz], V(1, 0, 0), V(0, 1, 0), 0.08, { id: `${key}S`, tag: `HV-${ptag.slice(2)}S`, label: `${ptag} suction`, stand: [29.75, pz - 0.45] });
    gateValve(pipeGroup, [31.38, 1.65, pz], V(0, 1, 0), V(-1, 0, 0), 0.08, { id: `${key}D`, tag: `HV-${ptag.slice(2)}D`, label: `${ptag} discharge`, stand: [29.75, hz] });
    localStation(stbGroup, 33.65, pz, Math.PI / 2, key, ptag, [34.2, pz]);
  }
  pipe([[31.375, 1.0, 2.4], [31.375, 6.2, 2.4], [34.0, 6.2, 2.4], [34.0, 6.2, -6.0], [34.0, 19.0, -6.0], [TX + TR - 0.03, 19.0, -6.0]], 0.08,
    { label: 'STABILIZER REFLUX', style: 'hc', maxLabels: 1, noSupports: true });
  pipe([[31.4, 0.9, 4.0], [31.4, 5.8, 4.0], [33.0, 5.8, 4.0], [33.0, 5.8, -13.35]], 0.1, { label: 'LPG TO STORAGE', style: 'gas', maxLabels: 2 });
  shellTube(stbGroup, 27.2, 29.35, 1.5, -5.0, 0.29);
  addCollider(27.2, 29.35, -5.4, -4.6, 0, 1.9);
  pipe([[TX - 1.02, 2.65, TZ], [29.65, 2.65, TZ], [29.65, 1.5, TZ], [29.65, 1.5, -5.0], [29.32, 1.5, -5.0]],
    0.12, { label: 'NAPHTHA FROM STABILIZER', style: 'hc', noSupports: true });
  pipe([[27.22, 1.5, -5.0], [26.9, 1.5, -5.0], [26.9, 5.5, -5.0], [26.9, 5.5, -13.1], [-50.8, 5.5, -13.1], [-50.8, 5.5, -15.5]],
    0.13, { label: 'NAPHTHA PRODUCT', style: 'hc', maxLabels: 3 });
  // Battery limits: the rundown lines drop to grade at a B/L block valve and leave the unit
  // underground to offsite storage; fuel gas arrives the same way from the refinery fuel-gas system.
  batteryLimit(-50.0, -15.5, 4.6, 0.16, 'hc');
  batteryLimit(-50.8, -15.5, 5.5, 0.13, 'hc');
  signBoard(-50.4, -16.6, 0, ['BATTERY LIMIT', 'Residue · Naphtha → offsite storage'], { bg: '#1e3a8a', w: 2.6, h: 0.8 });
  batteryLimit(33.0, -13.35, 5.8, 0.1, 'gas');
  tagPlate(pipeGroup, 'B/L · LPG TO OFFSITE', 33.0, 2.3, -13.22, 0, 0.9, 0.2);
  finishEquip(stbGroup, 'T-1107', V(TX, 22.5, TZ));
  proximity.push({ id: 'T-1107', pos: V(TX - 1.6, 0, TZ + 2.2), radius: 3.0 });

  // =========================================================================
  // 500 RUNDOWN: kero coolers E-1114/E-1115, LGO/HGO vacuum dryers T-1105/T-1106, A-1102 ejectors
  // =========================================================================
  const coolerGroup = new THREE.Group();
  shellTube(coolerGroup, 16.6, 20.6, 1.0, 8.0, 0.38);
  shellTube(coolerGroup, 16.6, 20.6, 2.0, 8.0, 0.38);
  for (const sx of [17.6, 19.8]) {
    box(coolerGroup, 0.3, 0.62, 0.9, M.concrete, sx, 0.31, 8.0);
    for (const z of [7.6, 8.4]) box(coolerGroup, 0.12, 1.02, 0.12, M.struct, sx, 1.13, z);
    box(coolerGroup, 0.16, 0.14, 0.92, M.struct, sx, 1.55, 8.0);
  }
  tagPlate(coolerGroup, 'E-1114 / E-1115 KERO COOLERS', 18.6, 2.392, 8.0, 0, 2.4, 0.27).rotation.x = -Math.PI / 2;
  addCollider(16.2, 21.0, 7.55, 8.45, 0, 2.5);
  finishEquip(coolerGroup, 'E-1114', V(18.6, 3.4, 8.0));
  proximity.push({ id: 'E-1114', pos: V(18.6, 0, 9.3), radius: 2.3 });

  const rdGroup = new THREE.Group();
  for (const [dx, tag] of [[23.4, 'T-1105 LGO DRYER'], [25.4, 'T-1106 HGO DRYER']]) {
    cyl(rdGroup, 0.7, 5.2, M.cladding, dx, 3.1, 7.6, 'y', 22);
    const tp = sphere(rdGroup, 0.7, M.cladding, dx, 5.7, 7.6, 18);
    tp.scale.y = 0.5;
    for (const lz of [-0.5, 0.5]) for (const lx of [-0.5, 0.5]) box(rdGroup, 0.12, 0.9, 0.12, M.struct, dx + lx, 0.45, 7.6 + lz);
    vesselPlate(rdGroup, tag, dx, 2.2, 7.6, 0.7, 1.3, 0.24);
    addCircle(dx, 7.6, 0.75, 0, 6.2);
  }
  // A-1102 ejector package: two ejector stages, inter-condenser and hotwell on a skid
  const ejectorGroup = new THREE.Group();
  box(ejectorGroup, 2.6, 0.25, 1.6, M.struct, 27.6, 0.12, 8.1);
  box(ejectorGroup, 1.4, 0.8, 0.9, M.steel, 27.6, 0.65, 8.1);
  shellTube(ejectorGroup, 26.6, 28.6, 1.7, 8.1, 0.28);
  for (const x of [27.05, 28.12]) {
    box(ejectorGroup, 0.18, 0.4, 0.48, M.struct, x, 1.25, 8.1);
  }
  const vacuumHeaderY = 6.4;
  const vacuumPipeRadius = 0.09;
  for (const [x, pipeZ] of [[24.4, 7.6], [26.4, 7.75]]) {
    const postZ = 6.45;
    const armY = vacuumHeaderY - vacuumPipeRadius - 0.12;
    box(ejectorGroup, 0.44, 0.17, 0.44, M.concreteDark, x, 0.085, postZ);
    box(ejectorGroup, 0.18, armY - 0.17, 0.18, M.struct, x, (armY + 0.17) / 2, postZ);
    box(ejectorGroup, 0.18, 0.16, pipeZ - postZ + 0.18, M.struct, x, armY, (postZ + pipeZ) / 2);
    box(ejectorGroup, 0.24, 0.06, 0.13, M.steel, x, vacuumHeaderY - vacuumPipeRadius - 0.03, pipeZ);
    seg(ejectorGroup, [x, armY - 0.95, postZ], [x, armY, pipeZ - 0.1], 0.055, M.struct, 8);
    addCollider(x - 0.22, x + 0.22, postZ - 0.22, postZ + 0.22, 0, armY);
  }
  const commonTee = [25.4, vacuumHeaderY, 7.6];
  const firstStageInlet = [26.7, 2.4, 7.75];
  const firstStageOutlet = [28.4, 2.9, 7.75];
  const secondStageInlet = [26.7, 2.4, 8.45];
  const secondStageOutlet = [28.4, 2.9, 8.45];
  const skidPipe = { group: ejectorGroup, material: M.steel, noSupports: true, maxLabels: 1 };
  pipe([[23.4, 6.04, 7.6], [23.4, vacuumHeaderY, 7.6], commonTee,
        [26.4, vacuumHeaderY, 7.6], [26.4, vacuumHeaderY, 7.75], [26.4, 2.4, 7.75], firstStageInlet],
    vacuumPipeRadius, { ...skidPipe, label: 'A-1102 VACUUM HEADER' });
  pipe([[25.4, 6.04, 7.6], commonTee], vacuumPipeRadius, { ...skidPipe, streamName: 'T-1106 vacuum connection' });
  pipe([firstStageInlet, firstStageOutlet, [28.4, 2.16, 7.75], [28.25, 2.16, 8.1], [28.25, 1.98, 8.1]],
    0.07, { ...skidPipe, streamName: 'A-1102 first stage to inter-condenser' });
  pipe([[26.88, 1.98, 8.1], [26.88, 2.4, 8.1], secondStageInlet, secondStageOutlet, [28.15, 2.9, 8.45],
        [28.15, 1.05, 8.45]], 0.07, { ...skidPipe, streamName: 'A-1102 second stage skid piping' });
  tagPlate(ejectorGroup, 'A-1102 EJECTORS', 27.6, 0.79, 8.565, 0, 1.2, 0.22);
  addCollider(26.25, 28.95, 7.25, 8.95, 0, 3.1);
  finishEquip(ejectorGroup, 'A-1102', V(28.1, 3.55, 8.1));
  proximity.push({ id: 'A-1102', pos: V(27.6, 0, 9.5), radius: 2.4 });
  finishEquip(rdGroup, 'T-1105', V(23.4, 7.2, 7.6));
  proximity.push({ id: 'T-1105', pos: V(24.4, 0, 9.6), radius: 3.2 });

  // =========================================================================
  // FL-101 FLARE + V-901 KNOCK-OUT DRUM
  // =========================================================================
  const flareGroup = new THREE.Group();
  hVessel(flareGroup, -48, 1.7, -31.6, 4.6, 1.0, 'z', M.cladding);
  box(flareGroup, 4, 0.5, 4, M.concrete, -48, 0.25, -38.5);
  cyl(flareGroup, 0.55, 30, M.steel, -48, 15.5, -38.5, 'y', 16, 0.45);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    const bx = -48 + Math.cos(a) * 3.2;
    const bz = -38.5 + Math.sin(a) * 3.2;
    seg(flareGroup, [bx, 0.3, bz], [-48 + Math.cos(a) * 0.5, 29, -38.5 + Math.sin(a) * 0.5], 0.09, M.struct, 6);
    for (const h of [6, 14, 22]) {
      const t = h / 29;
      const a2 = a + (Math.PI * 2) / 3;
      seg(flareGroup,
        [bx + (-48 + Math.cos(a) * 0.5 - bx) * t, h, bz + (-38.5 + Math.sin(a) * 0.5 - bz) * t],
        [-48 + Math.cos(a2) * 3.2 + (Math.cos(a2) * 0.5 - Math.cos(a2) * 3.2) * t, h, -38.5 + Math.sin(a2) * 3.2 + (Math.sin(a2) * 0.5 - Math.sin(a2) * 3.2) * t],
        0.05, M.struct, 6);
    }
  }
  const flareTip = new THREE.Group();
  flareTip.userData.dynamic = true;
  flareTip.position.set(-48, 30.6, -38.5);
  const outerFlameMat = new THREE.MeshBasicMaterial({ color: '#ff6d1a', transparent: true, opacity: 0.88 });
  const outerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.2, 12), outerFlameMat);
  outerFlame.position.y = 1.4;
  flareTip.add(outerFlame);
  const innerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.9, 10), new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.95 }));
  innerFlame.position.y = 0.85;
  flareTip.add(innerFlame);
  const flareLight = new THREE.PointLight('#ff7b1c', 4, 40);
  flareLight.position.y = 2.0;
  flareTip.add(flareLight);
  flareGroup.add(flareTip);
  pipe([[-48, 1.7, -29.5], [-48, 2.7, -29.5]], 0.28, { streamName: 'Flare knock-out drum inlet', flanges: false });
  pipe([[-48, 1.7, -33.55], [-48, 2.7, -33.55], [-48, 2.7, -38.08]], 0.28, { label: 'TO FLARE', style: 'flare' });
  finishEquip(flareGroup, 'FL-901', V(-48, 35, -38.5));
  addCollider(-50.2, -45.8, -40.6, -29.0);
  dyn.flareTip = flareTip;
  dyn.flareLight = flareLight;
  proximity.push({ id: 'FL-901', pos: V(-48, 0, -27), radius: 4.5 });

  // =========================================================================
  // UTILITY AREA: CT-101 cooling tower, CW pumps, B-101 boiler, D-401, TK-401
  // =========================================================================
  const ctGroup = new THREE.Group();
  const cx0 = 42, cx1 = 58, cz0 = -31, cz1 = -23;
  box(ctGroup, cx1 - cx0, 0.9, cz1 - cz0, M.concrete, (cx0 + cx1) / 2, 0.45, (cz0 + cz1) / 2);
  const louverMat = new THREE.MeshStandardMaterial({ map: canvasTex(louverCanvas(), [4, 1]), roughness: 0.7 });
  const casing = new THREE.Mesh(new THREE.BoxGeometry(cx1 - cx0 - 0.6, 7.7, cz1 - cz0 - 0.6), [M.ctPanel, M.ctPanel, M.ctPanel, M.ctPanel, louverMat, louverMat]);
  casing.position.set((cx0 + cx1) / 2, 4.75, (cz0 + cz1) / 2);
  shade(casing);
  ctGroup.add(casing);
  for (let x = cx0 + 0.3; x <= cx1 - 0.3 + 0.01; x += (cx1 - cx0 - 0.6) / 4) {
    for (const z of [cz0 + 0.25, cz1 - 0.25]) box(ctGroup, 0.2, 7.7, 0.2, M.struct, x, 4.75, z);
  }
  box(ctGroup, cx1 - cx0, 0.3, cz1 - cz0, M.ctPanel, (cx0 + cx1) / 2, 8.75, (cz0 + cz1) / 2);
  const towerDeckY = 8.9;
  const towerStairTop = cz0 + 0.9;
  const towerStairInner = cx1 + 0.35;
  const towerStairOuter = cx1 + 1.65;
  handrailBox(ctGroup, cx0, cx1, cz0, cz1, towerDeckY, ['e']);
  handrail(ctGroup, [cx1, towerDeckY, towerStairTop], [cx1, towerDeckY, cz1], { toeBoard: true });
  const ctFans = [];
  const plumes = [];
  const stackMat = std('#8ea5b8', 0.2, 0.55, { side: THREE.DoubleSide });
  for (const fxp of [46, 54]) {
    cyl(ctGroup, 2.6, 3.0, stackMat, fxp, 10.4, (cz0 + cz1) / 2, 'y', 36, 2.35, true);
    torus(ctGroup, 2.38, 0.06, M.struct, fxp, 11.9, (cz0 + cz1) / 2);
    const rotor = new THREE.Group();
    rotor.userData.dynamic = true;
    rotor.position.set(fxp, 9.6, (cz0 + cz1) / 2);
    cyl(rotor, 0.35, 0.4, M.motorDark, 0, 0, 0, 'y', 14);
    for (let b = 0; b < 6; b++) {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.04, 0.35), M.ctPanel);
      bl.position.x = 1.15;
      bl.rotation.x = 0.3;
      const h = new THREE.Group();
      h.rotation.y = (b * Math.PI) / 3;
      h.add(bl);
      rotor.add(h);
    }
    ctGroup.add(rotor);
    ctFans.push(rotor);
    const plumeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', transparent: true, opacity: 0.22, roughness: 1, depthWrite: false });
    for (let k = 0; k < 5; k++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 8), plumeMat);
      puff.userData.dynamic = true;
      puff.position.set(fxp, 12 + k * 1.6, (cz0 + cz1) / 2);
      ctGroup.add(puff);
      plumes.push({ mesh: puff, base: V(fxp, 12, (cz0 + cz1) / 2), t: k / 5 });
    }
  }
  // Basin water visible at the end + stair
  // Stair up the east end to the fan deck (8.9 m)
  const towerStairFoot = cz1 - 0.1;
  stairFlight(ctGroup, towerStairInner, towerStairOuter, towerStairTop, towerStairFoot, 'z', towerStairFoot, towerStairTop, 0.2, towerDeckY);
  box(ctGroup, towerStairOuter - cx1, 0.08, towerStairTop - cz0, M.grating,
    (cx1 + towerStairOuter) / 2, towerDeckY, (cz0 + towerStairTop) / 2);
  handrail(ctGroup, [cx1, towerDeckY, cz0], [towerStairOuter, towerDeckY, cz0], { toeBoard: true });
  handrail(ctGroup, [towerStairOuter, towerDeckY, cz0], [towerStairOuter, towerDeckY, towerStairTop], { toeBoard: true });
  handrail(ctGroup, [cx1, towerDeckY, towerStairTop], [towerStairInner, towerDeckY, towerStairTop]);
  addFloor(cx1, towerStairOuter, cz0, towerStairTop, towerDeckY);
  addFloor(cx0, cx1, cz0, cz1, towerDeckY);
  addCollider(towerStairOuter, towerStairOuter + 0.2, cz0, towerStairFoot, 0, towerDeckY + 1.05);
  for (const fxp of [46, 54]) addCircle(fxp, (cz0 + cz1) / 2, 2.65, 8.9, 13);
  tagPlate(ctGroup, 'CT-101 COOLING TOWER', (cx0 + cx1) / 2, 0.51, cz1 + 0.013, 0, 3.0, 0.40);
  finishEquip(ctGroup, 'CT-101', V(50, 14.5, -27));
  addCollider(cx0 - 0.2, cx1 + 0.2, cz0 - 0.2, cz1 + 0.2, 0, 8.85);
  dyn.ctFans = ctFans;
  dyn.plumes = plumes;
  proximity.push({ id: 'CT-101', pos: V(50, 0, -21.5), radius: 4.5 });

  // CW pumps P-401A/B (motor towards south)
  const cwGroup = new THREE.Group();
  const cwPumps = [];
  for (const px of [46, 50]) {
    const pmp = buildPump(cwGroup, { x: px, z: -18.6, rotY: -Math.PI / 2, s: 0.8, tag: px === 46 ? 'P-401A' : 'P-401B' });
    cwPumps.push(pmp);
    addCollider(px - 0.7, px + 0.7, -20.5, -16.8);
    const u = px === 46 ? 'A' : 'B';
    pipe([[px, pmp.suction.y, cz1 + 0.1], [px, pmp.suction.y, pmp.suction.z]],
      0.16, { flanges: false, noSupports: true, temperaturePoint: 'cwS', streamName: `P-401${u} suction` });
    gateValve(cwGroup, [px, pmp.suction.y, -21.6], V(0, 0, 1), V(0, 1, 0), 0.16,
      { id: `P401${u}S`, tag: `HV-401${u}S`, label: `P-401${u} suction`, stand: [px + 1.25, -21.5] });
    pipe([[px, pmp.discharge.y, pmp.discharge.z], [px, 3.9, pmp.discharge.z], [px, 3.9, -19.6]],
      0.14, { flanges: false, temperaturePoint: 'cwS', streamName: `P-401${u} discharge` });
    gateValve(cwGroup, [px, 3.0, pmp.discharge.z], V(0, 1, 0), V(1, 0, 0), 0.14,
      { id: `P401${u}D`, tag: `HV-401${u}D`, label: `P-401${u} discharge`, stand: [px + 1.25, pmp.discharge.z] });
  }
  pipe([[46, 3.9, -19.6], [50, 3.9, -19.6]], 0.18, { temperaturePoint: 'cwS', streamName: 'P-401 common discharge', flanges: false });
  optimize(cwGroup);
  scene.add(cwGroup);
  dyn.cwFans = cwPumps.map((p) => p.fan);

  const boilerGroup = new THREE.Group();
  box(boilerGroup, 8.4, 0.35, 3.6, M.struct, 49, 0.18, -6);
  cyl(boilerGroup, 1.5, 7, M.cladding, 49, 2.3, -6, 'x', 32);
  for (let x = 46; x <= 52; x += 1) cyl(boilerGroup, 1.515, 0.05, M.steel, x, 2.3, -6, 'x', 32);
  box(boilerGroup, 0.9, 3.2, 3.2, std('#1e4f8a', 0.4, 0.5), 45.1, 2.0, -6);
  const burnerGlow = new THREE.MeshStandardMaterial({ color: '#ff8a2a', emissive: '#ff6a00', emissiveIntensity: 1.5 });
  cyl(boilerGroup, 0.15, 0.06, burnerGlow, 44.62, 2.3, -6, 'x', 14);
  cyl(boilerGroup, 0.7, 0.8, std('#1e4f8a', 0.4, 0.5), 44.0, 1.4, -8.0, 'z', 20);
  box(boilerGroup, 0.7, 0.6, 0.7, M.motor, 44.0, 1.4, -9.0);
  box(boilerGroup, 0.9, 3.2, 3.0, M.steel, 52.9, 2.0, -6);
  cyl(boilerGroup, 0.5, 11, M.steel, 52.9, 9.1, -6, 'y', 16);
  for (const sx of [47.5, 50.5]) cyl(boilerGroup, 0.12, 0.5, M.redPaint, sx, 4.0, -6, 'y', 10);
  cyl(boilerGroup, 0.28, 0.4, M.cladding, 49.5, 3.85, -6, 'y', 14);
  box(boilerGroup, 8.3, 0.08, 1.2, M.grating, 49.45, 4.0, -4.3);
  handrailBox(boilerGroup, 45.3, 53.6, -4.9, -3.7, 4.0, ['n', 'e']);
  ladder(boilerGroup, 53.75, -4.3, 0, 4.0, Math.PI / 2, true);
  addFloor(45.3, 53.6, -4.9, -3.7, 4.0);
  addLadder(53.75, -4.3, Math.PI / 2, 0, 4.0, [54.55, -4.3], [52.7, -4.3], 'B-101 top platform 4 m');
  const panelLcd = makeLcd('B-101 STEAM', 'barg');
  panelLcd.set('10.5');
  box(boilerGroup, 1.0, 1.8, 0.5, std('#d1d5db', 0.3, 0.5), 44.2, 0.9, -3.6);
  plane(boilerGroup, 0.5, 0.3, panelLcd.mat, 44.2, 1.4, -3.34);
  tagPlate(boilerGroup, 'B-101 STEAM BOILER', 49, 2.3, -4.48, 0, 2.8, 0.45);
  finishEquip(boilerGroup, 'B-101', V(49, 6.0, -6));
  addCollider(43.3, 53.5, -9.6, -3.4, 0, 3.95);
  addCircle(52.9, -6, 0.55, 3.95, 15);
  dyn.burnerGlow = burnerGlow;
  proximity.push({ id: 'B-101', pos: V(48, 0, -2.2), radius: 3.5 });

  const utilMisc = new THREE.Group();
  // Deaerator D-401 on stand
  for (const lz of [-9.5, -6.5]) for (const lx of [55.8, 57.2]) box(utilMisc, 0.2, 5.3, 0.2, M.struct, lx, 2.65, lz);
  for (const z of [-9.5, -6.5]) box(utilMisc, 1.6, 0.3, 0.24, M.struct, 56.5, 5.36, z);
  hVessel(utilMisc, 56.5, 6.2, -8, 4.4, 0.9, 'z', M.cladding, false);
  cyl(utilMisc, 0.5, 1.6, M.cladding, 56.5, 7.6, -8.8, 'y', 18);
  tagPlate(utilMisc, 'D-401', 57.413, 6.2, -8.0, Math.PI / 2, 0.8, 0.25);
  addCollider(55.5, 57.5, -9.8, -6.2);
  // Demin water tank TK-401
  cyl(utilMisc, 2.4, 6, M.tank, 57, 3.0, -17, 'y', 32);
  cyl(utilMisc, 2.45, 0.5, M.tank, 57, 6.2, -17, 'y', 32, 0.4);
  ladder(utilMisc, 54.45, -17, 0, 6, -Math.PI / 2, true);
  addCone(57, -17, 2.45, 5.95, 6.45);
  addLadder(54.45, -17, -Math.PI / 2, 0, 6.0, [53.85, -17], [55.4, -17], 'TK-401 roof 6 m');
  const tkDecal = new THREE.Mesh(
    new THREE.CylinderGeometry(2.42, 2.42, 1.0, 24, 1, true, -Math.PI / 2 - 0.5, 1.0),
    new THREE.MeshStandardMaterial({ map: canvasTex(signCanvas(['TK-401 DEMIN'], { bg: '#eceff2', fg: '#1e3a8a', border: '#eceff2', w: 512, h: 128 })), transparent: true })
  );
  tkDecal.position.set(57, 4.2, -17);
  utilMisc.add(tkDecal);
  addCircle(57, -17, 2.45, 0, 5.9);
  optimize(utilMisc);
  scene.add(utilMisc);

  scene.add(pipeGroup);
  optimize(pipeGroup);
  buildLabelAtlas();
  scene.add(labelGroup);

  // =========================================================================
  // BUILDINGS (precast concrete, windows, canopy, parapet, rooftop units)
  // =========================================================================
  function buildBuilding(o) {
    const g = new THREE.Group();
    const t = 0.3;
    const H = o.h;
    const wallH = H + 0.7;
    const { x0, x1, z0, z1 } = o;
    const W = x1 - x0;
    const D = z1 - z0;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const dw = o.doorW ?? 2.8;
    const doorH = 2.7;
    const panelCanvas = wallPanelCanvas(o.wallColor ?? '#d8d4cb');
    const wallMat = (len) => new THREE.MeshStandardMaterial({ map: canvasTex(panelCanvas, [len / 3, 1]), roughness: 0.85 });

    box(g, W + 0.6, 0.06, D + 0.6, M.concreteDark, cx, 0.03, cz);
    const floor = box(g, W - 2 * t, 0.06, D - 2 * t, std(o.floorColor ?? '#9aa3ad', 0.05, 0.55), cx, 0.07, cz);
    floor.userData.dynamic = true;
    roomFloors.add(floor);

    const addWall = (w, d, x, z, len) => {
      box(g, w, wallH, d, wallMat(len), x, wallH / 2, z);
      addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2);
    };
    addWall(W, t, cx, z1 - t / 2, W);
    addWall(t, D, x0 + t / 2, cz, D);
    addWall(t, D, x1 - t / 2, cz, D);
    const lw = o.doorX - dw / 2 - x0;
    const rw = x1 - (o.doorX + dw / 2);
    addWall(lw, t, x0 + lw / 2, z0 + t / 2, lw);
    addWall(rw, t, x1 - rw / 2, z0 + t / 2, rw);
    box(g, dw, wallH - doorH, t, wallMat(dw), o.doorX, doorH + (wallH - doorH) / 2, z0 + t / 2);

    // Accent band & coping
    const accent = std(o.accent ?? '#1e3a5f', 0.3, 0.5);
    box(g, W + 0.06, 0.35, 0.06, accent, cx, H - 0.15, z0 - 0.03);
    box(g, W + 0.06, 0.35, 0.06, accent, cx, H - 0.15, z1 + 0.03);
    box(g, 0.06, 0.35, D + 0.06, accent, x0 - 0.03, H - 0.15, cz);
    box(g, 0.06, 0.35, D + 0.06, accent, x1 + 0.03, H - 0.15, cz);
    box(g, W + 0.12, 0.08, t + 0.12, M.frame, cx, wallH + 0.04, z0 + t / 2);
    box(g, W + 0.12, 0.08, t + 0.12, M.frame, cx, wallH + 0.04, z1 - t / 2);
    box(g, t + 0.12, 0.08, D, M.frame, x0 + t / 2, wallH + 0.04, cz);
    box(g, t + 0.12, 0.08, D, M.frame, x1 - t / 2, wallH + 0.04, cz);

    // Door frame, open door leaves, canopy, steps, sign, lamp
    for (const s of [-1, 1]) box(g, 0.12, doorH, t + 0.1, M.frame, o.doorX + s * (dw / 2 - 0.06), doorH / 2, z0 + t / 2);
    box(g, dw, 0.14, t + 0.1, M.frame, o.doorX, doorH - 0.07, z0 + t / 2);
    for (const s of [-1, 1]) {
      const leaf = box(g, dw / 2 - 0.1, doorH - 0.15, 0.06, std('#4b5563', 0.5, 0.45), 0, (doorH - 0.15) / 2, 0);
      leaf.position.set(o.doorX + s * (dw / 2 - 0.1), (doorH - 0.15) / 2, z0 + t + (dw / 4));
      leaf.rotation.y = s * Math.PI / 2.2;
      leaf.position.x = o.doorX + s * (dw / 2 - 0.12);
    }
    box(g, dw + 1.6, 0.16, 1.6, M.frame, o.doorX, doorH + 0.45, z0 - 0.8);
    box(g, dw + 0.8, 0.08, 1.2, M.concreteDark, o.doorX, 0.04, z0 - 0.6);
    const lampMat = new THREE.MeshStandardMaterial({ color: '#fff7d6', emissive: '#ffe9a8', emissiveIntensity: 0.6 });
    box(g, 0.5, 0.06, 0.3, lampMat, o.doorX, doorH + 0.35, z0 - 0.8);
    const signMat = new THREE.MeshStandardMaterial({ map: canvasTex(signCanvas(o.sign, { bg: o.accent ?? '#1e3a5f' })), roughness: 0.45 });
    const signW = Math.min(W * 0.55, 6.5);
    plane(g, signW, signW / 4, signMat, cx + (o.signOffset ?? 0), H + 0.12, z0 - 0.04, Math.PI);

    // Windows: frame + glass (outside and inside faces)
    for (const wnd of o.windows ?? []) {
      const { side, from, to, sill = 1.0, top = 2.6 } = wnd;
      const len = to - from;
      const mid = (from + to) / 2;
      const hh = top - sill;
      const yc = sill + hh / 2;
      const nMull = Math.max(1, Math.round(len / 1.4));
      if (side === 'n' || side === 's') {
        const zo = side === 'n' ? z0 - 0.03 : z1 + 0.03;
        const zi = side === 'n' ? z0 + t + 0.02 : z1 - t - 0.02;
        box(g, len + 0.16, hh + 0.16, 0.06, M.frame, mid, yc, zo);
        plane(g, len, hh, M.glass, mid, yc, zo + (side === 'n' ? -0.035 : 0.035), side === 'n' ? Math.PI : 0);
        plane(g, len, hh, M.glassIn, mid, yc, zi, side === 'n' ? 0 : Math.PI);
        for (let i = 1; i < nMull; i++) box(g, 0.06, hh, 0.08, M.frame, from + (len * i) / nMull, yc, zo + (side === 'n' ? -0.04 : 0.04));
        box(g, len + 0.3, 0.08, 0.25, M.concreteDark, mid, sill - 0.08, zo + (side === 'n' ? -0.1 : 0.1));
      } else {
        const xo = side === 'w' ? x0 - 0.03 : x1 + 0.03;
        const xi = side === 'w' ? x0 + t + 0.02 : x1 - t - 0.02;
        box(g, 0.06, hh + 0.16, len + 0.16, M.frame, xo, yc, mid);
        plane(g, len, hh, M.glass, xo + (side === 'w' ? -0.035 : 0.035), yc, mid, side === 'w' ? -Math.PI / 2 : Math.PI / 2);
        plane(g, len, hh, M.glassIn, xi, yc, mid, side === 'w' ? Math.PI / 2 : -Math.PI / 2);
        for (let i = 1; i < nMull; i++) box(g, 0.08, hh, 0.06, M.frame, xo + (side === 'w' ? -0.04 : 0.04), yc, from + (len * i) / nMull);
        box(g, 0.25, 0.08, len + 0.3, M.concreteDark, xo + (side === 'w' ? -0.1 : 0.1), sill - 0.08, mid);
      }
    }

    // Downpipes
    for (const [dx, dz] of [[x0 + 0.1, z0 - 0.1], [x1 - 0.1, z0 - 0.1], [x0 + 0.1, z1 + 0.1], [x1 - 0.1, z1 + 0.1]]) {
      cyl(g, 0.06, wallH, M.frame, dx, wallH / 2, dz, 'y', 8);
    }

    // Removable roof (slab + HVAC + vents + ceiling lights)
    const roof = new THREE.Group();
    box(roof, W - 2 * t + 0.02, 0.3, D - 2 * t + 0.02, M.roof, cx, H, cz);
    box(roof, 2.6, 1.1, 1.6, M.steel, cx + W * 0.2, H + 0.7, cz + D * 0.15);
    for (let k = 0; k < 3; k++) cyl(roof, 0.35, 0.12, M.black, cx + W * 0.2 - 0.8 + k * 0.8, H + 1.31, cz + D * 0.15, 'y', 14);
    box(roof, 1.4, 0.8, 1.0, M.steel, cx - W * 0.25, H + 0.55, cz - D * 0.1);
    for (const vx of [-0.3, 0.1, 0.35]) cyl(roof, 0.12, 0.6, M.steel, cx + W * vx, H + 0.45, cz - D * 0.3, 'y', 10);
    seg(roof, [cx + W * 0.2, H + 0.2, cz + D * 0.15 - 0.8], [cx + W * 0.2, H + 0.2, z1 - 0.4], 0.1, M.steel, 8);
    optimize(roof);
    roof.userData.dynamic = true;
    g.add(roof);
    // Ceiling light panels (visible when roof is cut away)
    const ceilMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', emissive: '#f1f5f9', emissiveIntensity: 0.8 });
    for (let lx = x0 + 2; lx < x1 - 1; lx += 3) {
      for (let lz = z0 + 2; lz < z1 - 1; lz += 3) {
        const panel = box(roof, 1.2, 0.04, 0.6, ceilMat, lx, H - 0.17, lz);
        panel.castShadow = false;
      }
    }
    return { group: g, roof, floor };
  }

  // ---- CR-101 Control Room ---------------------------------------------------
  const cr = buildBuilding({
    x0: 18, x1: 32, z0: 25, z1: 35, h: 4.4, doorX: 21.5,
    sign: ['CONTROL ROOM', 'CR-101 · CDU-101'], accent: '#1e3a5f', floorColor: '#8d99a6',
    windows: [{ side: 'n', from: 24.2, to: 31.0, sill: 1.1, top: 3.0 }, { side: 'e', from: 27, to: 33 }],
  });
  const crGroup = cr.group;
  // Keep the break and PPE stations against the wall, outside the door and desk aisles.
  box(crGroup, 1.55, 0.92, 0.63, M.frame, 19.0, 0.46, 31.7);
  box(crGroup, 0.46, 0.52, 0.42, M.black, 18.75, 1.19, 31.68);
  box(crGroup, 0.20, 0.20, 0.07, M.steel, 18.75, 1.14, 31.91);
  cyl(crGroup, 0.075, 0.12, M.white, 18.75, 1.01, 31.94, 'y', 12);
  box(crGroup, 0.82, 1.72, 0.52, M.struct, 19.0, 0.86, 33.7);
  tagPlate(crGroup, 'FALL PROTECTION', 19.0, 1.42, 33.97, 0, 0.74, 0.20);
  box(crGroup, 0.72, 0.48, 0.12, M.struct, 20.5, 1.46, 34.77);
  tagPlate(crGroup, 'HEARING PROTECTION', 20.5, 1.58, 34.70, Math.PI, 0.66, 0.14);
  for (const x of [20.35, 20.65]) {
    cyl(crGroup, 0.065, 0.055, M.guard, x, 1.41, 34.67, 'z', 12);
  }
  box(crGroup, 0.38, 0.34, 0.17, M.white, 18.15, 1.41, 29.6);
  tagPlate(crGroup, 'FIRST AID', 18.15, 1.43, 29.70, 0, 0.34, 0.12);
  addCollider(18.22, 19.78, 31.36, 32.04);
  addCollider(18.57, 19.43, 33.42, 33.98);
  fieldStations.push(
    { id: 'coffee', room: 'CR-101', x: 19, z: 31.7, y: 0, radius: 1.3 },
    { id: 'harness', room: 'CR-101', x: 19, z: 33.7, y: 0, radius: 1.35 },
    { id: 'earmuffs', room: 'CR-101', x: 20.5, z: 34.66, y: 0, radius: 1.22 },
    { id: 'first-aid', room: 'CR-101', x: 18.25, z: 29.6, y: 0, radius: 1.3 },
  );
  const dcsTex = canvasTex(dcsScreenCanvas());
  const dcsScreenMat = new THREE.MeshStandardMaterial({ map: dcsTex, emissive: '#ffffff', emissiveMap: dcsTex, emissiveIntensity: 0.9, roughness: 0.2 });
  // Video wall on the south wall
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
    plane(crGroup, 1.75, 0.95, dcsScreenMat, 22.1 + i * 1.85, 1.75 + j * 1.0, 34.66, Math.PI);
  }
  box(crGroup, 7.7, 2.2, 0.12, M.black, 24.88, 2.25, 34.78);
  // Cabinets & supervisor desk
  for (let i = 0; i < 4; i++) box(crGroup, 0.8, 2.1, 0.6, M.frame, 31.3, 1.05, 26.6 + i * 0.85);
  addCollider(30.9, 31.8, 26.2, 29.6);
  box(crGroup, 1.8, 0.75, 0.9, std('#cbd5e1', 0.2, 0.5), 29.2, 0.4, 27.4);
  box(crGroup, 0.5, 0.35, 0.05, M.black, 29.2, 1.0, 27.2);
  addCollider(28.2, 30.2, 26.9, 27.9);
  tagPlate(crGroup, 'HSE · PERMIT BOARD', 18.15, 1.76, 27.4, Math.PI / 2, 1.5, 0.34);
  fieldStations.push({ id: 'permit-board', room: 'CR-101', x: 18.25, z: 27.4, y: 0, radius: 1.5 });
  // Water cooler, plant, notice board
  cyl(crGroup, 0.18, 1.1, M.white, 18.8, 0.55, 34.2, 'y', 12);
  cyl(crGroup, 0.25, 0.5, std('#6b4c35'), 31.3, 0.25, 34.2, 'y', 10);
  sphere(crGroup, 0.45, std('#2f6b2f'), 31.3, 0.9, 34.2, 10);
  finishEquip(crGroup, 'CR-101', V(25, 6.2, 30));
  enterableRooms.push({
    id: 'CR-101', name: 'Control Room (CR-101)',
    bounds: { minX: 18, maxX: 32, minZ: 25, maxZ: 35 },
    approachPoint: V(21.5, 0, 23.2), entryTarget: V(22.5, 0, 28.8), roof: cr.roof,
  });

  const dcsGroup = new THREE.Group();
  box(dcsGroup, 7.0, 0.78, 1.1, std('#334155', 0.3, 0.5), 25, 0.4, 31.4);
  box(dcsGroup, 7.1, 0.05, 1.2, std('#cbd5e1', 0.2, 0.4), 25, 0.81, 31.4);
  for (let i = 0; i < 6; i++) {
    const mx = 22.4 + i * 1.04;
    box(dcsGroup, 0.98, 0.6, 0.06, M.black, mx, 1.22, 31.75);
    plane(dcsGroup, 0.9, 0.52, dcsScreenMat, mx, 1.22, 31.71, Math.PI);
    box(dcsGroup, 0.08, 0.32, 0.08, M.black, mx, 0.98, 31.8);
    box(dcsGroup, 0.5, 0.02, 0.18, M.black, mx, 0.84, 31.2);
  }
  for (const [index, chx] of [23.2, 25, 26.8].entries()) {
    fieldStations.push({ id: `chair-control-${index + 1}`, room: 'CR-101', x: chx, z: 30.3, y: 0, yaw: 0, radius: 0.82 });
    cyl(dcsGroup, 0.3, 0.1, M.black, chx, 0.5, 30.3, 'y', 14);
    box(dcsGroup, 0.5, 0.6, 0.08, M.black, chx, 0.9, 30.0);
    cyl(dcsGroup, 0.04, 0.45, M.steel, chx, 0.25, 30.3, 'y', 6);
  }
  finishEquip(dcsGroup, 'DCS-01', V(25, 2.3, 31.4));
  fieldStations.push({ id: 'computer', room: 'CR-101', x: 24.1, z: 30.35, y: 0, radius: 0.76 });
  addCollider(21.4, 28.6, 30.8, 32.0);

  // ---- MCC-101 Electrical Substation ------------------------------------------
  const mcc = buildBuilding({
    x0: -38, x1: -28, z0: 25, z1: 32, h: 4.2, doorX: -33,
    sign: ['SUBSTATION', 'MCC-101 · 6.6 kV / 415 V'], accent: '#7c2d12', wallColor: '#d6d0c4', floorColor: '#6b7280',
    windows: [{ side: 'w', from: 27, to: 30, sill: 2.0, top: 2.9 }],
  });
  const mccGroup = mcc.group;
  const mccBreakerLeds = {};
  const mccHandles = {};
  const breakerTags = [...FIELD_MOTORS, 'MAIN'];
  const panelMaterial = std('#9ca3af', 0.5, 0.45);
  for (const [i, tag] of breakerTags.entries()) {
    const bx = -37.15 + i * 1.02;
    box(mccGroup, 0.94, 2.3, 0.8, panelMaterial, bx, 1.15, 31.2);
    box(mccGroup, 0.90, 0.02, 0.02, M.frame, bx, 1.6, 30.79);
    box(mccGroup, 0.02, 2.1, 0.02, M.frame, bx + 0.47, 1.15, 30.79);
    const ledMat = new THREE.MeshBasicMaterial({ color: '#22c55e' });
    box(mccGroup, 0.2, 0.12, 0.04, ledMat, bx - 0.25, 2.0, 30.79);
    mccBreakerLeds[tag] = ledMat;
    const lever = new THREE.Group();
    lever.position.set(bx + 0.12, 1.36, 30.76);
    lever.userData.dynamic = true;
    box(lever, 0.12, 0.23, 0.09, M.black, 0, 0.08, -0.03);
    mccGroup.add(lever);
    mccHandles[tag] = { lever, pressedAt: -Infinity };
    tagPlate(mccGroup, tag, bx + 0.15, 2.0, 30.78, Math.PI, 0.45, 0.14);
  }
  addCollider(-37.66, -28.49, 30.7, 31.7);
  // Overhead cable tray
  box(mccGroup, 8.5, 0.1, 0.5, M.steel, -33, 3.6, 30.6);
  box(mccGroup, 0.35, 0.6, 0.2, M.redPaint, -37.5, 0.9, 25.6);
  finishEquip(mccGroup, 'MCC-101', V(-33, 6.0, 28.5));
  enterableRooms.push({
    id: 'MCC-101', name: 'Electrical Substation (MCC-101)',
    bounds: { minX: -38, maxX: -28, minZ: 25, maxZ: 32 },
    approachPoint: V(-33, 0, 23.2), entryTarget: V(-33, 0, 28.0), roof: mcc.roof,
  });
  // Outdoor transformer TR-101 with fence
  const trGroup = new THREE.Group();
  box(trGroup, 3.0, 0.2, 3.0, M.concrete, -24.5, 0.1, 28.5);
  box(trGroup, 1.8, 2.0, 1.4, std('#64748b', 0.4, 0.5), -24.5, 1.2, 28.5);
  for (let i = 0; i < 6; i++) box(trGroup, 0.04, 1.6, 0.5, std('#64748b', 0.4, 0.5), -25.3 + i * 0.32, 1.2, 27.55);
  for (let i = 0; i < 3; i++) cyl(trGroup, 0.07, 0.6, std('#a16207', 0.2, 0.4), -25 + i * 0.5, 2.5, 28.5, 'y', 8);
  handrailBox(trGroup, -26.3, -22.7, 26.7, 30.3, 0, []);
  tagPlate(trGroup, 'TR-101', -24.5, 1.2, 29.22, 0, 0.7, 0.22);
  optimize(trGroup);
  scene.add(trGroup);
  addCollider(-26.4, -22.6, 26.6, 30.4);

  // ---- LAB-101 QC Lab -----------------------------------------------------------
  const lab = buildBuilding({
    x0: 36, x1: 46, z0: 25, z1: 33, h: 4.0, doorX: 39,
    sign: ['QC LABORATORY', 'LAB-101 · HSE Office'], accent: '#14532d', wallColor: '#e2ded5', floorColor: '#cbd5e1',
    windows: [{ side: 'n', from: 41, to: 45, sill: 1.0, top: 2.6 }, { side: 'e', from: 26.5, to: 31.5 }],
  });
  const labGroup = lab.group;
  fieldStations.push({ id: 'sample-bench', room: 'LAB-101', x: 44.8, z: 29.8, y: 0, radius: 1.65 });
  box(labGroup, 1.0, 0.92, 6.0, std('#e5e7eb', 0.2, 0.5), 45.0, 0.46, 29);
  box(labGroup, 1.05, 0.05, 6.05, M.black, 45.0, 0.94, 29);
  for (const [fz, col] of [[26.8, '#fbbf24'], [27.2, '#f59e0b'], [27.6, '#38bdf8'], [28.0, '#a3e635']]) {
    cyl(labGroup, 0.09, 0.28, new THREE.MeshStandardMaterial({ color: col, roughness: 0.15, transparent: true, opacity: 0.85 }), 45.0, 1.1, fz, 'y', 10, 0.04);
  }
  box(labGroup, 0.6, 0.55, 0.5, M.white, 45.0, 1.24, 30.0);
  plane(labGroup, 0.35, 0.22, dcsScreenMat, 44.69, 1.3, 30.0, -Math.PI / 2);
  const sampleLight = std('#77b891', 0.1, 0.5, { emissive: '#7afeb7', emissiveIntensity: 0.2 });
  const indicator = sphere(labGroup, 0.035, sampleLight, 44.67, 1.40, 30.18, 8);
  indicator.userData.dynamic = true;
  let sampleFlashUntil = 0;
  // Fume hood on south wall
  box(labGroup, 2.0, 2.4, 0.8, std('#d1d5db', 0.3, 0.45), 40, 1.2, 32.2);
  plane(labGroup, 1.7, 0.9, M.glassIn, 40, 1.5, 31.79, Math.PI);
  // Centre island bench
  box(labGroup, 3.2, 0.92, 1.1, std('#e5e7eb', 0.2, 0.5), 41, 0.46, 29);
  box(labGroup, 3.25, 0.05, 1.15, M.black, 41, 0.94, 29);
  addCollider(44.4, 45.6, 25.9, 32.1);
  addCollider(39.3, 42.7, 28.4, 29.6);
  addCollider(38.9, 41.1, 31.7, 32.7);
  finishEquip(labGroup, 'LAB-101', V(41, 5.8, 29));
  enterableRooms.push({
    id: 'LAB-101', name: 'QC Lab & HSE Office (LAB-101)',
    bounds: { minX: 36, maxX: 46, minZ: 25, maxZ: 33 },
    approachPoint: V(39, 0, 23.2), entryTarget: V(38.6, 0, 27.6), roof: lab.roof,
  });
  // Administration clinic, on the clear side of the parking area.
  const clinic = buildBuilding({
    x0: -18, x1: -7, z0: 25, z1: 34, h: 3.9, doorX: -12.5,
    sign: ['ADMINISTRATION CLINIC', 'CL-101 · Treatment'], accent: '#9f2636', floorColor: '#b7c9c3',
    windows: [{ side: 'n', from: -10.6, to: -7.5, sill: 1.05, top: 2.65 }],
  });
  const clinicGroup = clinic.group;
  box(clinicGroup, 0.94, 0.58, 2.15, M.frame, -10.05, 0.31, 30.8);
  box(clinicGroup, 0.91, 0.15, 2.12, M.white, -10.05, 0.67, 30.8);
  box(clinicGroup, 0.73, 0.13, 0.44, M.white, -10.05, 0.8, 31.54);
  addCollider(-10.52, -9.58, 29.72, 31.88);
  box(clinicGroup, 0.94, 0.58, 2.15, M.frame, -15.15, 0.31, 31.75);
  box(clinicGroup, 0.91, 0.15, 2.12, M.white, -15.15, 0.67, 31.75);
  box(clinicGroup, 0.73, 0.13, 0.44, M.white, -15.15, 0.8, 32.49);
  addCollider(-15.62, -14.68, 30.67, 32.83);
  tagPlate(clinicGroup, 'REST', -15.15, 1.56, 33.68, Math.PI, 0.72, 0.2);
  box(clinicGroup, 1.55, 1.95, 0.46, M.frame, -8.1, 0.98, 33.55);
  addCollider(-8.89, -7.31, 33.31, 33.79);
  tagPlate(clinicGroup, 'TREATMENT', -10.1, 1.65, 33.68, Math.PI, 1.25, 0.23);
  for (const [index, z] of [27.8, 29.25].entries()) {
    const x = -17.2;
    box(clinicGroup, 0.58, 0.10, 0.6, M.frame, x, 0.49, z);
    box(clinicGroup, 0.09, 0.56, 0.6, M.frame, x - 0.25, 0.78, z);
    for (const offset of [-0.23, 0.23]) box(clinicGroup, 0.45, 0.43, 0.045, M.steel, x, 0.22, z + offset);
    fieldStations.push({ id: `chair-clinic-${index + 1}`, room: 'CL-101', x, z, y: 0, yaw: Math.PI / 2, radius: 0.9 });
  }
  fieldStations.push(
    { id: 'clinic-bed', room: 'CL-101', x: -11.5, z: 30.8, y: 0, radius: 1.5 },
    { id: 'clinic-rest', room: 'CL-101', x: -13.85, z: 31.75, y: 0, radius: 1.2,
      yaw: -Math.PI / 2, rest: { x: -15.15, y: 0.75, z: 30.85 } },
  );
  finishEquip(clinicGroup, 'CL-101', V(-12.5, 5.1, 29.5));
  enterableRooms.push({
    id: 'CL-101', name: 'Administration Clinic (CL-101)',
    bounds: { minX: -18, maxX: -7, minZ: 25, maxZ: 34 },
    approachPoint: V(-12.5, 0, 23.2), entryTarget: V(-12.5, 0, 27.6), roof: clinic.roof,
  });

  // Safety shower & eyewash outside the lab
  const shower = new THREE.Group();
  cyl(shower, 0.05, 2.6, M.green, 36.8, 1.3, 23.6, 'y', 8);
  addCircle(36.8, 23.6, 0.12);
  seg(shower, [36.8, 2.6, 23.6], [36.8, 2.6, 24.1], 0.04, M.green, 6);
  cyl(shower, 0.18, 0.1, M.green, 36.8, 2.5, 24.1, 'y', 12);
  cyl(shower, 0.12, 0.05, M.green, 36.8, 1.1, 23.9, 'y', 10);
  optimize(shower);
  scene.add(shower);

  // Parking with cars
  const cars = new THREE.Group();
  const carCols = ['#e11d48', '#f8fafc', '#1d4ed8', '#334155', '#a3a3a3'];
  for (let i = 0; i < 5; i++) {
    const px = 1 + i * 3.0;
    const pz = 28.5;
    const body = std(carCols[i], 0.6, 0.3);
    box(cars, 1.8, 0.7, 4.2, body, px, 0.65, pz);
    box(cars, 1.6, 0.55, 2.2, body, px, 1.25, pz + 0.2);
    plane(cars, 1.5, 0.45, M.glass, px, 1.27, pz - 0.92).rotation.x = 0.4;
    for (const wx of [-0.85, 0.85]) for (const wz of [-1.4, 1.4]) cyl(cars, 0.34, 0.25, M.rubber, px + wx, 0.34, pz + wz, 'x', 14);
    box(cars, 0.1, 0.01, 5.0, M.whiteLine, px - 1.5, 0.04, pz);
  }
  optimize(cars);
  scene.add(cars);
  addCollider(-0.2, 14.2, 26.3, 30.7);

  const hostelLot = new THREE.Mesh(new THREE.PlaneGeometry(45, 9.5), roadMat);
  hostelLot.rotation.x = -Math.PI / 2;
  hostelLot.position.set(27, 0.037, 47.5);
  hostelLot.receiveShadow = true;
  scene.add(hostelLot);
  walkway(9, 49.5, 51.9, 53.8);
  signBoard(10.9, 43.7, Math.PI, ['SECURITY GATE', 'SHOW STAFF ID'], { bg: '#334155' });
  signBoard(11.8, 54.2, Math.PI, ['STAFF HOSTEL', 'ROOMS HS-01 TO HS-07'], { bg: '#1e3a5f' });
  const booth = buildBuilding({
    x0: 10.8, x1: 14.3, z0: 38, z1: 41.5, doorX: 12.55, doorW: 1.2, h: 2.6,
    sign: ['SECURITY', 'Gate 01'], accent: '#334155',
    windows: [{ side: 'w', from: 38.5, to: 40.75, sill: 1.0, top: 2.1 }],
  });
  optimize(booth.group);
  scene.add(booth.group);

  const hostelRooms = [];
  const vehicles = [];
  for (let slot = 0; slot < HOSTEL_COUNT; slot++) {
    const x = roomX(slot);
    const z = HOSTEL_Z;
    const id = assignedRoom(slot);
    const room = buildBuilding({
      x0: x - 2.48, x1: x + 2.48, z0: z, z1: z + 6.5, h: 2.9, doorX: x,
      doorW: 1.55, sign: [id, 'STAFF RESIDENCE'], accent: '#304b57', floorColor: ROOM_FLOORS[0],
    });
    const paint = box(room.group, 4.32, 2.45, 0.04, std(ROOM_COLORS[0]), x, 1.43, z + 6.17);
    paint.userData.dynamic = true;
    box(room.group, 1.02, 0.47, 2.15, M.struct, x - 1.55, 0.26, z + 4.66);
    box(room.group, 0.99, 0.18, 2.13, M.white, x - 1.55, 0.55, z + 4.66);
    box(room.group, 0.84, 0.14, 0.47, M.white, x - 1.55, 0.68, z + 5.41);
    addCollider(x - 2.06, x - 1.04, z + 3.58, z + 5.75);
    box(room.group, 0.8, 0.82, 1.32, M.frame, x + 1.63, 0.42, z + 4.75);
    box(room.group, 0.83, 0.06, 1.34, M.steel, x + 1.63, 0.86, z + 4.75);
    addCollider(x + 1.2, x + 2.06, z + 4.07, z + 5.43);
    const lamp = new THREE.Group();
    lamp.userData.dynamic = true;
    cyl(lamp, 0.025, 0.33, M.struct, x + 1.6, 1.05, z + 5.05, 'y', 8);
    cyl(lamp, 0.15, 0.18, M.guard, x + 1.6, 1.28, z + 5.05, 'y', 10, 0.08);
    lamp.visible = false;
    room.group.add(lamp);
    fieldStations.push({ id: 'hostel-locker', room: id, x: x + 0.8, y: 0, z: z + 4.56, radius: 1.35 });
    enterableRooms.push({ id, roof: room.roof,
      bounds: { minX: x - 2.48, maxX: x + 2.48, minZ: z, maxZ: z + 6.5 },
      approachPoint: V(x, 0, z - 1.2), entryTarget: V(x, 0, z + 2.4) });
    hostelRooms.push({ paint, floor: room.floor, lamp });
    optimize(room.group);
    scene.add(room.group);
    const vehicle = new THREE.Group();
    const body = std(carCols[slot % carCols.length], 0.45, 0.34);
    box(vehicle, 1.75, 0.64, 4.1, body, 0, 0.66, 0);
    box(vehicle, 1.54, 0.56, 2.05, M.glass, 0, 1.25, 0.19);
    box(vehicle, 1.57, 0.075, 1.98, body, 0, 1.55, 0.19);
    for (const side of [-1, 1]) {
      for (const axle of [-1.36, 1.36]) cyl(vehicle, 0.34, 0.24, M.rubber, side * 0.8, 0.34, axle, 'x', 12);
      box(vehicle, 0.36, 0.14, 0.05, M.white, side * 0.56, 0.76, -2.06);
      box(vehicle, 0.3, 0.12, 0.05, M.redPaint, side * 0.57, 0.75, 2.06);
    }
    optimize(vehicle);
    const spawn = carSpawn(slot);
    vehicle.position.set(spawn.x, 0, spawn.z);
    vehicle.visible = slot === 0;
    vehicles.push(vehicle);
    scene.add(vehicle);
  }

  // =========================================================================
  // Per-frame animation driven by the simulation state
  // =========================================================================
  let lcdAccum = 0;
  // =========================================================================
  // FIRE / EXPLOSION / FLARE SMOKE effects (driven by S.incidents and the flare load)
  // =========================================================================
  const fxRoot = new THREE.Group();
  scene.add(fxRoot);
  const flameGeo = new THREE.ConeGeometry(0.55, 2.2, 8, 1, true);
  const puffGeo = new THREE.SphereGeometry(1, 10, 8);
  const flameMats = ['#c2410c', '#ea580c', '#b91c1c', '#f59e0b'].map((c, i) => new THREE.MeshBasicMaterial({
    color: c, transparent: true, opacity: i === 3 ? 0.35 : 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
  const fires = new Map();          // incident id -> fire fx
  const explosionEvents = [];       // consumed by the sound system
  function makeFire(inc) {
    const g = new THREE.Group();
    g.position.set(inc.x, inc.y, inc.z);
    const flames = [];
    for (let i = 0; i < 26; i++) {
      const m = new THREE.Mesh(flameGeo, flameMats[i % flameMats.length]);
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 3.2;
      flames.push({ m, ox: Math.cos(a) * r, oz: Math.sin(a) * r, ph: Math.random() * 10, s: 0.7 + Math.random() * 1.1 });
      g.add(m);
    }
    const smoke = [];
    for (let i = 0; i < 34; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: '#16130f', transparent: true, opacity: 0, roughness: 1, depthWrite: false });
      const m = new THREE.Mesh(puffGeo, mat);
      smoke.push({ m, t: i / 34, ox: (Math.random() - 0.5) * 3, oz: (Math.random() - 0.5) * 3 });
      g.add(m);
    }
    const light = new THREE.PointLight('#ff6a1a', 0, 45);
    light.position.y = 2;
    g.add(light);
    // explosion: fireball + shock ring + flash
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: '#ffcf6b', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.25, 8, 40), new THREE.MeshBasicMaterial({ color: '#fff1c4', transparent: true, opacity: 0, depthWrite: false }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -inc.y + 0.3;
    g.add(ball, ring);
    fxRoot.add(g);
    return { g, flames, smoke, light, ball, ring, boomAt: null, kind: inc.kind };
  }
  // Flare smoke (black when the load exceeds the smokeless-steam capacity)
  const flareSmoke = [];
  for (let i = 0; i < 22; i++) {
    const mat = new THREE.MeshStandardMaterial({ color: '#121212', transparent: true, opacity: 0, roughness: 1, depthWrite: false });
    const m = new THREE.Mesh(puffGeo, mat);
    flareSmoke.push({ m, t: i / 22 });
    fxRoot.add(m);
  }
  const FLARE_TIP = V(-48, 31.5, -38.5);

  function updateFx(v, dt, elapsed) {
    const live = new Set();
    for (const inc of v.incidents || []) {
      // keep smouldering for 90 s of simulation after the fire is out
      if (inc.age > (inc.until - inc.t) + 90) continue;
      live.add(inc.id);
      let f = fires.get(inc.id);
      if (!f) {
        f = makeFire(inc);
        fires.set(inc.id, f);
        if (inc.age < 25) { f.boomAt = elapsed; explosionEvents.push({ x: inc.x, y: inc.y, z: inc.z, kind: inc.kind, where: inc.where }); }
      }
      const burning = inc.active;
      const fade = burning ? Math.min(1, inc.age / 4 + 0.35) : Math.max(0, 1 - (inc.age - (inc.until - inc.t)) / 20);
      for (const fl of f.flames) {
        const k = 0.75 + 0.35 * Math.sin(elapsed * 9 + fl.ph) + 0.15 * Math.sin(elapsed * 23 + fl.ph * 3);
        const h = fl.s * k * fade * (f.kind === 'heater' ? 2.8 : 3.2) * (1.15 - Math.hypot(fl.ox, fl.oz) / 6);
        fl.m.visible = h > 0.05;
        fl.m.scale.set(fl.s * fade, Math.max(0.01, h), fl.s * fade);
        fl.m.position.set(fl.ox + Math.sin(elapsed * 3 + fl.ph) * 0.2, h * 1.1, fl.oz);
      }
      f.light.intensity = fade * (14 + 6 * Math.sin(elapsed * 17));
      const smokeAmt = burning ? 1 : Math.max(0.25, fade);
      for (const pf of f.smoke) {
        pf.t = (pf.t + dt * 0.055) % 1;
        const t = pf.t;
        pf.m.position.set(pf.ox + t * 7 + Math.sin(t * 5 + pf.ox) * 1.5, 3 + t * 26, pf.oz + t * 3);
        pf.m.scale.setScalar(1.2 + t * 5.5);
        pf.m.material.opacity = 0.62 * smokeAmt * Math.sin(Math.PI * Math.min(1, t * 1.15));
      }
      // explosion animation (real time, first 1.6 s after it was first seen)
      if (f.boomAt != null) {
        const a = elapsed - f.boomAt;
        if (a < 1.6) {
          const r = 1 + a * 14;
          f.ball.scale.setScalar(Math.min(r, 11));
          f.ball.material.opacity = Math.max(0, 0.95 - a * 0.9);
          f.ring.scale.setScalar(1 + a * 28);
          f.ring.material.opacity = Math.max(0, 0.7 - a * 0.6);
          f.light.intensity += Math.max(0, 60 * (1 - a / 0.8));
        } else {
          f.ball.material.opacity = 0;
          f.ring.material.opacity = 0;
          f.boomAt = null;
        }
      }
    }
    for (const [id, f] of fires) {
      if (!live.has(id)) { fxRoot.remove(f.g); fires.delete(id); }
    }
    // flare smoke
    const smoking = !!v.flareSmoking;
    const excess = smoking ? Math.min(1, ((v.flare || 0) - (v.flareSteamCap || 0)) / 40 + 0.35) : 0;
    for (const pf of flareSmoke) {
      pf.t = (pf.t + dt * 0.07) % 1;
      const t = pf.t;
      pf.m.position.set(FLARE_TIP.x + t * 10, FLARE_TIP.y + 2 + t * 18, FLARE_TIP.z + Math.sin(t * 4 + pf.t) * 1.2);
      pf.m.scale.setScalar(0.8 + t * 4.5);
      pf.m.material.opacity = 0.7 * excess * Math.sin(Math.PI * Math.min(1, t * 1.1));
    }
  }

  /**
   * @param {object} v view from cdubridge.view(): live CDU values mapped for the 3D plant
   */
  function update(v, dt, elapsed) {
    sampleLight.emissiveIntensity = elapsed < sampleFlashUntil ? 2.6 : 0.2;
    if (!v) return;
    // P-6001A/B: spin inertia, LCS lamps, gauges, button presses
    for (const pid of ['A', 'B']) {
      const p = dyn.pumps[pid];
      const running = !!v.pumps[pid];
      const target = running ? 1 : 0;
      const rate = running ? 0.9 : 0.45;
      p.spin += (target - p.spin) * Math.min(1, dt * rate * 2);
      if (Math.abs(target - p.spin) < 0.002) p.spin = target;
      p.fan.rotation.x += dt * p.spin * 45;
      const state = v.pumpReadings[pid].state;
      const lampCol = ({ Running: '#22c55e', Tripped: '#ef4444', Starting: '#f59e0b', Standby: '#60a5fa' })[state];
      p.lcs.lampMat.color.set(lampCol);
      p.lcs.lampMat.emissive.set(lampCol);
      for (const which of ['start', 'stop']) {
        const elapsedSincePress = elapsed - p.lcs.press[which];
        const pulse = elapsedSincePress >= 0 && elapsedSincePress < 0.28 ? Math.sin(Math.PI * elapsedSincePress / 0.28) : 0;
        const btn = which === 'start' ? p.lcs.startBtn : p.lcs.stopBtn;
        btn.position.z = p.lcs.baseZ[which] - 0.025 * pulse;
      }
      const { suction, discharge } = v.pumpReadings[pid];
      for (const [gauge, val] of [[p.gaugeS, suction], [p.gaugeD, discharge]]) {
        gauge.value += (val - gauge.value) * Math.min(1, dt * 3);
        gauge.pivot.rotation.z = THREE.MathUtils.degToRad(135 - (gauge.value / gauge.max) * 270);
      }
    }
    for (const [id, led] of Object.entries(mccBreakerLeds)) {
      led.color.set(v.breakers[id] ? '#22c55e' : id === 'P1110' ? '#f59e0b' : '#ef4444');
    }

    // Unit pumps from the CDU motor states
    for (const pp of dyn.procPumps) {
      const on = pp.eqKey && v.S.eq[pp.eqKey] ? 1 : 0;
      pp.spin += (on - pp.spin) * Math.min(1, dt * (on ? 1.8 : 0.9));
      if (pp.spin > 0.002) pp.fan.rotation.x += dt * pp.spin * 45;
    }
    if (dyn.xfmrGlow) dyn.xfmrGlow.emissiveIntensity = v.S.eq.XFMR ? 1.4 + 0.3 * Math.sin(elapsed * 30) : 0.1;

    // Other rotating equipment
    dyn.p102.spin += ((v.p1110 ? 1 : 0) - dyn.p102.spin) * Math.min(1, dt);
    dyn.p102.fan.rotation.x += dt * dyn.p102.spin * 45;
    const cw = v.cwRunning ? 1 : 0;
    for (const f of dyn.cwFans) f.rotation.x += dt * 45 * cw;
    for (const f of dyn.ctFans) f.rotation.y += dt * 4.2 * cw;
    const fanSpeed = (v.fanPct / 100) * 14.0;
    for (const r of dyn.fanRotors) r.rotation.y += dt * fanSpeed;
    if (dyn.tpaFans && v.S.eq.E1112) for (const r of dyn.tpaFans) r.rotation.y += dt * 13;
    for (const pl of dyn.plumes) {
      pl.t = (pl.t + dt * 0.08) % 1;
      pl.mesh.position.set(pl.base.x + pl.t * 3, pl.base.y + pl.t * 9, pl.base.z + Math.sin(pl.t * 6 + pl.base.x) * 0.6);
      pl.mesh.scale.setScalar(0.7 + pl.t * 1.6);
      pl.mesh.material.opacity = 0.22 * (1 - pl.t) * cw;
    }

    // Heater H-1101 glow: burners lit + coil outlet temperature
    const heatNorm = THREE.MathUtils.clamp((v.cot - 150) / 230, 0.05, 1.35);
    const overheat = v.cot >= 372 || v.skin >= 500;
    const firing = v.burning ? 1 : v.pilots ? 0.15 : 0;
    dyn.furnace.glowMat.emissive.set(overheat ? '#ff1e00' : '#ff6a14');
    dyn.furnace.glowMat.emissiveIntensity = firing > 0 ? 0.3 + firing * (0.5 + heatNorm * 2.1) : 0.02;
    dyn.furnace.light.intensity = firing * (2.5 + heatNorm * 5.0);
    dyn.furnace.light.color.set(overheat ? '#ff2a00' : '#ff7b24');
    dyn.burnerGlow.emissiveIntensity = (1.2 + 0.4 * Math.sin(elapsed * 9)) * (v.lpSteamBar > 2 ? 1 : 0.1);

    // Column alarm halo (any active fractionator alarm)
    if (v.colWarn) {
      dyn.colAlarmMat.color.set(v.colCrit ? '#ef4444' : '#f59e0b');
      dyn.colAlarmMat.opacity = 0.45 + 0.45 * Math.sin(elapsed * 7.5);
    } else {
      dyn.colAlarmMat.opacity = 0;
    }

    // D-1103 sight glass
    const drumFrac = THREE.MathUtils.clamp(v.drumLevel / 100, 0.03, 1.0);
    dyn.sgFill.scale.y = drumFrac;
    dyn.sgFill.position.y = 5.3 + 0.75 * drumFrac;
    dyn.sgFillMat.color.set(v.drumLevel > 80 || v.drumLevel < 15 ? '#f59e0b' : '#38bdf8');

    updateFx(v, dt, elapsed);
    // Flare FL-901 (pilot ~0.5 t/h): smoky flames are lazier and redder, steam-assisted ones brighter
    const flareScale = THREE.MathUtils.clamp(0.45 + Math.log1p(v.flare) * 0.85, 0.4, 4.6);
    dyn.flareTip.children[0].material.color.set(v.flareSmoking ? '#ff4a12' : '#ff7a1a');
    const flicker = 0.9 + 0.16 * Math.sin(elapsed * 23) + 0.1 * Math.cos(elapsed * 37);
    dyn.flareTip.scale.set(0.7 + flareScale * 0.35, flareScale * flicker, 0.7 + flareScale * 0.35);
    dyn.flareLight.intensity = 2.0 + flareScale * 4.5 * flicker;

    for (const [id, { lever, pressedAt }] of Object.entries(mccHandles)) {
      const active = v.breakers?.[id];
      const age = elapsed - pressedAt;
      const pull = age >= 0 && age < 0.8 ? Math.sin(Math.PI * age / 0.8) * 0.55 : 0;
      const target = (active ? -0.2 : 0.35) + pull;
      lever.rotation.x += (target - lever.rotation.x) * Math.min(1, dt * 14);
    }

    // Field block valves: lamp + handwheel turning towards the new position
    for (const [id, fv] of Object.entries(fieldValves)) {
      // actual position (0…100 %): lamp green = open, red = shut, amber = travelling / throttled
      const p = v.fv ? (v.fv.pct?.[id] ?? (v.fv[id] ? 100 : 0)) : 100;
      const state = p >= 95 ? 'open' : p <= 5 ? 'shut' : 'mid';
      if (state !== fv.state) {
        fv.state = state;
        const col = state === 'open' ? '#22c55e' : state === 'shut' ? '#ef4444' : '#f59e0b';
        fv.lampMat.color.set(col); fv.lampMat.emissive.set(col);
      }
      const target = (1 - p / 100) * Math.PI * 6;   // 3 turns from open to shut
      fv.spin += (target - fv.spin) * Math.min(1, dt * 6);
      fv.wheel.rotation.y = fv.spin;
    }

    // Field LCDs: FI-069 charge and FV-092 output
    lcdAccum += dt;
    if (lcdAccum >= 0.3) {
      lcdAccum = 0;
      dyn.ft101.set(v.charge.toFixed(0));
      dyn.fvLcd.set(String(Math.round(v.feedOP)));
    }
  }

  function pressPumpButton(pumpId, which) {
    const p = dyn.pumps[pumpId];
    if (p) p.lcs.press[which] = performance.now() / 1000 + 0.19;
  }

  function getPumpPositions() {
    return Object.entries(dyn.pumps).map(([id, p]) => ({ id, x: p.group.position.x, z: p.group.position.z, spin: p.spin }));
  }

  return {
    equipGroups,
    labelAnchors,
    enterableRooms,
    colliders,
    walk,
    proximity,
    fieldStations,
    hotSurfaces,
    pipeGroup,
    pipeAt,
    signalSample: () => { sampleFlashUntil = performance.now() / 1000 + 1.25; },
    roomFloors,
    lampMaterials,
    floodLights,
    darkMat: M.struct,
    update,
    pressPumpButton,
    pressBreaker: (id) => {
      const handle = mccHandles[id];
      if (!handle) return null;
      handle.pressedAt = performance.now() / 1000 + 0.24;
      return handle.lever.position;
    },
    getPumpPositions,
    consumeExplosions: () => explosionEvents.splice(0, explosionEvents.length),
    pipeRuns,
    equipGroups,
    getFireSources: () => [...fires.values()].map((f) => ({ x: f.g.position.x, y: f.g.position.y, z: f.g.position.z, level: f.light.intensity / 20 })),
    flareTip: FLARE_TIP,
    fieldValves: Object.fromEntries(Object.entries(fieldValves).map(([k, f]) => [k, { label: f.label, tag: f.tag }])),
    bounds: { minX: -61, maxX: 65, minZ: -45, maxZ: 64 },
    gate, hostelRooms, vehicles,
  };
}
