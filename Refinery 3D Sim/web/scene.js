import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildPlant } from './plant.js';
import { buildEngineerAvatar, animateAvatar, interactionDuration } from './avatar.js';
import { createFieldState, updateFieldState } from './fieldwork.js';
import { GATE, HOSTEL_COUNT, ROOM_COLORS, ROOM_FLOORS, assignedRoom, carSpawn, hostelSpawn, loadRoomStyle, saveRoomStyle, isInControlRoom } from './site.js';

export const CAMERA_PRESETS = Object.freeze({
  overview:    { pos: [62, 52, 74], target: [0, 4, -4], label: 'Overview' },
  preheat:     { pos: [0, 15, 17], target: [-15, 3.5, -1], label: 'Preheat & desalters' },
  pumps:       { pos: [-23, 6.5, 11], target: [-30, 1.5, 0.5], label: 'P-6001 charge pumps' },
  furnace:     { pos: [10, 9, 13], target: [3.5, 5, -3.2], label: 'Heater H-1101' },
  column:      { pos: [27, 19, 17], target: [12, 13, -2], label: 'Tower C-101' },
  condenser:   { pos: [34, 15, 11], target: [21.8, 7, -3.2], label: 'Condenser E-102' },
  flare:       { pos: [-22, 26, -8], target: [-48, 33, -38], label: 'Flare FL-901' },
  clinic: { pos: [-5.5, 8, 16.5], target: [-12.5, 2, 27.0], label: 'Administration Clinic' },
  controlroom: { pos: [15, 7, 15], target: [22, 2, 25], label: 'Control Room' },
  utility:     { pos: [34, 20, 10], target: [50, 4, -16], label: 'Utilities' },
});

const DAY_KEYFRAMES = [
  { h: 0.0,   skyTop: '#060c18', skyMid: '#0e1b30', skyHorizon: '#1b2e4b', fog: '#111e33', fogDens: 0.0046, hemiSky: '#5882b8', hemiGnd: '#171d26', hemiInt: 0.80, sunCol: '#9ec5ff', sunInt: 0.55, cloudCol: '#334155' },
  { h: 5.5,   skyTop: '#0d192e', skyMid: '#1f3254', skyHorizon: '#594a5e', fog: '#3a394c', fogDens: 0.0040, hemiSky: '#7d8ab5', hemiGnd: '#262b30', hemiInt: 0.90, sunCol: '#f59e6c', sunInt: 0.70, cloudCol: '#64748b' },
  { h: 6.75,  skyTop: '#244b86', skyMid: '#b56e6e', skyHorizon: '#f8b272', fog: '#dca17b', fogDens: 0.0034, hemiSky: '#ffc49b', hemiGnd: '#4f5542', hemiInt: 1.05, sunCol: '#ffad69', sunInt: 1.85, cloudCol: '#fed7aa' },
  { h: 9.0,   skyTop: '#2468b8', skyMid: '#7dc0f0', skyHorizon: '#d9ecf8', fog: '#cde3f2', fogDens: 0.0026, hemiSky: '#c7e8ff', hemiGnd: '#697852', hemiInt: 1.25, sunCol: '#fff8ea', sunInt: 2.40, cloudCol: '#f8fafc' },
  { h: 12.5,  skyTop: '#1d62b5', skyMid: '#76bcf0', skyHorizon: '#dff0fb', fog: '#d4e8f5', fogDens: 0.0024, hemiSky: '#d4eeff', hemiGnd: '#72825a', hemiInt: 1.32, sunCol: '#fffdf5', sunInt: 2.55, cloudCol: '#ffffff' },
  { h: 17.5,  skyTop: '#1f4277', skyMid: '#9a6874', skyHorizon: '#f3ad6d', fog: '#d3976c', fogDens: 0.0034, hemiSky: '#ffc08f', hemiGnd: '#4c463c', hemiInt: 1.05, sunCol: '#ffa35c', sunInt: 2.15, cloudCol: '#fde68a' },
  { h: 18.75, skyTop: '#132445', skyMid: '#4c3e5e', skyHorizon: '#b9695b', fog: '#6c4952', fogDens: 0.0040, hemiSky: '#9a84a6', hemiGnd: '#2b2a30', hemiInt: 0.90, sunCol: '#f9734b', sunInt: 1.05, cloudCol: '#94a3b8' },
  { h: 20.25, skyTop: '#070e1a', skyMid: '#0f1d33', skyHorizon: '#1c314f', fog: '#122036', fogDens: 0.0046, hemiSky: '#5882b8', hemiGnd: '#1a2029', hemiInt: 0.85, sunCol: '#9ec5ff', sunInt: 0.60, cloudCol: '#334155' },
  { h: 24.0,  skyTop: '#060c18', skyMid: '#0e1b30', skyHorizon: '#1b2e4b', fog: '#111e33', fogDens: 0.0046, hemiSky: '#5882b8', hemiGnd: '#171d26', hemiInt: 0.80, sunCol: '#9ec5ff', sunInt: 0.55, cloudCol: '#334155' },
];

const _colA = new THREE.Color();
const _colB = new THREE.Color();
function lerpHex(hexA, hexB, t) {
  _colA.set(hexA);
  _colB.set(hexB);
  return `#${_colA.lerp(_colB, t).getHexString()}`;
}

function sampleDayCycle(rawHours) {
  const h = ((Number(rawHours) || 0) % 24 + 24) % 24;
  let k0 = DAY_KEYFRAMES[0];
  let k1 = DAY_KEYFRAMES[DAY_KEYFRAMES.length - 1];
  for (let i = 0; i < DAY_KEYFRAMES.length - 1; i++) {
    if (h >= DAY_KEYFRAMES[i].h && h <= DAY_KEYFRAMES[i + 1].h) {
      k0 = DAY_KEYFRAMES[i];
      k1 = DAY_KEYFRAMES[i + 1];
      break;
    }
  }
  const span = Math.max(0.001, k1.h - k0.h);
  const t = (h - k0.h) / span;
  return {
    h,
    skyTop: lerpHex(k0.skyTop, k1.skyTop, t),
    skyMid: lerpHex(k0.skyMid, k1.skyMid, t),
    skyHorizon: lerpHex(k0.skyHorizon, k1.skyHorizon, t),
    fog: lerpHex(k0.fog, k1.fog, t),
    fogDens: k0.fogDens + (k1.fogDens - k0.fogDens) * t,
    hemiSky: lerpHex(k0.hemiSky, k1.hemiSky, t),
    hemiGnd: lerpHex(k0.hemiGnd, k1.hemiGnd, t),
    hemiInt: k0.hemiInt + (k1.hemiInt - k0.hemiInt) * t,
    sunCol: lerpHex(k0.sunCol, k1.sunCol, t),
    sunInt: k0.sunInt + (k1.sunInt - k0.sunInt) * t,
    cloudCol: lerpHex(k0.cloudCol, k1.cloudCol, t),
  };
}

function paintSkyCanvas(ctx, cfg) {
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, cfg.skyTop);
  grad.addColorStop(0.36, cfg.skyMid);
  grad.addColorStop(0.54, cfg.skyHorizon);
  grad.addColorStop(1.0, cfg.skyHorizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 256);
}

function tagEquipment(group, equipId) {
  group.userData.equipId = equipId;
  group.traverse((obj) => {
    obj.userData.equipId = equipId;
  });
  return group;
}

export function createRefineryScene(
  container,
  { onSelectEquipment, onOpenComputer, onOpenTablet, onEngineerModeChange, onMouseLookChange, onBurn, onSelectPipe,
    isWorkStopped = () => false, isHeaterPermitted = () => true, reducedMotion = () => false, mobile = false } = {}
) {
  const renderer = new THREE.WebGLRenderer({ antialias: !mobile, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.0 : 1.25));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.shadowMap.enabled = !mobile;   // shadows are the most expensive pass on phones
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#cde3f2', 0.0026);
  // Soft reflection environment so stainless/silver pipework reads as metal
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(
    50,
    (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
    0.2,
    360
  );

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minDistance = 4;
  controls.maxDistance = 170;

  // Persistent Sky Dome Canvas, Sun, Moon & Clouds
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 32;
  skyCanvas.height = 256;
  const skyCtx = skyCanvas.getContext('2d');
  paintSkyCanvas(skyCtx, DAY_KEYFRAMES[3]);
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;

  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(230, 32, 20), skyMat);
  scene.add(skyDome);

  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(6.5, 16, 16),
    new THREE.MeshBasicMaterial({ color: '#fff4d2', fog: false })
  );
  scene.add(sunDisc);

  const moonDisc = new THREE.Mesh(
    new THREE.SphereGeometry(4.2, 14, 14),
    new THREE.MeshBasicMaterial({ color: '#dbeafe', fog: false })
  );
  scene.add(moonDisc);

  const cloudMat = new THREE.MeshBasicMaterial({
    color: '#f8fafc',
    transparent: true,
    opacity: 0.85,
    fog: false,
  });
  const clouds = [];
  for (let i = 0; i < 11; i++) {
    const cGrp = new THREE.Group();
    const ang = (i / 11) * Math.PI * 2;
    const rad = 55 + (i % 3) * 28;
    cGrp.position.set(Math.cos(ang) * rad, 44 + (i % 4) * 6, Math.sin(ang) * rad);
    for (let p = 0; p < 4; p++) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(3.5 + (p % 2) * 1.6, 1), cloudMat);
      puff.position.set((p - 1.5) * 3.1, (p % 2) * 0.9, ((p + 1) % 2) * 1.4);
      puff.scale.set(1.4, 0.72, 1.1);
      cGrp.add(puff);
    }
    scene.add(cGrp);
    clouds.push({ group: cGrp, speed: 0.8 + (i % 3) * 0.45 });
  }

  // Lighting
  const hemi = new THREE.HemisphereLight('#c7e8ff', '#697852', 1.25);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#fff8ea', 2.45);
  sun.position.set(48, 68, 36);
  sun.castShadow = !mobile;
  sun.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
  sun.shadow.camera.near = 5;
  sun.shadow.camera.far = 240;
  const d = 42;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);
  const sunOffset = new THREE.Vector3(48, 68, 36);
  let shadowSpan = d;

  const fillLight = new THREE.DirectionalLight('#bdccda', 0.28);
  fillLight.position.set(-28, 22, -22);
  scene.add(fillLight);

  // Detailed plant model: equipment, silver labelled pipes, buildings & site layout
  const plant = buildPlant(scene);
  const { equipGroups, labelAnchors, enterableRooms, lampMaterials, floodLights } = plant;
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: '#374151', metalness: 0.52, roughness: 0.5 });

  // Local Field Engineer (OP-01)
  let localAvatar = buildEngineerAvatar({ role: 'field' });
  const engineerGroup = localAvatar.group;
  function setLocalLook(role, look) {
    const next = buildEngineerAvatar({ role, look });
    if (next.lookKey === localAvatar.lookKey) return;
    for (const ch of [...engineerGroup.children]) engineerGroup.remove(ch);
    for (const ch of [...next.group.children]) engineerGroup.add(ch);
    localAvatar = { ...next, group: engineerGroup };
    tagEquipment(engineerGroup, 'OP-01');
  }
  let localTalking = false;
  void darkSteelMat;
  const initialSpawn = hostelSpawn(0);
  engineerGroup.position.set(initialSpawn.x, 0, initialSpawn.z);
  engineerGroup.rotation.y = Math.PI;

  tagEquipment(engineerGroup, 'OP-01');
  scene.add(engineerGroup);
  equipGroups['OP-01'] = engineerGroup;
  labelAnchors['OP-01'] = new THREE.Vector3(4, 2.35, 12);

  // Co-op Remote Engineers registry
  const remoteAvatars = new Map();
  function syncRemotePlayers(playersList, selfId) {
    const occupiedSlots = new Set((playersList || []).map((person) => person.siteSlot));
    plant.vehicles.forEach((car, slot) => {
      car.visible = slot === roomSlot || occupiedSlots.has(slot);
    });
    const activeIds = new Set();
    for (const p of playersList || []) {
      if (!p || p.playerId === selfId) continue;
      activeIds.add(p.playerId);
      let entry = remoteAvatars.get(p.playerId);
      const wantKey = `${p.roleKey || 'field'}|${JSON.stringify(p.look || null)}`;
      if (entry && entry.wantKey !== wantKey) {
        // teammate changed role / look: rebuild their character
        scene.remove(entry.group);
        remoteAvatars.delete(p.playerId);
        entry = null;
      }
      if (!entry) {
        const av = buildEngineerAvatar({ role: p.roleKey || 'field', look: p.look });
        const pose = p.pose || { x: 7.5, z: 10.5, rotY: 3.14, moving: false };
        av.group.position.set(pose.x, 0, pose.z);
        av.group.rotation.y = pose.rotY || 0;
        scene.add(av.group);
        entry = {
          ...av,
          wantKey,
          playerId: p.playerId,
          callsign: p.callsign || 'OP-02',
          name: p.name || 'Teammate',
          color: p.color || '#fb923c',
          targetPos: new THREE.Vector3(pose.x, 0, pose.z),
          targetYaw: pose.rotY || 0,
          moving: Boolean(pose.moving),
          walkCycle: 0,
        };
        remoteAvatars.set(p.playerId, entry);
      }
      if (p.pose) {
        const nx = Number(p.pose.x ?? 4);
        const nz = Number(p.pose.z ?? 12);
        const nowT = performance.now() / 1000;
        if (entry.lastRx != null && (nx !== entry.targetPos.x || nz !== entry.targetPos.z)) {
          const dtRx = Math.max(0.05, nowT - entry.lastRx);
          entry.vel = entry.vel || new THREE.Vector3();
          entry.vel.set((nx - entry.targetPos.x) / dtRx, 0, (nz - entry.targetPos.z) / dtRx);
          if (entry.vel.length() > 10) entry.vel.setLength(10);
        } else if (!p.pose.moving && entry.vel) {
          entry.vel.set(0, 0, 0);
        }
        if (nx !== entry.targetPos.x || nz !== entry.targetPos.z || entry.lastRx == null) entry.lastRx = nowT;
        entry.targetPos.set(nx, Number(p.pose.y || 0), nz);
        entry.climbing = Boolean(p.pose.climbing);
        entry.hasHarness = p.pose.harness;
        entry.hasEarmuffs = p.pose.earmuffs === true;
        entry.downed = Boolean(p.downed);
        entry.carried = Boolean(p.carrier);
        entry.carrying = Boolean(p.carry);
        entry.crouched = p.pose.crouched === true;
        entry.tabletStowed = p.pose.tabletStowed === true;
        entry.seat = p.pose.seat ?? null;
        entry.driving = p.pose.vehicle?.driving === true;
        entry.gatePermit = p.pose.gatePermit === true;
        const car = plant.vehicles[p.siteSlot];
        if (car && p.pose.vehicle) {
          car.position.set(p.pose.vehicle.x, 0, p.pose.vehicle.z);
          car.rotation.y = p.pose.vehicle.yaw;
        }
        if (plant.hostelRooms[p.siteSlot] && p.pose.decor) paintRoom(p.siteSlot, p.pose.decor);
        entry.room = p.pose.activeRoom ?? null;
        const action = p.pose.interaction;
        const duration = interactionDuration(action?.name);
        entry.interaction = duration && Number.isFinite(action.progress) && action.progress >= 0 && action.progress < 1
          ? { name: action.name, start: nowT - action.progress * duration, duration } : null;
        entry.targetYaw = Number(p.pose.rotY || 0);
        entry.moving = Boolean(p.pose.moving);
        entry.talking = Boolean(p.pose.talking);
      }
      entry.callsign = p.callsign || entry.callsign;
      entry.name = p.name || entry.name;
    }
    for (const [pid, entry] of remoteAvatars.entries()) {
      if (!activeIds.has(pid)) {
        scene.remove(entry.group);
        remoteAvatars.delete(pid);
      }
    }
  }

  const waypointRing = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.48, 24),
    new THREE.MeshBasicMaterial({ color: '#0284c7', transparent: true, opacity: 0.85, side: THREE.DoubleSide })
  );
  waypointRing.rotation.x = -Math.PI / 2;
  waypointRing.position.y = 0.05;
  waypointRing.visible = false;
  scene.add(waypointRing);

  const colliders = plant.colliders;

  // ---- Navigation grid + A* path finding (routes around equipment & walls) ----
  const NAV_CELL = 0.7;
  const NB = plant.bounds;
  const navW = Math.ceil((NB.maxX - NB.minX) / NAV_CELL);
  const navH = Math.ceil((NB.maxZ - NB.minZ) / NAV_CELL);
  const navBlocked = new Uint8Array(navW * navH);
  for (const b of colliders) {
    if ((b.minY ?? 0) > 1.6) continue;   // overhead pipes / platforms do not block walking on the ground
    const inf = 0.38;
    const i0 = Math.max(0, Math.floor((b.minX - inf - NB.minX) / NAV_CELL));
    const i1 = Math.min(navW - 1, Math.floor((b.maxX + inf - NB.minX) / NAV_CELL));
    const j0 = Math.max(0, Math.floor((b.minZ - inf - NB.minZ) / NAV_CELL));
    const j1 = Math.min(navH - 1, Math.floor((b.maxZ + inf - NB.minZ) / NAV_CELL));
    for (let j = j0; j <= j1; j++) {
      const cz = NB.minZ + (j + 0.5) * NAV_CELL;
      if (cz < b.minZ - inf || cz > b.maxZ + inf) continue;
      for (let i = i0; i <= i1; i++) {
        const cx = NB.minX + (i + 0.5) * NAV_CELL;
        if (b.r != null ? Math.hypot(cx - b.cx, cz - b.cz) <= b.r + inf : cx >= b.minX - inf && cx <= b.maxX + inf) navBlocked[j * navW + i] = 1;
      }
    }
  }
  // Low stairs / pipe crossovers are walkable even where a pipe or wall blocks the ground
  for (const sf of plant.walk.surfaces) {
    if ((sf.type !== 'ramp' && sf.type !== 'box') || Math.max(sf.y ?? 0, sf.y0 ?? 0, sf.y1 ?? 0) > 2) continue;
    // only cells whose centre lies on the stair (so neighbouring pipes stay blocked)
    const i0 = Math.max(0, Math.ceil((sf.minX - NB.minX) / NAV_CELL - 0.5));
    const i1 = Math.min(navW - 1, Math.floor((sf.maxX - NB.minX) / NAV_CELL - 0.5));
    const j0 = Math.max(0, Math.ceil((sf.minZ - NB.minZ) / NAV_CELL - 0.5));
    const j1 = Math.min(navH - 1, Math.floor((sf.maxZ - NB.minZ) / NAV_CELL - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) navBlocked[j * navW + i] = 0;
  }
  const navCell = (x, z) => [
    THREE.MathUtils.clamp(Math.floor((x - NB.minX) / NAV_CELL), 0, navW - 1),
    THREE.MathUtils.clamp(Math.floor((z - NB.minZ) / NAV_CELL), 0, navH - 1),
  ];
  function navFree(i, j) {
    if (i < 0 || j < 0 || i >= navW || j >= navH || navBlocked[j * navW + i]) return false;
    const point = { x: NB.minX + (i + 0.5) * NAV_CELL, z: NB.minZ + (j + 0.5) * NAV_CELL };
    return !plant.vehicles.some((car) => car.visible && carContains(car, point, 0.5));
  }
  const navCenter = (i, j) => new THREE.Vector3(NB.minX + (i + 0.5) * NAV_CELL, 0, NB.minZ + (j + 0.5) * NAV_CELL);
  function navNearestFree(i, j) {
    if (navFree(i, j)) return [i, j];
    for (let r = 1; r < 12; r++) {
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) === r && navFree(i + di, j + dj)) return [i + di, j + dj];
      }
    }
    return null;
  }
  function navLineClear(a, b) {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.ceil(d / (NAV_CELL * 0.4));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const [i, j] = navCell(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
      if (!navFree(i, j)) return false;
    }
    return true;
  }
  function findPath(from, to) {
    const s = navNearestFree(...navCell(from.x, from.z));
    const gl = navNearestFree(...navCell(to.x, to.z));
    if (!s || !gl) return null;
    const N = navW * navH;
    const gScore = new Float32Array(N).fill(Infinity);
    const came = new Int32Array(N).fill(-1);
    const closed = new Uint8Array(N);
    const heap = [];
    const push = (node, f) => {
      heap.push([f, node]);
      let k = heap.length - 1;
      while (k > 0) {
        const pk = (k - 1) >> 1;
        if (heap[pk][0] <= heap[k][0]) break;
        [heap[pk], heap[k]] = [heap[k], heap[pk]];
        k = pk;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length > 0) {
        heap[0] = last;
        let k = 0;
        for (;;) {
          const l = 2 * k + 1;
          const r = l + 1;
          let m = k;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === k) break;
          [heap[m], heap[k]] = [heap[k], heap[m]];
          k = m;
        }
      }
      return top[1];
    };
    const hOf = (i, j) => {
      const dx = Math.abs(i - gl[0]);
      const dz = Math.abs(j - gl[1]);
      return Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
    };
    const start = s[1] * navW + s[0];
    const goal = gl[1] * navW + gl[0];
    gScore[start] = 0;
    push(start, hOf(s[0], s[1]));
    let found = false;
    let iter = 0;
    while (heap.length && iter++ < N) {
      const cur = pop();
      if (cur === goal) { found = true; break; }
      if (closed[cur]) continue;
      closed[cur] = 1;
      const ci = cur % navW;
      const cj = (cur / navW) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ci + di;
        const nj = cj + dj;
        if (!navFree(ni, nj)) continue;
        if (di && dj && (!navFree(ci + di, cj) || !navFree(ci, cj + dj))) continue;
        const nIdx = nj * navW + ni;
        if (closed[nIdx]) continue;
        const ng = gScore[cur] + (di && dj ? 1.414 : 1);
        if (ng < gScore[nIdx]) {
          gScore[nIdx] = ng;
          came[nIdx] = cur;
          push(nIdx, ng + hOf(ni, nj));
        }
      }
    }
    if (!found) return null;
    const cells = [];
    for (let c = goal; c !== -1 && c !== start; c = came[c]) cells.push(navCenter(c % navW, (c / navW) | 0));
    cells.reverse();
    const goalPt = new THREE.Vector3(to.x, 0, to.z);
    if (cells.length === 0 || navLineClear(cells[cells.length - 1], goalPt)) cells.push(goalPt);
    // String-pull to remove zig-zags
    const out = [];
    let anchor = new THREE.Vector3(from.x, 0, from.z);
    let k = 0;
    while (k < cells.length) {
      let far = k;
      for (let m = cells.length - 1; m > k; m--) {
        if (navLineClear(anchor, cells[m])) { far = m; break; }
      }
      out.push(cells[far]);
      anchor = cells[far];
      k = far + 1;
    }
    return out;
  }


  const BODY_H = 1.75;
  const CROUCH_H = 1.4;
  const STEP = 0.55;
  const CAR_REACH = 2.85;
  /** Push `pos` out of every solid that overlaps the player's current height. */
  function resolveCollisions(pos, y = 0, bodyHeight = BODY_H, r = 0.35) {
    pos.x = THREE.MathUtils.clamp(pos.x, NB.minX + 0.5, NB.maxX - 0.5);
    pos.z = THREE.MathUtils.clamp(pos.z, NB.minZ + 0.5, NB.maxZ - 0.5);
    const feet = y + 0.2;   // small objects under the feet can be stepped over
    for (const box of colliders) {
      if ((box.maxY ?? Infinity) <= feet || (box.minY ?? 0) >= y + bodyHeight) continue;
      if (pos.x < box.minX - r || pos.x > box.maxX + r || pos.z < box.minZ - r || pos.z > box.maxZ + r) continue;
      if (box.r != null) {
        const dx = pos.x - box.cx;
        const dz = pos.z - box.cz;
        const d = Math.hypot(dx, dz);
        const min = box.r + r;
        if (d < min) {
          if (d > 1e-6) { pos.x = box.cx + (dx / d) * min; pos.z = box.cz + (dz / d) * min; }
          else pos.x = box.cx + min;
        }
        continue;
      }
      const cx = THREE.MathUtils.clamp(pos.x, box.minX, box.maxX);
      const cz = THREE.MathUtils.clamp(pos.z, box.minZ, box.maxZ);
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const distSq = dx * dx + dz * dz;
      if (distSq < r * r) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          pos.x = cx + (dx / dist) * r;
          pos.z = cz + (dz / dist) * r;
        } else {
          pos.z = box.maxZ + r;
        }
      }
    }
  }

  // ---- Walkable surfaces: stairs, platforms, roofs ----
  const surfaces = plant.walk.surfaces;
  const ladders = plant.walk.ladders;
  const TAU = Math.PI * 2;
  function surfaceHeight(sf, x, z) {
    switch (sf.type) {
      case 'box':
        return x >= sf.minX && x <= sf.maxX && z >= sf.minZ && z <= sf.maxZ ? sf.y : null;
      case 'ramp': {
        if (x < sf.minX || x > sf.maxX || z < sf.minZ || z > sf.maxZ) return null;
        const a = sf.axis === 'x' ? x : z;
        const t = THREE.MathUtils.clamp((a - sf.a0) / (sf.a1 - sf.a0), 0, 1);
        return sf.y0 + (sf.y1 - sf.y0) * t;
      }
      case 'ring': {
        const dx = x - sf.cx;
        const dz = z - sf.cz;
        const d = Math.hypot(dx, dz);
        if (d < sf.rIn || d > sf.rOut) return null;
        if (sf.len >= TAU - 1e-3) return sf.y;
        let th = Math.atan2(-dz, dx) - sf.a0;
        th = ((th % TAU) + TAU) % TAU;
        return th <= sf.len ? sf.y : null;
      }
      case 'spiral': {
        const dx = x - sf.cx;
        const dz = z - sf.cz;
        const d = Math.hypot(dx, dz);
        if (d < sf.rIn || d > sf.rOut) return null;
        const lo = Math.min(sf.a0, sf.a1);
        const hi = Math.max(sf.a0, sf.a1);
        let th = Math.atan2(dz, dx);
        while (th < lo - 0.05) th += TAU;
        while (th > hi + 0.05) th -= TAU;
        if (th < lo - 0.05 || th > hi + 0.05) return null;
        const t = THREE.MathUtils.clamp((th - sf.a0) / (sf.a1 - sf.a0), 0, 1);
        return sf.y0 + (sf.y1 - sf.y0) * t;
      }
      case 'cone': {
        const d = Math.hypot(x - sf.cx, z - sf.cz);
        if (d > sf.r) return null;
        return sf.yEdge + (sf.yTop - sf.yEdge) * (1 - d / sf.r);
      }
      default:
        return null;
    }
  }
  /**
   * Height you can stand at (x, z) starting from height y: the highest surface within a step,
   * or null if there is nothing to stand on (edge of a platform → blocked by its handrail).
   */
  function standHeight(x, z, y) {
    let best = y <= STEP ? 0 : null;
    for (const sf of surfaces) {
      const h = surfaceHeight(sf, x, z);
      if (h == null || Math.abs(h - y) > STEP) continue;
      if (best == null || h > best) best = h;
    }
    return best;
  }
  /** Move horizontally with collisions and stairs; returns false if the move was blocked. */
  function stepMove(obj, dx, dz) {
    const p = obj.position;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.16));
    const next = new THREE.Vector3();
    for (let i = 0; i < steps; i++) {
      next.set(p.x + dx / steps, p.y, p.z + dz / steps);
      resolveCollisions(next, p.y, crouched ? CROUCH_H : BODY_H);
      if (gateBlocks(p, next)) {
        stopWalking();
        return i > 0;
      }
      if (p.y < 1.45 && plant.vehicles.some((car) =>
        car.visible && carContains(car, next, 0.35) && !carContains(car, p, 0.35))) return i > 0;
      const height = standHeight(next.x, next.z, p.y);
      if (height == null) return i > 0;
      p.set(next.x, height, next.z);
    }
    return true;
  }

  // Ladders use movement after the player explicitly clips in.
  let climb = null;
  let field = createFieldState();
  let previousClimb = null;
  let interaction = null;
  let ladderIntent = 0;
  let seat = null;
  let tabletStowed = false;
  let crouched = false;
  let localCrewId = null;
  let rescue = { carry: null, carrier: null, recovery: 0 };
  let roomSlot = 0;
  let roomStyle = loadRoomStyle(roomSlot);
  let gatePass = false;
  let gateHint = '';
  let driving = false;

  function canHoldTablet() {
    return field.health > 0 && !driving && !climb && !seat?.sleeping && !rescue.carry;
  }
  let carSpeed = 0;
  let inventory = { id: false, water: false };

  function paintRoom(slot, style) {
    const room = plant.hostelRooms[slot];
    room.paint.material.color.set(ROOM_COLORS[style.wall] ?? ROOM_COLORS[0]);
    room.floor.material.color.set(ROOM_FLOORS[style.floor] ?? ROOM_FLOORS[0]);
    room.lamp.visible = style.desk === true;
  }
  paintRoom(roomSlot, roomStyle);

  function gateBlocks(from, to, radius = 0.35) {
    if (Math.min(from.z, to.z) > GATE.z + radius || Math.max(from.z, to.z) < GATE.z - radius) return false;
    if (to.x < GATE.minX + radius || to.x > GATE.maxX - radius) return true;
    // Always let a player already in the threshold step back away from it.
    if (Math.abs(to.z - GATE.z) > Math.abs(from.z - GATE.z) && (from.z - GATE.z) * (to.z - GATE.z) >= 0) return false;
    if (from.z >= GATE.z && to.z < GATE.z && !inventory.id) return true;
    return !gatePass;
  }

  function showId() {
    const pos = engineerGroup.position;
    if (Math.abs(pos.z - GATE.z) > 3.4 || Math.abs(pos.x - GATE.x) > 3.8 || field.health <= 0) return false;
    if (pos.z >= GATE.z && !inventory.id) {
      gateHint = 'Entry denied · Pack your staff ID at your hostel locker';
      return false;
    }
    gatePass = true;
    gateHint = '';
    return true;
  }

  function carContains(car, point, padding) {
    const dx = point.x - car.position.x;
    const dz = point.z - car.position.z;
    const c = Math.cos(car.rotation.y);
    const s = Math.sin(car.rotation.y);
    return Math.abs(c * dx - s * dz) < 0.92 + padding && Math.abs(s * dx + c * dz) < 2.12 + padding;
  }

  function enterCar() {
    if (driving || climb || seat || rescue.carry || field.health <= 0 || !engineerMode) return false;
    const car = plant.vehicles[roomSlot];
    if (Math.abs(engineerGroup.position.y) > 0.25 || engineerGroup.position.distanceTo(car.position) > CAR_REACH) return false;
    if (crouched && !toggleCrouch()) return false;
    stopWalking();
    interaction = null;
    driving = true;
    carSpeed = 0;
    engineerGroup.position.copy(car.position);
    return true;
  }

  function exitCar() {
    if (!driving || Math.abs(carSpeed) > 0.8) return false;
    const car = plant.vehicles[roomSlot];
    const yaw = car.rotation.y;
    for (const side of [-1, 1]) {
      const exit = car.position.clone().add(new THREE.Vector3(Math.cos(yaw) * side * 1.45, 0, -Math.sin(yaw) * side * 1.45));
      const clear = exit.clone();
      resolveCollisions(clear);
      if (clear.distanceToSquared(exit) > 0.01 || gateBlocks(car.position, exit)) continue;
      if (plant.vehicles.some((other) => other !== car && other.visible && carContains(other, exit, 0.35))) continue;
      engineerGroup.position.copy(exit);
      driving = false;
      carSpeed = 0;
      return true;
    }
    return false;
  }

  function updateCar(dt) {
    const car = plant.vehicles[roomSlot];
    const pressed = (...codes) => codes.some((code) => keysDown.has(code));
    const controlsActive = movementEnabled && engineerMode;
    const throttle = controlsActive ? Number(pressed('KeyW', 'ArrowUp')) - Number(pressed('KeyS', 'ArrowDown')) - stick.y : 0;
    const steer = controlsActive ? Number(pressed('KeyA', 'ArrowLeft')) - Number(pressed('KeyD', 'ArrowRight')) - stick.x : 0;
    const requested = THREE.MathUtils.clamp(throttle, -1, 1) * (throttle < 0 ? 3 : 8);
    const speedChange = THREE.MathUtils.clamp(requested - carSpeed, -dt * 10, dt * 6);
    carSpeed += speedChange;
    const yaw = car.rotation.y + steer * dt * 1.55 * THREE.MathUtils.clamp(carSpeed / 2, -1, 1);
    const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const next = car.position.clone().addScaledVector(forward, carSpeed * dt);
    const otherCars = plant.vehicles.filter((other) => other !== car && other.visible);
    const blocked = gateBlocks(car.position, next, 1.04) || [-1.15, 0, 1.15].some((offset) => {
      const end = next.clone().addScaledVector(forward, offset);
      const cleared = end.clone();
      resolveCollisions(cleared, 0, 1.55, 1.04);
      const pedestrian = [...remoteAvatars.values()].some((person) =>
        !person.driving && !person.carried && person.targetPos.y < 1.55 &&
        Math.hypot(person.targetPos.x - end.x, person.targetPos.z - end.z) < 1.4);
      return cleared.distanceToSquared(end) > 0.0025 || pedestrian || otherCars.some((other) =>
        [-1.15, 0, 1.15].some((otherOffset) => Math.hypot(
          other.position.x - Math.sin(other.rotation.y) * otherOffset - end.x,
          other.position.z - Math.cos(other.rotation.y) * otherOffset - end.z,
        ) < 2.08));
    });
    if (blocked) carSpeed = 0;
    else {
      car.position.copy(next);
      car.rotation.y = yaw;
    }
    engineerGroup.position.copy(car.position);
    engineerGroup.rotation.y = car.rotation.y + Math.PI;
    return Math.abs(carSpeed) > 0.05;
  }

  function stopWalking() {
    moveTarget = null;
    moveQueue = [];
    waypointRing.visible = false;
  }

  function collapse() {
    stopWalking();
    keysDown.clear();
    stick.x = 0;
    stick.y = 0;
    seat = null;
    crouched = false;
    driving = false;
    carSpeed = 0;
    field.attached = null;
    interaction = null;
    if (climb) {
      // Finish the fall-arrest event at the last landing so a teammate can reach the player.
      const { from } = climb;
      engineerGroup.position.set(from.x, from.y, from.z);
      climb = null;
    }
  }

  function syncRescue(player) {
    const id = player?.playerId ?? null;
    if (localCrewId !== id) {
      localCrewId = id;
      rescue = { carry: null, carrier: null, recovery: 0 };
      roomSlot = player?.siteSlot ?? 0;
      roomStyle = loadRoomStyle(roomSlot);
      inventory = { id: false, water: false };
      paintRoom(roomSlot, roomStyle);
      resetEngineerPosition();
      if (!id) plant.vehicles.forEach((car, slot) => { car.visible = slot === roomSlot; });
      else plant.vehicles[roomSlot].visible = true;
    }
    if (!player || player.recovery < rescue.recovery) return;
    const recovered = player.recovery > rescue.recovery;
    rescue = { carry: player.carry, carrier: player.carrier, recovery: player.recovery };
    if (recovered) {
      field.health = player.pose.health;
      field.stamina = 100;
      field.heat = 0;
      field.lastBurn = -Infinity;
      seat = null;
      driving = false;
      crouched = false;
      climb = null;
      stopWalking();
    } else if (player.downed) {
      field.health = 0;
      collapse();
    }
    if (recovered || player.downed) {
      const { x, y = 0, z, rotY = 0 } = player.pose;
      engineerGroup.position.set(x, y, z);
      engineerGroup.rotation.y = rotY;
    }
    if (seat && [...remoteAvatars.values()].some((p) => p.playerId < id && p.seat === seat.id)) standUp();
  }

  function nearbyPatient() {
    const here = engineerGroup.position;
    let best = null;
    let distance = 1.75;
    for (const person of remoteAvatars.values()) {
      if (!person.downed || person.carried || person.room !== (activeRoom?.id ?? null) ||
          Math.abs(person.targetPos.y - here.y) > 0.6) continue;
      const d = Math.hypot(person.targetPos.x - here.x, person.targetPos.z - here.z);
      if (d > distance) continue;
      best = person;
      distance = d;
    }
    return best;
  }

  function sitAt(station) {
    if (field.health <= 0 || rescue.carry || climb || seat || driving) return false;
    if ([...remoteAvatars.values()].some((person) => person.seat === station.id)) return false;
    if (crouched && !toggleCrouch()) return false;
    seat = { id: station.id, approach: engineerGroup.position.clone(), sleeping: Boolean(station.rest) };
    stopWalking();
    interaction = null;
    const position = station.rest ?? station;
    engineerGroup.position.set(position.x, position.y, position.z);
    engineerGroup.rotation.y = station.yaw ?? Math.PI / 2;
    return true;
  }

  function standUp() {
    if (!seat || field.health <= 0) return false;
    engineerGroup.position.copy(seat.approach);
    seat = null;
    return true;
  }

  function toggleCrouch() {
    if (!engineerMode || !movementEnabled || field.health <= 0 || climb || seat || rescue.carry || driving) return false;
    if (crouched) {
      const position = engineerGroup.position;
      const cleared = position.clone();
      resolveCollisions(cleared, position.y);
      if (cleared.distanceToSquared(position) > 0.0001) return false;
    }
    crouched = !crouched;
    return true;
  }

  function punch() {
    if (!movementEnabled || rescue.carry || interaction) return false;
    return playInteraction('punch');
  }

  function playInteraction(name, target = null, complete = null) {
    const duration = interactionDuration(name);
    if (!duration || !engineerMode || climb || seat || driving || field.health <= 0) return false;
    const position = engineerGroup.position;
    const facing = target && Math.hypot(target.x - position.x, target.z - position.z) > 0.12
      ? Math.atan2(target.x - position.x, target.z - position.z) : null;
    interaction = { name, start: performance.now() / 1000, duration, facing, complete };
    if (name !== 'recoil') {
      moveTarget = null;
      moveQueue = [];
      waypointRing.visible = false;
    }
    return true;
  }

  function interactionFrame(clock) {
    if (!interaction) return null;
    const progress = Math.max(0, (clock - interaction.start) / interaction.duration);
    return progress < 1 ? { name: interaction.name, progress } : null;
  }

  function startClimb(id, dir) {
    const ld = ladders.find((l) => l.id === id);
    const nearby = getNearbyEquipment(dir);
    if (!ld || climb || seat || field.health <= 0 || nearby?.id !== id || nearby.dir !== dir) return false;
    if (dir > 0 && ld.name.startsWith('H-1101') && (isWorkStopped() || !isHeaterPermitted())) return false;
    if (ld.requiresHarness && (!field.harness || field.attached !== id)) return false;
    if (crouched && !toggleCrouch()) return false;
    previousClimb = null;
    interaction = null;
    climb = { ld, dir, from: { ...(dir > 0 ? ld.bottom : ld.top), y: dir > 0 ? ld.y0 : ld.y1 } };
    moveTarget = null;
    moveQueue = [];
    waypointRing.visible = false;
    engineerGroup.position.set(ld.x, dir > 0 ? ld.y0 : ld.y1, ld.z);
    engineerGroup.rotation.y = ld.yaw;
    return true;
  }
  function updateClimb(dt, direction) {
    const { ld } = climb;
    if (ld.name.startsWith('H-1101') && isWorkStopped()) direction = -1;
    if (!direction) return false;
    climb.dir = direction;
    const { dir } = climb;
    const p = engineerGroup.position;
    p.x = ld.x;
    p.z = ld.z;
    engineerGroup.rotation.y = ld.yaw;
    p.y += dir * (rescue.carry ? 0.9 : 1.5) * dt;
    if ((dir > 0 && p.y >= ld.y1) || (dir < 0 && p.y <= ld.y0)) {
      const landing = dir > 0 ? ld.top : ld.bottom;
      p.set(landing.x, dir > 0 ? ld.y1 : ld.y0, landing.z);
      previousClimb = { id: ld.id, name: ld.name, dir };
      field.attached = null;
      climb = null;
    }
    return true;
  }

  // Continuous 24-hour Earth sky/lighting cycle
  let worldTimeHours = 8.0;
  let lastPaintedHours = -99;
  function setWorldTimeHours(hours) {
    const cfg = sampleDayCycle(hours);
    worldTimeHours = cfg.h;
    if (Math.abs(worldTimeHours - lastPaintedHours) >= 0.03) {
      lastPaintedHours = worldTimeHours;
      paintSkyCanvas(skyCtx, cfg);
      skyTex.needsUpdate = true;
    }
    scene.fog.color.set(cfg.fog);
    scene.fog.density = cfg.fogDens;
    hemi.color.set(cfg.hemiSky);
    hemi.groundColor.set(cfg.hemiGnd);
    hemi.intensity = cfg.hemiInt;
    sun.color.set(cfg.sunCol);
    sun.intensity = cfg.sunInt;
    cloudMat.color.set(cfg.cloudCol);

    // Sun East -> Zenith -> West arc (5.8..18.4)
    const isDayArc = worldTimeHours >= 5.75 && worldTimeHours <= 18.45;
    if (isDayArc) {
      const ang = ((worldTimeHours - 5.75) / (18.45 - 5.75)) * Math.PI;
      const sx = Math.cos(ang) * 75;
      const sy = Math.max(8, Math.sin(ang) * 78);
      const sz = 28;
      sunOffset.set(sx, sy, sz);
      sunDisc.position.set(sx * 2.2, Math.sin(ang) * 165, sz * 2.2);
      sunDisc.visible = true;
    } else {
      sunOffset.set(-35, 55, 25);
      sunDisc.visible = false;
    }

    // Moon arc during night (18.5..5.7)
    if (!isDayArc) {
      const nightFrac = worldTimeHours >= 18.45
        ? (worldTimeHours - 18.45) / (24 - 18.45 + 5.75)
        : (worldTimeHours + 24 - 18.45) / (24 - 18.45 + 5.75);
      const mAng = nightFrac * Math.PI;
      moonDisc.position.set(-Math.cos(mAng) * 150, Math.max(12, Math.sin(mAng) * 155), -65);
      moonDisc.visible = true;
    } else {
      moonDisc.visible = false;
    }

    const isDark = worldTimeHours >= 18.0 || worldTimeHours <= 6.35;
    if (isDark) hemi.intensity = Math.max(hemi.intensity, 1.05);
    for (const lMat of lampMaterials) lMat.emissiveIntensity = isDark ? 1.8 : 0.15;
    return worldTimeHours;
  }

  function setTimeOfDay(mode) {
    const map = { day: 10.5, sunset: 17.8, night: 22.5 };
    setWorldTimeHours(map[mode] ?? 10.5);
    return mode;
  }
  setWorldTimeHours(8.0);

  // Selection highlight box
  const selectBox = new THREE.BoxHelper(equipGroups['T-1101'], 0x38bdf8);
  selectBox.visible = false;
  scene.add(selectBox);

  // Engineer & Camera Control State (Engineer Mode active by default)
  let engineerMode = true;
  let cameraAnim = null;
  let engYaw = 0.35;
  let engPitch = 0.38;
  let engDist = 11.5;
  const closestOrbit = 2.1;
  let firstPerson = false;
  let firstPersonPitch = 0;
  let wasEyeView = false;
  let walkCycle = 0;
  let moveTarget = null;
  let moveQueue = [];
  let movementEnabled = true;
  let activeRoom = null;

  const keysDown = new Set();
  const stick = { x: 0, y: 0, run: false };   // on-screen joystick (mobile)
  const touches = new Map();                  // active pointers for pinch zoom
  let pinchDist = 0;
  let pinched = false;
  let draggingLook = false;
  let lastMouse = { x: 0, y: 0 };

  function isEyeView() {
    return engineerMode && firstPerson && !driving && field.health > 0 && !seat?.sleeping;
  }

  function aimEngineerCamera(smoothing = 1) {
    const lookAt = engineerGroup.position.clone();
    const eyeView = isEyeView();
    if (eyeView) {
      localAvatar.joints.head.getWorldPosition(lookAt);
      lookAt.x -= Math.sin(engYaw) * 0.105;
      lookAt.y += 0.09;
      lookAt.z -= Math.cos(engYaw) * 0.105;
      const forward = new THREE.Vector3(
        -Math.sin(engYaw) * Math.cos(firstPersonPitch),
        -Math.sin(firstPersonPitch),
        -Math.cos(engYaw) * Math.cos(firstPersonPitch),
      );
      camera.position.copy(lookAt);
      camera.lookAt(lookAt.add(forward));
      wasEyeView = true;
      return;
    }
    lookAt.y += crouched ? 1.1 : 1.45;
    const distance = Math.max(driving || firstPerson ? 4.5 : closestOrbit, engDist);
    const activeDist = activeRoom ? Math.min(distance, activeRoom.id.startsWith('HS-') ? 5.8 : 7.2) : distance;
    const activePitch = activeRoom ? Math.max(engPitch, 0.52) : engPitch;
    const offset = new THREE.Vector3(
      Math.sin(engYaw) * Math.cos(activePitch) * activeDist,
      Math.sin(activePitch) * activeDist,
      Math.cos(engYaw) * Math.cos(activePitch) * activeDist,
    );
    camera.position.lerp(offset.add(lookAt), wasEyeView ? 1 : smoothing);
    camera.lookAt(lookAt);
    wasEyeView = false;
  }
  controls.enabled = false;
  aimEngineerCamera();

  function setPreset(name) {
    interaction = null;
    const preset = CAMERA_PRESETS[name] || CAMERA_PRESETS.overview;
    engineerMode = false;
    moveTarget = null;
    moveQueue = [];
    waypointRing.visible = false;
    controls.enabled = true;
    cameraAnim = {
      startPos: camera.position.clone(),
      endPos: new THREE.Vector3(...preset.pos),
      startTarget: controls.target.clone(),
      endTarget: new THREE.Vector3(...preset.target),
      progress: 0,
    };
    onEngineerModeChange?.(false);
  }

  function setEngineerMode(enabled) {
    engineerMode = Boolean(enabled);
    cameraAnim = null;
    controls.enabled = !engineerMode;
    if (!engineerMode) {
      interaction = null;
      moveTarget = null;
      moveQueue = [];
      waypointRing.visible = false;
    }
    onEngineerModeChange?.(engineerMode);
    return engineerMode;
  }

  function setPath(points) {
    const queue = (points || []).map((p) => p.clone());
    moveTarget = queue.shift() || null;
    moveQueue = queue;
    const finalPt = queue.length > 0 ? queue[queue.length - 1] : moveTarget;
    if (finalPt) {
      waypointRing.position.set(finalPt.x, 0.05, finalPt.z);
      waypointRing.visible = true;
    } else {
      waypointRing.visible = false;
    }
  }

  function walkTo(target) {
    if (climb || field.health <= 0 || seat || driving) return;
    const pt = new THREE.Vector3(target.x, 0, target.z);
    if (engineerGroup.position.y > 0.4) {   // on a platform: walk straight (stairs / edges handled by stepMove)
      setPath([pt]);
      return;
    }
    resolveCollisions(pt, 0, crouched ? CROUCH_H : BODY_H);
    const path = findPath(engineerGroup.position, pt);
    setPath(path && path.length ? path : [pt]);
  }

  function walkToRoom(roomId) {
    if (climb || field.health <= 0 || seat || driving) return false;
    const room = enterableRooms.find((r) => r.id === roomId);
    if (!room) return false;
    setEngineerMode(true);
    const path = findPath(engineerGroup.position, room.entryTarget);
    setPath(path && path.length ? path : [room.approachPoint, room.entryTarget]);
    return true;
  }

  function resetEngineerPosition() {
    interaction = null;
    climb = null;
    crouched = false;
    stopWalking();
    driving = false;
    gatePass = false;
    gateHint = '';
    carSpeed = 0;
    const spawn = hostelSpawn(roomSlot);
    const car = carSpawn(roomSlot);
    plant.vehicles[roomSlot].position.set(car.x, 0, car.z);
    plant.vehicles[roomSlot].rotation.y = car.yaw;
    engineerGroup.position.set(spawn.x, 0, spawn.z);
    engineerGroup.rotation.y = Math.PI;
    moveTarget = null;
    moveQueue = [];
    waypointRing.visible = false;
    engYaw = 0.35;
    engPitch = 0.38;
    engDist = 11.5;
    firstPerson = false;
    firstPersonPitch = 0;
    if (engineerMode) aimEngineerCamera();
  }

  function focusEquipment(equipId) {
    const group = equipGroups[equipId];
    if (!group) return;
    if (equipId === 'OP-01') {
      selectBox.visible = false;
      setEngineerMode(true);
      return;
    }

    selectBox.setFromObject(group);
    selectBox.visible = true;

    if (!engineerMode) {
      const box = new THREE.Box3().setFromObject(group);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const dist = Math.max(size.length() * 1.45, 11);
      cameraAnim = {
        startPos: camera.position.clone(),
        endPos: center.clone().add(new THREE.Vector3(dist * 0.68, dist * 0.42, dist * 0.85)),
        startTarget: controls.target.clone(),
        endTarget: center,
        progress: 0,
      };
    }
  }

  function getNearbyEquipment(direction = 0) {
    const ep = engineerGroup.position;
    if (Math.abs(ep.z - GATE.z) <= 3.35 && Math.abs(ep.x - GATE.x) <= 3.6 && ep.y < 0.4) {
      return { id: 'security-gate', kind: 'gate', inside: ep.z < GATE.z, opened: gatePass, status: gateHint };
    }
    if (driving) return { id: 'staff-car', kind: 'driving' };
    const car = plant.vehicles[roomSlot];
    if (ep.y < 0.25 && !activeRoom && ep.distanceTo(car.position) <= CAR_REACH) {
      return { id: 'staff-car', kind: 'vehicle' };
    }
    if (!climb) {
      let station = null;
      let nearest = Infinity;
      for (const item of plant.fieldStations) {
        if ((activeRoom?.id ?? null) !== item.room || Math.abs(ep.y - item.y) >= 0.5) continue;
        const distance = Math.hypot(ep.x - item.x, ep.z - item.z);
        if (distance <= item.radius && distance < nearest) {
          station = item;
          nearest = distance;
        }
      }
      if (station) return { id: station.id, kind: 'field-station', inside: Boolean(activeRoom), target: station };
      if (activeRoom) return { id: activeRoom.id, dist: 0, inside: true, target: labelAnchors[activeRoom.id] };
    }
    let best = null;
    const consider = (item, dist, score) => {
      if (!best || score < best.score) best = { ...item, dist, score };
    };
    if (climb) return { id: 'ladder', kind: 'climbing', name: climb.ld.name, dist: 0, inside: false };
    // Ladders: prompt at the bottom and at the top
    for (const ld of ladders) {
      for (const [pt, y, dir] of [[ld.bottom, ld.y0, 1], [ld.top, ld.y1, -1]]) {
        if ((direction && dir !== direction) || Math.abs(ep.y - y) > 0.6) continue;
        const dist = Math.hypot(ep.x - pt.x, ep.z - pt.z);
        if (dist <= 0.85) {
          const preference = dir === ladderIntent ? 0.9 : 0;
          consider({ id: ld.id, kind: 'ladder', dir, name: ld.name, requiresHarness: ld.requiresHarness, target: ld, toY: dir > 0 ? ld.y1 : ld.y0 }, dist, dist - 30 - preference);
        }
      }
    }
    const onGround = ep.y < 0.6;
    for (const item of plant.proximity) {
      // ground items need the player at grade; deck-operated valves (pos.y > 0) need the player on that deck
      if (Math.abs(ep.y - (item.pos.y || 0)) > 0.6) continue;
      const dist = Math.hypot(ep.x - item.pos.x, ep.z - item.pos.z);
      if (dist > item.radius) continue;
      const bonus = item.kind === 'pump_lcs' || item.kind === 'local_lcs' ? 20 : item.kind === 'valve' ? 15 : item.kind === 'instrument' ? 10 : 0;
      consider(item, dist, dist - bonus);
    }
    for (const room of enterableRooms) {
      if (!onGround) continue;
      const dist = Math.hypot(ep.x - room.approachPoint.x, ep.z - room.approachPoint.z - 0.8);
      if (dist <= 3.2) consider({ id: room.id }, dist, dist - 5);
    }
    if (!best) return null;
    return {
      id: best.id, dist: best.dist, inside: false, kind: best.kind || 'equipment', pump: best.pump || null,
      dir: best.dir, name: best.name, eq: best.eq, tag: best.tag, requiresHarness: best.requiresHarness, toY: best.toY,
      target: best.target ?? best.pos ?? labelAnchors[best.id],
    };
  }

  // Raycast click (skip invisible roof cutaways!)
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let downPos = { x: 0, y: 0 };

  function isObjectActuallyVisible(obj) {
    let cur = obj;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  }

  // Mouse-look (desktop): click the 3D view to capture the mouse; Esc releases it
  let mouseLook = false;
  const canLock = !mobile && 'requestPointerLock' in renderer.domElement;
  document.addEventListener('pointerlockchange', () => {
    mouseLook = document.pointerLockElement === renderer.domElement;
    onMouseLookChange?.(mouseLook);
  });
  document.addEventListener('mousemove', (e) => {
    if (!mouseLook || !engineerMode) return;
    turnWalkCamera(e.movementX * 0.0032, e.movementY * 0.0026);
  });
  function turnWalkCamera(yaw, pitch) {
    engYaw -= yaw;
    if (isEyeView()) firstPersonPitch = THREE.MathUtils.clamp(firstPersonPitch + pitch, -1.45, 1.45);
    else engPitch = THREE.MathUtils.clamp(engPitch + pitch, 0.05, 1.2);
  }

  function zoomWalkCamera(distance) {
    if (firstPerson && distance > engDist) distance = Math.max(distance, closestOrbit + 0.45);
    firstPerson = distance <= closestOrbit;
    engDist = THREE.MathUtils.clamp(distance, closestOrbit, 24);
  }
  function releaseMouseLook() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  function onPointerDown(e) {
    if (mouseLook) {
      // In mouse-look the click acts on whatever is under the crosshair
      if (e.button === 0) pickAt(0, 0);
      return;
    }
    if (canLock && engineerMode && e.button === 0 && e.pointerType === 'mouse' && !e.shiftKey) {
      renderer.domElement.requestPointerLock();
      return;
    }
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) {
      const [a, b] = [...touches.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      pinched = true;
      draggingLook = false;
      return;
    }
    if (touches.size === 1) pinched = false;
    downPos = { x: e.clientX, y: e.clientY };
    lastMouse = { x: e.clientX, y: e.clientY };
    if (engineerMode && e.button === 0) draggingLook = true;
  }

  function onPointerMove(e) {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2 && engineerMode) {
      const [a, b] = [...touches.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0) zoomWalkCamera(engDist * (pinchDist / Math.max(1, dist)));
      pinchDist = dist;
      return;
    }
    if (engineerMode && draggingLook) {
      const dx = e.clientX - lastMouse.x;
      const dy = e.clientY - lastMouse.y;
      lastMouse = { x: e.clientX, y: e.clientY };
      turnWalkCamera(dx * 0.0055, dy * 0.0045);
    }
  }

  function onWheel(e) {
    if (!engineerMode || !movementEnabled || e.ctrlKey || !e.deltaY) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? renderer.domElement.clientHeight : 1;
    const delta = THREE.MathUtils.clamp(e.deltaY * unit, -120, 120);
    zoomWalkCamera(engDist - delta * 0.025);
  }

  function onPointerUp(e) {
    const wasTracked = touches.delete(e.pointerId);
    if (touches.size < 2) pinchDist = 0;
    draggingLook = false;
    if (!wasTracked || pinched) {
      if (touches.size === 0) pinched = false;
      return;
    }
    const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    if (moved > (e.pointerType === 'touch' ? 12 : 5)) return;

    const rect = renderer.domElement.getBoundingClientRect();
    pickAt(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1, true);
  }

  /** Select equipment (or walk to the ground) under normalised screen point (x, y). */
  function pickAt(x, y, allowWalk = false) {
    pointer.set(x, y);
    raycaster.setFromCamera(pointer, camera);

    const hits = raycaster
      .intersectObjects([...Object.values(equipGroups), plant.pipeGroup], true)
      .filter((h) => isObjectActuallyVisible(h.object) && !(isEyeView() && h.object.userData.equipId === 'OP-01'));

    if (engineerMode && movementEnabled && !tabletStowed && canHoldTablet() && isObjectActuallyVisible(localAvatar.tablet)) {
      const [hit] = raycaster.intersectObject(localAvatar.tablet, true);
      if (hit && hit.distance <= (hits[0]?.distance ?? Infinity)) {
        onOpenTablet?.();
        return;
      }
    }

    if (hits.length > 0) {
      const hitObj = hits[0].object;
      const id = hitObj.userData.equipId;
      // Clicking the floor inside an enterable room walks there instead of treating it as a wall click
      const isRoomFloor = plant.roomFloors.has(hitObj);
      if (isRoomFloor) {
        if (allowWalk && engineerMode) walkTo(hits[0].point);
        return;
      }
      if (id) {
        focusEquipment(id);
        onSelectEquipment?.(id, hits[0].point);
        if (id === 'DCS-01') {
          onOpenComputer?.(hits[0].point);
        }
        return;
      }
      const pipe = plant.pipeAt(hits[0].point);
      if (pipe) {
        onSelectPipe?.(pipe);
        return;
      }
    }

    if (engineerMode && allowWalk) {
      const targetPt = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(groundPlane, targetPt)) {
        walkTo(targetPt);
      }
    }
  }

  function onKeyDown(e) {
    if (!movementEnabled) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    keysDown.add(e.code);
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      moveTarget = null;
      moveQueue = [];
      waypointRing.visible = false;
      if (!engineerMode) setEngineerMode(true);
    }
  }

  function onKeyUp(e) {
    keysDown.delete(e.code);
  }

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', (e) => { touches.delete(e.pointerId); draggingLook = false; pinchDist = 0; });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', resize);

  let lastMoving = false;
  let shadowAccum = 0;
  function updateVitals(view, dt, now, running = false, moving = false) {
    const { x, y, z } = engineerGroup.position;
    const result = updateFieldState(field, {
      dt: Math.min(dt, 0.1), now,
      pose: { x, y, z, bodyHeight: crouched ? CROUCH_H : BODY_H, climbing: Boolean(climb && movementEnabled), moving },
      running,
      surfaces: plant.hotSurfaces,
      process: view?.S?.p,
    });
    if (result.burned) {
      if (field.health === 0) collapse();
      else playInteraction('recoil');
      onBurn?.(result.surface.name, field.health);
    }
    if (seat?.sleeping && field.health > 0) field.stamina = Math.min(100, field.stamina + dt * 14);
  }

  // ---- procedure guidance: bobbing arrow + light beam over the next valve / equipment (beginner mode)
  const taskMarker = new THREE.Group();
  {
    const mat = new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.95, depthTest: false });
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.6, 16), mat);
    arrow.rotation.x = Math.PI;
    arrow.position.y = 0.9;
    arrow.renderOrder = 999;
    taskMarker.add(arrow);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.04, 8, 32), mat);
    ring.rotation.x = Math.PI / 2;
    ring.renderOrder = 999;
    taskMarker.add(ring);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 30, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.18, depthWrite: false }));
    beam.position.y = 15.9;
    taskMarker.add(beam);
    taskMarker.userData = { arrow, ring, base: new THREE.Vector3() };
    taskMarker.visible = false;
    scene.add(taskMarker);
  }
  /** World position of a valve / equipment / station id (for markers, maps and navigation). */
  function getTargetPosition(id) {
    const item = plant.proximity.find((p) => p.id === id);
    if (!item) return null;
    const p = (item.target || item.pos).clone();
    if (!item.target) p.y = Math.max(p.y, 2.2);
    return p;
  }
  function setTaskMarker(id) {
    const p = id ? getTargetPosition(id) : null;
    taskMarker.visible = !!p;
    if (p) taskMarker.userData.base.copy(p).add(new THREE.Vector3(0, 0.35, 0));
    return p;
  }

  function update(view, rawDtReal, elapsed, worldHours) {
    const dtReal = Math.max(0, Number(rawDtReal) || 0);
    if (typeof worldHours === 'number') setWorldTimeHours(worldHours);
    if (taskMarker.visible) {
      const t = performance.now() / 1000;
      taskMarker.position.copy(taskMarker.userData.base);
      taskMarker.userData.arrow.position.y = 0.9 + Math.sin(t * 3) * 0.15;
      taskMarker.userData.ring.scale.setScalar(1 + 0.15 * Math.sin(t * 4));
    }

    // Clouds drift gently
    for (const cl of clouds) {
      cl.group.position.x += dtReal * cl.speed;
      if (cl.group.position.x > 130) cl.group.position.x = -130;
    }

    // Equipment animation (pumps, fans, furnace, flare, gauges, LCDs)
    plant.update(view, dtReal, elapsed);

    // 8. Engineer WASD / waypoint movement
    let isMoving = false;
    const moveVec = new THREE.Vector3();
    if (engineerMode && movementEnabled && field.health > 0 && !seat && !driving) {
      const forward = new THREE.Vector3(-Math.sin(engYaw), 0, -Math.cos(engYaw));
      const right = new THREE.Vector3(Math.cos(engYaw), 0, -Math.sin(engYaw));
      if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) moveVec.add(forward);
      if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) moveVec.sub(forward);
      if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) moveVec.add(right);
      if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) moveVec.sub(right);
      if (Math.abs(stick.x) + Math.abs(stick.y) > 0.05) {
        moveVec.addScaledVector(forward, -stick.y).addScaledVector(right, stick.x);
      }
    }

    if (field.health <= 0) collapse();
    const ascent = keysDown.has('KeyW') || keysDown.has('ArrowUp') || stick.y < -0.25;
    const descent = keysDown.has('KeyS') || keysDown.has('ArrowDown') || stick.y > 0.25;
    const direction = Number(ascent) - Number(descent);
    if (!climb && engineerMode && movementEnabled && field.health > 0 && !seat && !driving) {
      if (direction && moveVec.lengthSq() > 0.001) {
        ladderIntent = direction;
        if (field.attached) {
          const near = getNearbyEquipment(direction);
          if (near?.id === field.attached) startClimb(near.id, direction);
        }
      }
    }

    const running = !crouched && !rescue.carry && !field.exhausted && field.health > 0 &&
      (keysDown.has('ShiftLeft') || keysDown.has('ShiftRight') || stick.run);
    const stickMag = Math.min(1, Math.hypot(stick.x, stick.y));
    const walkSpeed = crouched || rescue.carry ? 1.65 : 3.3;
    const speed = (running ? 6.5 : walkSpeed) * (stickMag > 0.05 && keysDown.size === 0 ? Math.max(0.35, stickMag) : 1);
    if (driving) {
      isMoving = updateCar(dtReal);
    } else if (climb) {
      isMoving = movementEnabled && updateClimb(dtReal, direction);
    } else if (moveVec.lengthSq() > 0.001) {
      isMoving = true;
      moveVec.normalize();
      stepMove(engineerGroup, moveVec.x * speed * dtReal, moveVec.z * speed * dtReal);
      const targetYaw = Math.atan2(moveVec.x, moveVec.z);
      let diff = targetYaw - engineerGroup.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      engineerGroup.rotation.y += diff * Math.min(1, dtReal * 12);
    } else if (moveTarget && engineerMode && movementEnabled && field.health > 0 && !seat) {
      const toTarget = new THREE.Vector3(
        moveTarget.x - engineerGroup.position.x,
        0,
        moveTarget.z - engineerGroup.position.z
      );
      const dist = toTarget.length();
      if (dist > 0.3) {
        isMoving = true;
        toTarget.normalize();
        const stepLen = Math.min(dist, walkSpeed * dtReal);
        if (!stepMove(engineerGroup, toTarget.x * stepLen, toTarget.z * stepLen)) { moveTarget = null; moveQueue = []; waypointRing.visible = false; }
        const targetYaw = Math.atan2(toTarget.x, toTarget.z);
        let diff = targetYaw - engineerGroup.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        engineerGroup.rotation.y += diff * Math.min(1, dtReal * 10);
      } else {
        moveTarget = moveQueue.length > 0 ? moveQueue.shift() : null;
        if (!moveTarget) waypointRing.visible = false;
      }
    }

    lastMoving = isMoving;
    if (Math.abs(engineerGroup.position.z - GATE.z) > 4.7 || Math.abs(engineerGroup.position.x - GATE.x) > 5) {
      gatePass = false;
      gateHint = '';
    }
    const gateOpen = gatePass || [...remoteAvatars.values()].some((person) => person.gatePermit);
    plant.gate.position.y = THREE.MathUtils.lerp(plant.gate.position.y, gateOpen ? 2.7 : 0, Math.min(1, dtReal * 8));
    const fieldNow = performance.now() / 1000;
    if (isMoving && interaction && interaction.name !== 'recoil' && interaction.name !== 'punch') interaction = null;
    updateVitals(view, dtReal, fieldNow, running && moveVec.lengthSq() > 0.001, isMoving);
    const frame = interactionFrame(fieldNow);
    if (frame && interaction.facing != null && !isMoving) {
      const current = engineerGroup.rotation.y;
      engineerGroup.rotation.y += Math.atan2(Math.sin(interaction.facing - current), Math.cos(interaction.facing - current)) * Math.min(1, dtReal * 14);
    } else if (interaction && !frame) {
      const complete = interaction.complete;
      interaction = null;
      complete?.();
    }
    localAvatar.harness.visible = field.harness;
    localAvatar.earmuffs.visible = field.earmuffs;
    const eyeView = isEyeView();
    if (eyeView && !climb && !seat && !frame) engineerGroup.rotation.y = engYaw + Math.PI;
    engineerGroup.visible = !driving;
    localAvatar.joints.head.visible = !eyeView;
    animateAvatar(localAvatar, {
      moving: isMoving, running: isMoving && !climb && speed > 6, talking: localTalking,
      climbing: Boolean(climb), crouched, interaction: frame, dt: dtReal,
      downed: field.health <= 0, carried: Boolean(rescue.carrier), carrying: Boolean(rescue.carry), seated: Boolean(seat),
      sleeping: seat?.sleeping === true,
      firstPerson: eyeView,
      tabletStowed,
      narrowView: camera.aspect < 1,
    });
    if (field.attached && !climb && ![1, -1].some((dir) => getNearbyEquipment(dir)?.id === field.attached)) field.attached = null;

    // Update remote Co-op teammates' smooth movement & walk cycles
    const nowSec = performance.now() / 1000;
    for (const r of remoteAvatars.values()) {
      // Dead-reckoning: continue along the last known velocity between network updates
      const ahead = r.vel && r.moving ? Math.min(0.45, nowSec - (r.lastRx || nowSec)) : 0;
      const goal = ahead > 0 ? r.targetPos.clone().addScaledVector(r.vel, ahead) : r.targetPos;
      r.group.position.lerp(goal, Math.min(1, dtReal * 8));
      let diff = r.targetYaw - r.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      r.group.rotation.y += diff * Math.min(1, dtReal * 10);
      r.harness.visible = Boolean(r.hasHarness);
      r.earmuffs.visible = r.hasEarmuffs === true;
      r.group.visible = !r.driving;
      const remoteRunning = r.group.position.distanceTo(r.targetPos) > 1.2;
      const progress = r.interaction ? (nowSec - r.interaction.start) / r.interaction.duration : 1;
      animateAvatar(r, {
        moving: r.moving, running: remoteRunning && !r.climbing && !r.crouched, talking: Boolean(r.talking),
        climbing: Boolean(r.climbing), crouched: r.crouched,
        interaction: progress < 1 ? { name: r.interaction.name, progress } : null, dt: dtReal,
        downed: r.downed, carried: r.carried, carrying: r.carrying, seated: Boolean(r.seat),
        sleeping: r.seat === 'clinic-rest',
        tabletStowed: r.tabletStowed,
      });
    }

    // Detect if OP-01 is inside an enterable room & toggle roof cutaway
    const ep = engineerGroup.position;
    activeRoom = null;
    for (const room of enterableRooms) {
      const inside =
        ep.x >= room.bounds.minX &&
        ep.x <= room.bounds.maxX &&
        ep.z >= room.bounds.minZ &&
        ep.z <= room.bounds.maxZ;
      room.roof.visible = !inside;
      if (inside) activeRoom = room;
    }

    labelAnchors['OP-01'].set(ep.x, ep.y + 2.35, ep.z);
    if (waypointRing.visible) {
      const pulse = 0.85 + 0.2 * Math.sin(elapsed * 7);
      waypointRing.scale.set(pulse, pulse, 1);
    }

    // 9. Camera follow (tighter overhead follow when inside a room)
    if (engineerMode) {
      if (driving && !mouseLook && !draggingLook) {
        const delta = plant.vehicles[roomSlot].rotation.y - engYaw;
        engYaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(1, dtReal * 4);
      }
      aimEngineerCamera(Math.min(1, dtReal * 10));
      if (!reducedMotion() && fieldNow < field.shakeUntil) {
        camera.rotateZ(Math.sin(fieldNow * 62) * 0.028 * (field.shakeUntil - fieldNow) / 0.34);
      }
    } else if (cameraAnim) {
      cameraAnim.progress = Math.min(1, cameraAnim.progress + dtReal * 2.1);
      const t = 1 - Math.pow(1 - cameraAnim.progress, 3);
      camera.position.lerpVectors(cameraAnim.startPos, cameraAnim.endPos, t);
      controls.target.lerpVectors(cameraAnim.startTarget, cameraAnim.endTarget, t);
      controls.update();
      if (cameraAnim.progress >= 1) cameraAnim = null;
    } else {
      controls.update();
    }

    // Keep the sun's shadow frustum centred on what the player is looking at
    const focus = engineerMode ? engineerGroup.position : controls.target;
    sun.target.position.set(focus.x, 0, focus.z);
    sun.position.copy(sun.target.position).add(sunOffset);
    sun.target.updateMatrixWorld();
    const wantSpan = engineerMode ? 42 : 80;
    if (wantSpan !== shadowSpan) {
      shadowSpan = wantSpan;
      sun.shadow.camera.left = -wantSpan;
      sun.shadow.camera.right = wantSpan;
      sun.shadow.camera.top = wantSpan;
      sun.shadow.camera.bottom = -wantSpan;
      sun.shadow.camera.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true;
    }
    shadowAccum += dtReal;
    // whole-site shadows (overview cameras) are expensive and barely change: refresh them 2× per second
    if (shadowAccum >= (engineerMode ? 0.08 : 0.5)) {
      shadowAccum = 0;
      renderer.shadowMap.needsUpdate = true;
    }

    renderer.render(scene, camera);
  }

  const _proj = new THREE.Vector3();
  const labelEntries = Object.entries(labelAnchors);
  function getProjectedLabels() {
    const w = renderer.domElement.clientWidth;
    const h = renderer.domElement.clientHeight;
    const out = [];
    for (const [id, anchor] of labelEntries) {
      const proj = _proj.copy(anchor).project(camera);
      const visible = !(id === 'OP-01' && isEyeView()) && proj.z >= -1 && proj.z <= 1;
      out.push({
        id,
        x: (proj.x * 0.5 + 0.5) * w,
        y: (-proj.y * 0.5 + 0.5) * h,
        visible,
      });
    }
    for (const r of remoteAvatars.values()) {
      const proj = _proj.set(r.group.position.x, r.group.position.y + 2.35, r.group.position.z).project(camera);
      out.push({
        id: `remote:${r.playerId}`,
        playerId: r.playerId,
        label: `${r.callsign} · ${r.name}`,
        color: r.color,
        isRemote: true,
        x: (proj.x * 0.5 + 0.5) * w,
        y: (-proj.y * 0.5 + 0.5) * h,
        visible: proj.z >= -1 && proj.z <= 1,
      });
    }
    return out;
  }

  function dispose() {
    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    renderer.domElement.removeEventListener('wheel', onWheel);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('resize', resize);
    controls.dispose();
    renderer.dispose();
  }

  return {
    update,
    updateVitals,
    playInteraction,
    setPreset,
    focusEquipment,
    setEngineerMode,
    getEngineerMode: () => engineerMode,
    setMovementEnabled: (flag) => {
      movementEnabled = Boolean(flag);
      if (!movementEnabled) {
        keysDown.clear();
        stick.x = 0;
        stick.y = 0;
        if (interaction?.complete) interaction = null;
      }
    },
    setTimeOfDay,
    setWorldTimeHours,
    getWorldTimeHours: () => worldTimeHours,
    getTimeOfDay: () => (worldTimeHours >= 19.0 || worldTimeHours <= 5.8 ? 'night' : worldTimeHours >= 16.8 || worldTimeHours <= 7.2 ? 'sunset' : 'day'),
    getActiveRoom: () => activeRoom,
    getDcsPosition: () => labelAnchors['DCS-01'],
    interactWithBreaker: (id) => activeRoom?.id === 'MCC-101' ? plant.pressBreaker(id) : null,
    getFieldState: () => field,
    getLastClimb: () => previousClimb,
    resetFieldState: () => { field = createFieldState(); previousClimb = null; climb = null; interaction = null; seat = null; crouched = false; },
    attachLifeline: (id) => {
      const near = getNearbyEquipment();
      if (!field.harness || near?.kind !== 'ladder' || near.id !== id || (near.dir > 0 && near.name.startsWith('H-1101') && !isHeaterPermitted())) return false;
      field.attached = id;
      return true;
    },
    walkToRoom,
    walkTo,
    resetEngineerPosition,
    pressPumpButton: (pumpId, which) => plant.pressPumpButton(pumpId, which),
    consumeExplosions: () => plant.consumeExplosions(),
    getFireSources: () => plant.getFireSources(),
    getFlareTip: () => plant.flareTip,
    getCameraPosition: () => camera.position,
    getPumpPositions: () => plant.getPumpPositions(),
    syncRemotePlayers,
    getNearbyEquipment,
    getEngineerPosition: () => ({ x: engineerGroup.position.x, z: engineerGroup.position.z }),
    getEngineerPose: () => ({
      x: Number(engineerGroup.position.x.toFixed(2)),
      z: Number(engineerGroup.position.z.toFixed(2)),
      rotY: Number(engineerGroup.rotation.y.toFixed(2)),
      moving: lastMoving,
      y: Number(engineerGroup.position.y.toFixed(2)),
      climbing: !!climb,
      crouched,
      tabletStowed,
      talking: localTalking,
      seat: seat?.id ?? null,
      siteId: inventory.id,
      gatePermit: gatePass,
      decor: roomStyle,
      vehicle: { x: Number(plant.vehicles[roomSlot].position.x.toFixed(2)), z: Number(plant.vehicles[roomSlot].position.z.toFixed(2)),
        yaw: Number(plant.vehicles[roomSlot].rotation.y.toFixed(3)), driving },
      recovery: rescue.recovery,
      interaction: interactionFrame(performance.now() / 1000),
      activeRoom: activeRoom?.id || null,
    }),
    getProjectedLabels,
    setLocalTalking: (flag) => { localTalking = Boolean(flag); },
    setLocalLook,
    releaseMouseLook,
    isMouseLook: () => mouseLook,
    startClimb,
    _nav: { plant, scene, camera, controls, findPath, navFree, navCell, standHeight, colliders, walkStraight: (x, z) => setPath([new THREE.Vector3(x, 0, z)]) },
    getEngineerHeight: () => engineerGroup.position.y,
    syncRescue,
    getRescue: () => rescue,
    nearbyPatient,
    canUseDcs: () => field.health > 0 && !driving && !seat?.sleeping && !rescue.carry && isInControlRoom(engineerGroup.position),
    canHoldTablet,
    isTabletStowed: () => tabletStowed,
    toggleTablet: () => {
      if (!canHoldTablet()) return false;
      tabletStowed = !tabletStowed;
      return true;
    },
    isDriving: () => driving,
    enterCar,
    exitCar,
    showId,
    correctSitePose: ({ x, y, z, vehicle, siteId }) => {
      stopWalking();
      seat = null;
      gatePass = false;
      inventory.id = siteId === true;
      carSpeed = 0;
      driving = vehicle.driving === true;
      const car = plant.vehicles[roomSlot];
      car.position.set(vehicle.x, 0, vehicle.z);
      car.rotation.y = vehicle.yaw;
      engineerGroup.position.set(x, y, z);
    },
    getBackpack: () => ({ ...inventory }),
    getRoomAssignment: () => assignedRoom(roomSlot),
    getRoomStyle: () => ({ ...roomStyle }),
    atOwnLocker: () => field.health > 0 && getNearbyEquipment()?.id === 'hostel-locker' && activeRoom?.id === assignedRoom(roomSlot),
    togglePacked: (item) => {
      if (!['id', 'water'].includes(item) || field.health <= 0 || getNearbyEquipment()?.id !== 'hostel-locker' || activeRoom?.id !== assignedRoom(roomSlot)) return;
      inventory[item] = !inventory[item];
    },
    drinkWater: () => {
      if (!inventory.water || field.health <= 0 || driving) return false;
      inventory.water = false;
      field.stamina = Math.min(100, field.stamina + 30);
      return true;
    },
    decorateRoom: (style) => {
      if (field.health <= 0 || getNearbyEquipment()?.id !== 'hostel-locker' || activeRoom?.id !== assignedRoom(roomSlot)) return false;
      roomStyle = style;
      paintRoom(roomSlot, roomStyle);
      return saveRoomStyle(roomSlot, roomStyle);
    },
    sitAt,
    standUp,
    toggleCrouch,
    punch,
    isCrouched: () => crouched,
    getSeat: () => seat,
    clearLifeline: () => { if (!climb) field.attached = null; },
    setMoveInput: (x, y, run = false) => {
      stick.x = x; stick.y = y; stick.run = run;
      if (Math.abs(x) + Math.abs(y) > 0.05) {
        moveTarget = null;
        moveQueue = [];
        waypointRing.visible = false;
        if (!engineerMode) setEngineerMode(true);
      }
    },
    signalSample: () => plant.signalSample(),
    getFieldLayout: () => ({ stations: plant.fieldStations, hotSurfaces: plant.hotSurfaces, ladders }),
    getTargetPosition,
    setTaskMarker,
    /** Everything the plant map / P&ID need: positions of valves, equipment and rooms. */
    getMapItems: () => plant.proximity.map((p) => ({ id: p.id, kind: p.kind || 'equip', x: (p.target || p.pos).x, z: (p.target || p.pos).z })),
    /** Ground-level obstacles (equipment, walls, pipes at body height) for the 2D plant map. */
    getMapObstacles: () => colliders
      .filter((b) => (b.minY ?? 0) < 1.5 && (b.maxY ?? Infinity) > 0.4)
      .map((b) => (b.r ? { c: [b.cx, b.cz, b.r] } : { b: [b.minX, b.minZ, b.maxX, b.maxZ] })),
    getRenderInfo: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, pixelRatio: renderer.getPixelRatio() }),
    setPixelRatio: (pr) => { renderer.setPixelRatio(pr); resize(); },
    dispose,
  };
}
