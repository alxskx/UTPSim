import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const CAMERA_PRESETS = Object.freeze({
  overview:    { pos: [34, 27, 46], target: [-2, 6.5, -1], label: 'Overview' },
  pumps:       { pos: [-19, 6.5, 16], target: [-16, 1.8, 7], label: 'Pumps P-101' },
  furnace:     { pos: [-5, 9.5, 18], target: [-5, 4.5, -1.5], label: 'Furnace F-101' },
  column:      { pos: [14, 15, 20], target: [4.5, 10.5, -1.5], label: 'Tower C-101' },
  condenser:   { pos: [21, 13, 18], target: [13, 6.8, 4.5], label: 'Condenser E-102' },
  flare:       { pos: [-4, 19, -4], target: [-22, 16, -15], label: 'Flare FL-101' },
  controlroom: { pos: [12, 5.5, 1.5], target: [19, 2.0, -9.8], label: 'Control Room' },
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

function createEarthTerrainTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#4c6e3b';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 1 + Math.random() * 4;
    const colors = ['#436434', '#567a42', '#64854b', '#6d6b47', '#3b592e'];
    ctx.fillStyle = colors[i % colors.length];
    ctx.globalAlpha = 0.25;
    ctx.fillRect(x, y, r, r);
  }
  ctx.globalAlpha = 1.0;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createConcretePadTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#8b939c';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(30,41,59,0.18)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
  }
  for (let i = 0; i < 1800; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 7);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHazardStripeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#1b1d21';
  for (let i = -128; i < 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 16, 0);
    ctx.lineTo(i - 112, 128);
    ctx.lineTo(i - 128, 128);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDcsScreenTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#071426';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(22, 50, 34, 42);
  ctx.fillRect(88, 22, 26, 78);
  ctx.fillRect(148, 32, 34, 24);
  ctx.fillRect(198, 48, 30, 20);
  ctx.strokeStyle = '#fb923c';
  ctx.beginPath();
  ctx.moveTo(56, 72); ctx.lineTo(88, 72);
  ctx.stroke();
  ctx.strokeStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(101, 22); ctx.lineTo(101, 14); ctx.lineTo(165, 14); ctx.lineTo(165, 32);
  ctx.stroke();
  ctx.strokeStyle = '#22c55e';
  ctx.beginPath();
  for (let x = 140; x < 242; x += 6) {
    const y = 98 + Math.sin(x * 0.15) * 8;
    if (x === 140) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function tagEquipment(group, equipId) {
  group.userData.equipId = equipId;
  group.traverse((obj) => {
    obj.userData.equipId = equipId;
  });
  return group;
}

function makePipeSegment(p1, p2, radius, material) {
  const v1 = new THREE.Vector3(...p1);
  const v2 = new THREE.Vector3(...p2);
  const dir = new THREE.Vector3().subVectors(v2, v1);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, 12);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(v1).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function addPipePolyline(parent, points, radius, material) {
  for (let i = 0; i < points.length - 1; i++) {
    parent.add(makePipeSegment(points[i], points[i + 1], radius, material));
    if (i > 0) {
      const joint = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.08, 10, 10), material);
      joint.position.set(...points[i]);
      parent.add(joint);
    }
  }
}

export function createRefineryScene(
  container,
  { onSelectEquipment, onOpenComputer, onEngineerModeChange } = {}
) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#cde3f2', 0.0026);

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
  controls.maxDistance = 105;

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
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 5;
  sun.shadow.camera.far = 160;
  const d = 48;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const fillLight = new THREE.DirectionalLight('#93c5fd', 0.65);
  fillLight.position.set(-28, 22, -22);
  scene.add(fillLight);

  // Materials
  const steelMat = new THREE.MeshStandardMaterial({ color: '#7f8c9a', metalness: 0.6, roughness: 0.38 });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: '#374151', metalness: 0.52, roughness: 0.5 });
  const concreteMat = new THREE.MeshLambertMaterial({ color: '#9ca3af' });
  const wallExtMat = new THREE.MeshLambertMaterial({ color: '#cbd5e1' });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.25, roughness: 0.65 });
  const cladMat = new THREE.MeshStandardMaterial({ color: '#cdd6df', metalness: 0.45, roughness: 0.34 });
  const tankWhiteMat = new THREE.MeshStandardMaterial({ color: '#eef2f6', metalness: 0.2, roughness: 0.42 });
  const tankStripeMat = new THREE.MeshStandardMaterial({ color: '#b91c1c', metalness: 0.2, roughness: 0.5 });
  const yellowSafetyMat = new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.2, roughness: 0.45 });
  const greenSafetyMat = new THREE.MeshStandardMaterial({ color: '#16a34a', metalness: 0.15, roughness: 0.5 });
  const pipeCrudeMat = new THREE.MeshStandardMaterial({ color: '#5b6f82', metalness: 0.6, roughness: 0.35 });
  const pipeHotMat = new THREE.MeshStandardMaterial({ color: '#c97647', metalness: 0.55, roughness: 0.38 });
  const pipeOhMat = new THREE.MeshStandardMaterial({ color: '#5b9cc4', metalness: 0.5, roughness: 0.32 });
  const pipeFlareMat = new THREE.MeshStandardMaterial({ color: '#a84d46', metalness: 0.5, roughness: 0.44 });
  const pipeUtilMat = new THREE.MeshStandardMaterial({ color: '#4d9375', metalness: 0.5, roughness: 0.38 });

  // Earth Terrain Ground, Rolling Hills & Foliage
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(360, 360),
    new THREE.MeshLambertMaterial({ map: createEarthTerrainTexture() })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.08;
  outerGround.receiveShadow = true;
  scene.add(outerGround);

  // Rolling distant hills on Earth horizon
  const hillMat = new THREE.MeshLambertMaterial({ color: '#4f7349' });
  const farHillMat = new THREE.MeshLambertMaterial({ color: '#648272' });
  for (let i = 0; i < 20; i++) {
    const ang = (i / 20) * Math.PI * 2;
    const dist = 115 + (i % 3) * 20;
    const rad = 26 + (i % 4) * 9;
    const h = 11 + (i % 5) * 4.5;
    const hill = new THREE.Mesh(
      new THREE.ConeGeometry(rad, h, 9),
      i % 2 === 0 ? hillMat : farHillMat
    );
    hill.position.set(Math.cos(ang) * dist, h * 0.42 - 0.5, Math.sin(ang) * dist);
    hill.scale.set(1.6, 1.0, 1.25);
    hill.rotation.y = ang;
    scene.add(hill);
  }

  // Gravel apron + Weathered Concrete Refinery Pad
  const gravelApron = new THREE.Mesh(
    new THREE.BoxGeometry(78, 0.14, 58),
    new THREE.MeshLambertMaterial({ color: '#6e726b' })
  );
  gravelApron.position.set(-2, -0.05, 0);
  gravelApron.receiveShadow = true;
  scene.add(gravelApron);

  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(70, 0.22, 48),
    new THREE.MeshLambertMaterial({ map: createConcretePadTexture() })
  );
  pad.position.set(-2, -0.09, 0);
  pad.receiveShadow = true;
  scene.add(pad);

  // Asphalt Plant Road + White Dashed Center Line + South Entry Road
  const roadMat = new THREE.MeshStandardMaterial({ color: '#2b313a', roughness: 0.88 });
  const mainRoad = new THREE.Mesh(new THREE.PlaneGeometry(72, 5.4), roadMat);
  mainRoad.rotation.x = -Math.PI / 2;
  mainRoad.position.set(-2, 0.03, 16.8);
  mainRoad.receiveShadow = true;
  scene.add(mainRoad);

  const accessRoad = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 65), roadMat);
  accessRoad.rotation.x = -Math.PI / 2;
  accessRoad.position.set(8.0, 0.025, 51.5);
  accessRoad.receiveShadow = true;
  scene.add(accessRoad);

  const laneMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
  for (let lx = -34; lx <= 30; lx += 4.5) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.16), laneMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(lx, 0.04, 16.8);
    scene.add(dash);
  }

  // Painted Yellow Pedestrian Walkways (leading to CR-101, MCC-101, LAB-101)
  const walkwayMat = new THREE.MeshStandardMaterial({ color: '#d9a11b', roughness: 0.72 });
  const walkways = [
    [[-20, 0.035, 11.5], [46, 1.3]],   // Main east-west walkway
    [[16.3, 0.035, 2.0], [1.6, 19.0]], // North-south spur straight into CR-101 door
    [[-12.0, 0.035, -4.5], [1.6, 14.0]], // Spur straight into MCC-101 door
    [[14.0, 0.035, 7.0], [12.0, 1.6]], // Spur straight into LAB-101 door
  ];
  for (const [pos, sz] of walkways) {
    const wk = new THREE.Mesh(new THREE.PlaneGeometry(...sz), walkwayMat);
    wk.rotation.x = -Math.PI / 2;
    wk.position.set(...pos);
    wk.receiveShadow = true;
    scene.add(wk);
  }

  const hazardTex = createHazardStripeTexture();
  const roadStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(66, 0.55),
    new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.6 })
  );
  roadStrip.rotation.x = -Math.PI / 2;
  roadStrip.position.set(-2, 0.038, 13.7);
  scene.add(roadStrip);

  // Perimeter Steel Fence (leaving south access road gate open around x = 4..12)
  function addFenceRun(x1, z1, x2, z2) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(1, Math.round(len / 4.5));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), steelMat);
      post.position.set(x1 + (x2 - x1) * t, 1.1, z1 + (z2 - z1) * t);
      scene.add(post);
    }
    for (const ry of [0.7, 1.8]) {
      scene.add(makePipeSegment([x1, ry, z1], [x2, ry, z2], 0.035, steelMat));
    }
  }
  addFenceRun(-36, -24, 32, -24);
  addFenceRun(-36, -24, -36, 22);
  addFenceRun(32, -24, 32, 22);
  addFenceRun(-36, 22, 4, 22);
  addFenceRun(12, 22, 32, 22);

  // Trees outside the refinery perimeter fence
  const trunkMat = new THREE.MeshLambertMaterial({ color: '#6b4c35' });
  const leafMats = [
    new THREE.MeshLambertMaterial({ color: '#3b6e34' }),
    new THREE.MeshLambertMaterial({ color: '#4c843c' }),
  ];
  const treeCoords = [
    [-44, -20], [-46, -6], [-45, 10], [-43, 24], [-28, 30], [-14, 32],
    [22, 30], [38, 25], [42, 10], [41, -8], [40, -24], [20, -32], [-4, -34], [-28, -32],
  ];
  treeCoords.forEach(([tx, tz], idx) => {
    const tGrp = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.35, 2.8, 7), trunkMat);
    trunk.position.y = 1.4;
    trunk.castShadow = true;
    tGrp.add(trunk);
    const lm = leafMats[idx % 2];
    const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(2.0, 1), lm);
    crown1.position.y = 3.6;
    crown1.castShadow = true;
    const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4, 1), lm);
    crown2.position.set(0.6, 4.7, -0.3);
    crown2.castShadow = true;
    tGrp.add(crown1, crown2);
    tGrp.position.set(tx, 0, tz);
    scene.add(tGrp);
  });

  // Floodlight Poles (emissive lamp heads at dusk/night, zero extra fragment PointLights)
  const lampMaterials = [];
  for (const [px, pz] of [[-26, 13.4], [-4, 13.4], [18, 13.4], [25, -14], [-26, -18]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 11, 8), darkSteelMat);
    pole.position.set(px, 5.5, pz);
    pole.castShadow = true;
    scene.add(pole);
    const lMat = new THREE.MeshStandardMaterial({
      color: '#ffefc4',
      emissive: '#ffd580',
      emissiveIntensity: 0.15,
    });
    lampMaterials.push(lMat);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.22, 0.38), lMat);
    lamp.position.set(px, 11.0, pz);
    scene.add(lamp);
  }

  // Multi-Level Steel Pipe Rack along z = -7.5
  const rackGroup = new THREE.Group();
  for (let x = -20; x <= 12; x += 5.3) {
    for (const zOff of [-1.5, 1.5]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.24, 5.2, 0.24), darkSteelMat);
      col.position.set(x, 2.6, zOff - 7.5);
      col.castShadow = true;
      rackGroup.add(col);
    }
    for (const by of [3.4, 4.6]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 3.4), darkSteelMat);
      beam.position.set(x, by, -7.5);
      rackGroup.add(beam);
    }
  }
  addPipePolyline(rackGroup, [[-20, 4.8, -8.5], [12, 4.8, -8.5]], 0.14, pipeCrudeMat);
  addPipePolyline(rackGroup, [[-20, 4.8, -7.6], [12, 4.8, -7.6]], 0.14, pipeHotMat);
  addPipePolyline(rackGroup, [[-20, 3.6, -8.3], [12, 3.6, -8.3]], 0.13, pipeUtilMat);
  addPipePolyline(rackGroup, [[-20, 3.6, -7.0], [12, 3.6, -7.0]], 0.13, pipeOhMat);
  scene.add(rackGroup);

  const equipGroups = {};
  const labelAnchors = {};
  const enterableRooms = [];

  // 0. T-101A/B Crude Tank Farm (-25.5, 0, 5.0)
  const tankGroup = new THREE.Group();
  const bundWalls = [
    [[-25.5, 0.55, -2.2], [9.4, 1.1, 0.35]],
    [[-25.5, 0.55, 12.2], [9.4, 1.1, 0.35]],
    [[-30.0, 0.55, 5.0], [0.35, 1.1, 14.4]],
    [[-21.0, 0.55, 5.0], [0.35, 1.1, 14.4]],
  ];
  for (const [pos, sz] of bundWalls) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(...sz), concreteMat);
    w.position.set(...pos);
    w.castShadow = true;
    w.receiveShadow = true;
    tankGroup.add(w);
  }
  for (const zPos of [1.6, 8.6]) {
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 6.4, 28), tankWhiteMat);
    shell.position.set(-25.5, 3.2, zPos);
    shell.castShadow = true;
    shell.receiveShadow = true;
    tankGroup.add(shell);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(3.13, 3.13, 0.55, 28), tankStripeMat);
    band.position.set(-25.5, 5.4, zPos);
    tankGroup.add(band);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.15, 0.75, 28), cladMat);
    roof.position.set(-25.5, 6.77, zPos);
    tankGroup.add(roof);

    const ladder = new THREE.Mesh(new THREE.BoxGeometry(0.45, 6.4, 0.16), yellowSafetyMat);
    ladder.position.set(-22.35, 3.2, zPos);
    tankGroup.add(ladder);
  }
  tagEquipment(tankGroup, 'T-101');
  scene.add(tankGroup);
  equipGroups['T-101'] = tankGroup;
  labelAnchors['T-101'] = new THREE.Vector3(-25.5, 8.2, 5.0);

  // 1. P-101A/B Crude Charge Pumps (-16, 0, 7)
  const pumpsGroup = new THREE.Group();
  const pumpPad = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.3, 5.0), concreteMat);
  pumpPad.position.set(-16, 0.15, 7);
  pumpPad.receiveShadow = true;
  pumpsGroup.add(pumpPad);

  const pumpVisuals = {};
  for (const [id, zPos] of [['A', 5.7], ['B', 8.3]]) {
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.5, 16), steelMat);
    motor.rotation.z = Math.PI / 2;
    motor.position.set(-17.3, 0.95, zPos);
    motor.castShadow = true;
    pumpsGroup.add(motor);

    const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.55, 16), darkSteelMat);
    casing.rotation.x = Math.PI / 2;
    casing.position.set(-15.5, 0.95, zPos);
    casing.castShadow = true;
    pumpsGroup.add(casing);

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.16), yellowSafetyMat);
    shaft.position.set(-16.2, 0.95, zPos);
    pumpsGroup.add(shaft);

    const beaconMat = new THREE.MeshBasicMaterial({ color: id === 'A' ? '#22c55e' : '#f59e0b' });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), beaconMat);
    beacon.position.set(-17.3, 1.85, zPos);
    pumpsGroup.add(beacon);

    pumpVisuals[id] = { shaft, beaconMat };
  }
  tagEquipment(pumpsGroup, 'P-101');
  scene.add(pumpsGroup);
  equipGroups['P-101'] = pumpsGroup;
  labelAnchors['P-101'] = new THREE.Vector3(-16.2, 2.8, 7);

  // 2. E-101 Preheat Exchanger Train (-12.5, 0, -1.5)
  const exchGroup = new THREE.Group();
  for (const xPos of [-14.2, -10.8]) {
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 2.0), concreteMat);
    saddle.position.set(xPos, 0.6, -1.5);
    saddle.castShadow = true;
    exchGroup.add(saddle);
  }
  for (const yPos of [1.7, 3.2]) {
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 5.2, 18), cladMat);
    shell.rotation.z = Math.PI / 2;
    shell.position.set(-12.5, yPos, -1.5);
    shell.castShadow = true;
    exchGroup.add(shell);
  }
  tagEquipment(exchGroup, 'E-101');
  scene.add(exchGroup);
  equipGroups['E-101'] = exchGroup;
  labelAnchors['E-101'] = new THREE.Vector3(-12.5, 4.6, -1.5);

  // 3. F-101 Fired Crude Heater (-5, 0, -1.5)
  const furnaceGroup = new THREE.Group();
  const fBase = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.4, 5.6), concreteMat);
  fBase.position.set(-5, 0.2, -1.5);
  fBase.receiveShadow = true;
  furnaceGroup.add(fBase);

  const firebox = new THREE.Mesh(new THREE.BoxGeometry(5.2, 5.6, 4.4), darkSteelMat);
  firebox.position.set(-5, 3.8, -1.5);
  firebox.castShadow = true;
  furnaceGroup.add(firebox);

  for (const dx of [-2.7, 2.7]) {
    for (const dz of [-2.3, 2.3]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 6.8, 0.25), steelMat);
      post.position.set(-5 + dx, 3.4, -1.5 + dz);
      furnaceGroup.add(post);
    }
  }
  furnaceGroup.add(makePipeSegment([-7.6, 0.9, 1.15], [-2.4, 0.9, 1.15], 0.14, yellowSafetyMat));

  const fireboxGlowMat = new THREE.MeshStandardMaterial({
    color: '#ff6a1a',
    emissive: '#ff5500',
    emissiveIntensity: 1.8,
    roughness: 0.3,
  });
  for (const xOff of [-1.2, 0, 1.2]) {
    const port = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.1, 0.12), fireboxGlowMat);
    port.position.set(-5 + xOff, 3.2, 0.72);
    furnaceGroup.add(port);
  }

  const furnaceLight = new THREE.PointLight('#ff6b1a', 5, 15);
  furnaceLight.position.set(-5, 3.2, 1.7);
  furnaceGroup.add(furnaceLight);

  const hood = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2.2, 4), steelMat);
  hood.rotation.y = Math.PI / 4;
  hood.position.set(-5, 7.7, -1.5);
  furnaceGroup.add(hood);

  const flueStack = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 8.5, 16), steelMat);
  flueStack.position.set(-5, 12.2, -1.5);
  flueStack.castShadow = true;
  furnaceGroup.add(flueStack);

  tagEquipment(furnaceGroup, 'F-101');
  scene.add(furnaceGroup);
  equipGroups['F-101'] = furnaceGroup;
  labelAnchors['F-101'] = new THREE.Vector3(-5, 17.2, -1.5);

  // 4. C-101 Atmospheric Distillation Column (4.5, 0, -1.5)
  const colGroup = new THREE.Group();
  const colBase = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.0, 0.6, 24), concreteMat);
  colBase.position.set(4.5, 0.3, -1.5);
  colBase.receiveShadow = true;
  colGroup.add(colBase);

  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.35, 3.2, 24), darkSteelMat);
  skirt.position.set(4.5, 2.2, -1.5);
  skirt.castShadow = true;
  colGroup.add(skirt);

  const lowerShell = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.05, 11.0, 28), cladMat);
  lowerShell.position.set(4.5, 9.3, -1.5);
  lowerShell.castShadow = true;
  colGroup.add(lowerShell);

  const reducer = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 2.05, 1.4, 28), cladMat);
  reducer.position.set(4.5, 15.5, -1.5);
  colGroup.add(reducer);

  const upperShell = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 5.2, 28), cladMat);
  upperShell.position.set(4.5, 18.8, -1.5);
  upperShell.castShadow = true;
  colGroup.add(upperShell);

  const topDome = new THREE.Mesh(new THREE.SphereGeometry(1.55, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), cladMat);
  topDome.position.set(4.5, 21.4, -1.5);
  colGroup.add(topDome);

  const cLadder = new THREE.Mesh(new THREE.BoxGeometry(0.42, 18.0, 0.25), yellowSafetyMat);
  cLadder.position.set(2.38, 11.5, -1.5);
  colGroup.add(cLadder);

  for (const [py, rad] of [[6.0, 2.7], [11.5, 2.7], [16.5, 2.3], [20.5, 2.2]]) {
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.14, 24), darkSteelMat);
    plat.position.set(4.5, py, -1.5);
    colGroup.add(plat);

    const rail = new THREE.Mesh(new THREE.TorusGeometry(rad - 0.06, 0.04, 6, 24), yellowSafetyMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(4.5, py + 0.95, -1.5);
    colGroup.add(rail);
  }

  const colAlarmMat = new THREE.MeshBasicMaterial({
    color: '#ef4444',
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
  });
  const colAlarmRing = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.18, 12, 32), colAlarmMat);
  colAlarmRing.rotation.x = Math.PI / 2;
  colAlarmRing.position.set(4.5, 19.5, -1.5);
  colGroup.add(colAlarmRing);

  tagEquipment(colGroup, 'C-101');
  scene.add(colGroup);
  equipGroups['C-101'] = colGroup;
  labelAnchors['C-101'] = new THREE.Vector3(4.5, 23.8, -1.5);

  // 5. E-102 Overhead Fin-Fan Air Condenser (13, 0, 4.5)
  const condGroup = new THREE.Group();
  for (const dx of [-3.2, 3.2]) {
    for (const dz of [-1.8, 1.8]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 6.0, 0.28), darkSteelMat);
      leg.position.set(13 + dx, 3.0, 4.5 + dz);
      leg.castShadow = true;
      condGroup.add(leg);
    }
  }
  const coolerDeck = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.8, 4.6), steelMat);
  coolerDeck.position.set(13, 6.2, 4.5);
  coolerDeck.castShadow = true;
  condGroup.add(coolerDeck);

  const fanRotors = [];
  for (const xOff of [-2.2, 0, 2.2]) {
    const shroud = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 0.45, 20, 1, true),
      darkSteelMat
    );
    shroud.position.set(13 + xOff, 6.8, 4.5);
    condGroup.add(shroud);

    const rotor = new THREE.Group();
    rotor.position.set(13 + xOff, 6.85, 4.5);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.25, 12), yellowSafetyMat);
    rotor.add(hub);
    for (let b = 0; b < 4; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.04, 0.18), cladMat);
      blade.rotation.y = (b * Math.PI) / 2;
      blade.position.set(Math.cos((b * Math.PI) / 2) * 0.44, 0, -Math.sin((b * Math.PI) / 2) * 0.44);
      rotor.add(blade);
    }
    condGroup.add(rotor);
    fanRotors.push(rotor);
  }
  tagEquipment(condGroup, 'E-102');
  scene.add(condGroup);
  equipGroups['E-102'] = condGroup;
  labelAnchors['E-102'] = new THREE.Vector3(13, 8.6, 4.5);

  // 6. V-101 Overhead Reflux Drum (13, 0, -2.5)
  const drumGroup = new THREE.Group();
  for (const xOff of [-1.8, 1.8]) {
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.8, 1.8), concreteMat);
    saddle.position.set(13 + xOff, 0.9, -2.5);
    saddle.castShadow = true;
    drumGroup.add(saddle);
  }
  const drumShell = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 5.2, 22), cladMat);
  drumShell.rotation.z = Math.PI / 2;
  drumShell.position.set(13, 2.7, -2.5);
  drumShell.castShadow = true;
  drumGroup.add(drumShell);

  const sgFrame = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.6, 0.14), darkSteelMat);
  sgFrame.position.set(13, 2.7, -1.4);
  drumGroup.add(sgFrame);
  const sgFillMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
  const sgFill = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.4, 0.16), sgFillMat);
  sgFill.position.set(13, 2.7, -1.38);
  drumGroup.add(sgFill);

  tagEquipment(drumGroup, 'V-101');
  scene.add(drumGroup);
  equipGroups['V-101'] = drumGroup;
  labelAnchors['V-101'] = new THREE.Vector3(13, 4.6, -2.5);

  // 7. FL-101 Elevated Flare Stack (-22, 0, -15)
  const flareGroup = new THREE.Group();
  const flareBase = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.5, 4.0), concreteMat);
  flareBase.position.set(-22, 0.25, -15);
  flareGroup.add(flareBase);

  const flareRiser = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 25, 14), darkSteelMat);
  flareRiser.position.set(-22, 12.5, -15);
  flareRiser.castShadow = true;
  flareGroup.add(flareRiser);

  for (let i = 0; i < 3; i++) {
    const ang = (i * Math.PI * 2) / 3;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 23, 6), steelMat);
    leg.position.set(-22 + Math.cos(ang) * 1.1, 11.5, -15 + Math.sin(ang) * 1.1);
    flareGroup.add(leg);
  }

  const flareTip = new THREE.Group();
  flareTip.position.set(-22, 25.1, -15);
  const outerFlameMat = new THREE.MeshBasicMaterial({ color: '#ff6d1a', transparent: true, opacity: 0.88 });
  const outerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.2, 12), outerFlameMat);
  outerFlame.position.y = 1.4;
  flareTip.add(outerFlame);

  const innerFlameMat = new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.95 });
  const innerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.9, 10), innerFlameMat);
  innerFlame.position.y = 0.85;
  flareTip.add(innerFlame);

  const flareLight = new THREE.PointLight('#ff7b1c', 4, 34);
  flareLight.position.y = 2.0;
  flareTip.add(flareLight);

  flareGroup.add(flareTip);
  tagEquipment(flareGroup, 'FL-101');
  scene.add(flareGroup);
  equipGroups['FL-101'] = flareGroup;
  labelAnchors['FL-101'] = new THREE.Vector3(-22, 29.0, -15);

  // =========================================================================
  // ENTERABLE ROOM 1: Control Room CR-101 (x: 14.5..23.7, z: -14.0..-7.0)
  // Wide open doorway at x: 15.0..17.6, z = -7.0
  // =========================================================================
  const crGroup = new THREE.Group();
  const crFloor = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 0.1, 7.0),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.55 })
  );
  crFloor.position.set(19.1, 0.05, -10.5);
  crFloor.receiveShadow = true;
  crGroup.add(crFloor);

  // Walls (open doorway x = 15.0..17.6 on south front wall)
  const crBack = new THREE.Mesh(new THREE.BoxGeometry(9.2, 3.8, 0.25), wallExtMat);
  crBack.position.set(19.1, 1.9, -13.9);
  crBack.castShadow = true;
  crGroup.add(crBack);

  const crRight = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.8, 7.0), wallExtMat);
  crRight.position.set(23.6, 1.9, -10.5);
  crRight.castShadow = true;
  crGroup.add(crRight);

  const crLeft = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.8, 7.0), wallExtMat);
  crLeft.position.set(14.6, 1.9, -10.5);
  crLeft.castShadow = true;
  crGroup.add(crLeft);

  const crFrontParapet = new THREE.Mesh(new THREE.BoxGeometry(6.1, 1.05, 0.25), wallExtMat);
  crFrontParapet.position.set(20.65, 0.525, -7.1);
  crGroup.add(crFrontParapet);

  const crGlass = new THREE.Mesh(
    new THREE.BoxGeometry(6.0, 2.7, 0.08),
    new THREE.MeshLambertMaterial({ color: '#bae6fd', transparent: true, opacity: 0.25 })
  );
  crGlass.position.set(20.65, 2.4, -7.1);
  crGroup.add(crGlass);

  // Doorway header & ajar door leaf
  const crHeader = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.9, 0.3), wallExtMat);
  crHeader.position.set(16.1, 3.35, -7.1);
  crGroup.add(crHeader);
  const crDoor = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.6, 1.15), darkSteelMat);
  crDoor.position.set(15.05, 1.35, -7.65);
  crDoor.rotation.y = 0.28;
  crGroup.add(crDoor);

  // Interior marshalling cabinets & wall P&ID board
  const crCab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 0.65), darkSteelMat);
  crCab.position.set(21.8, 1.15, -13.3);
  crGroup.add(crCab);

  const dcsScreenTex = createDcsScreenTexture();
  const dcsScreenMat = new THREE.MeshStandardMaterial({
    map: dcsScreenTex,
    emissive: '#38bdf8',
    emissiveMap: dcsScreenTex,
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });
  const crWallBoard = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.5), dcsScreenMat);
  crWallBoard.position.set(17.8, 2.2, -13.72);
  crGroup.add(crWallBoard);

  const crCeilingStrip = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.08, 0.6),
    new THREE.MeshBasicMaterial({ color: '#e0f2fe' })
  );
  crCeilingStrip.position.set(19.1, 3.72, -10.5);
  crGroup.add(crCeilingStrip);

  // Removable Roof for indoor cutaway
  const crRoofGroup = new THREE.Group();
  const crRoof = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.3, 7.3), roofMat);
  crRoof.position.set(19.1, 3.95, -10.5);
  crRoof.castShadow = true;
  crRoofGroup.add(crRoof);
  const crRoofHvac = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.8, 1.8), steelMat);
  crRoofHvac.position.set(19.6, 4.5, -11.0);
  crRoofGroup.add(crRoofHvac);
  crGroup.add(crRoofGroup);

  tagEquipment(crGroup, 'CR-101');
  scene.add(crGroup);
  equipGroups['CR-101'] = crGroup;
  labelAnchors['CR-101'] = new THREE.Vector3(19.1, 5.4, -10.5);
  enterableRooms.push({
    id: 'CR-101',
    name: 'Control Room (CR-101)',
    bounds: { minX: 14.5, maxX: 23.7, minZ: -14.0, maxZ: -7.0 },
    approachPoint: new THREE.Vector3(16.3, 0, -5.2),
    entryTarget: new THREE.Vector3(17.2, 0, -10.8),
    roof: crRoofGroup,
  });

  // Interior DCS Computer Workstation (DCS-01)
  const dcsGroup = new THREE.Group();
  const desk = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.85, 1.1), darkSteelMat);
  desk.position.set(19.4, 0.48, -9.6);
  desk.castShadow = true;
  dcsGroup.add(desk);

  const chairSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 14), darkSteelMat);
  chairSeat.position.set(19.4, 0.58, -10.75);
  dcsGroup.add(chairSeat);
  const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.72, 0.12), darkSteelMat);
  chairBack.position.set(19.4, 1.0, -11.05);
  dcsGroup.add(chairBack);

  for (const [dx, rotY] of [[-1.05, 0.25], [0, 0], [1.05, -0.25]]) {
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.62, 0.08), darkSteelMat);
    bezel.position.set(19.4 + dx, 1.28, -9.55);
    bezel.rotation.y = rotY;
    dcsGroup.add(bezel);

    const screenBack = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.54), dcsScreenMat);
    screenBack.position.set(19.4 + dx, 1.28, -9.60);
    screenBack.rotation.y = rotY + Math.PI;
    dcsGroup.add(screenBack);

    const screenFront = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.54), dcsScreenMat);
    screenFront.position.set(19.4 + dx, 1.28, -9.50);
    screenFront.rotation.y = rotY;
    dcsGroup.add(screenFront);
  }
  tagEquipment(dcsGroup, 'DCS-01');
  scene.add(dcsGroup);
  equipGroups['DCS-01'] = dcsGroup;
  labelAnchors['DCS-01'] = new THREE.Vector3(19.4, 2.2, -9.5);

  // =========================================================================
  // ENTERABLE ROOM 2: Electrical Substation & MCC Room (MCC-101)
  // Bounds x: -15.5..-8.5, z: -16.8..-11.4 | South doorway x: -13.2..-10.8
  // =========================================================================
  const mccGroup = new THREE.Group();
  const mccFloor = new THREE.Mesh(
    new THREE.BoxGeometry(7.0, 0.1, 5.4),
    new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.65 })
  );
  mccFloor.position.set(-12.0, 0.05, -14.1);
  mccFloor.receiveShadow = true;
  mccGroup.add(mccFloor);

  const mccBack = new THREE.Mesh(new THREE.BoxGeometry(7.0, 3.5, 0.25), wallExtMat);
  mccBack.position.set(-12.0, 1.75, -16.7);
  mccBack.castShadow = true;
  mccGroup.add(mccBack);

  const mccLeft = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.5, 5.4), wallExtMat);
  mccLeft.position.set(-15.4, 1.75, -14.1);
  mccLeft.castShadow = true;
  mccGroup.add(mccLeft);

  const mccRight = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.5, 5.4), wallExtMat);
  mccRight.position.set(-8.6, 1.75, -14.1);
  mccRight.castShadow = true;
  mccGroup.add(mccRight);

  const mccFrontL = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.5, 0.25), wallExtMat);
  mccFrontL.position.set(-14.4, 1.75, -11.5);
  mccGroup.add(mccFrontL);
  const mccFrontR = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.5, 0.25), wallExtMat);
  mccFrontR.position.set(-9.6, 1.75, -11.5);
  mccGroup.add(mccFrontR);
  const mccHeader = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 0.28), yellowSafetyMat);
  mccHeader.position.set(-12.0, 3.05, -11.5);
  mccGroup.add(mccHeader);

  // Switchgear cabinets with live breaker LEDs
  const mccBreakerLeds = {};
  const ledLabels = ['P101A', 'P101B', 'E102', 'MAIN'];
  for (let i = 0; i < 4; i++) {
    const cx = -14.2 + i * 1.45;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.4, 0.8), darkSteelMat);
    cab.position.set(cx, 1.25, -15.9);
    cab.castShadow = true;
    mccGroup.add(cab);

    const ledMat = new THREE.MeshBasicMaterial({ color: '#22c55e' });
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.08), ledMat);
    led.position.set(cx, 2.0, -15.48);
    mccGroup.add(led);
    mccBreakerLeds[ledLabels[i]] = ledMat;
  }

  const mccCeilingStrip = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.08, 0.5),
    new THREE.MeshBasicMaterial({ color: '#fef9c3' })
  );
  mccCeilingStrip.position.set(-12.0, 3.42, -14.1);
  mccGroup.add(mccCeilingStrip);

  const mccRoof = new THREE.Mesh(new THREE.BoxGeometry(7.3, 0.28, 5.7), roofMat);
  mccRoof.position.set(-12.0, 3.64, -14.1);
  mccRoof.castShadow = true;
  mccGroup.add(mccRoof);

  tagEquipment(mccGroup, 'MCC-101');
  scene.add(mccGroup);
  equipGroups['MCC-101'] = mccGroup;
  labelAnchors['MCC-101'] = new THREE.Vector3(-12.0, 4.7, -14.1);
  enterableRooms.push({
    id: 'MCC-101',
    name: 'Electrical Substation (MCC-101)',
    bounds: { minX: -15.5, maxX: -8.5, minZ: -16.8, maxZ: -11.4 },
    approachPoint: new THREE.Vector3(-12.0, 0, -9.8),
    entryTarget: new THREE.Vector3(-12.0, 0, -13.6),
    roof: mccRoof,
  });

  // =========================================================================
  // ENTERABLE ROOM 3: Quality Control Lab & HSE Office (LAB-101)
  // Bounds x: 19.5..26.5, z: 4.2..9.8 | West doorway z: 5.8..8.2
  // =========================================================================
  const labGroup = new THREE.Group();
  const labFloor = new THREE.Mesh(
    new THREE.BoxGeometry(7.0, 0.1, 5.6),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.45 })
  );
  labFloor.position.set(23.0, 0.05, 7.0);
  labFloor.receiveShadow = true;
  labGroup.add(labFloor);

  const labEast = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.5, 5.6), wallExtMat);
  labEast.position.set(26.4, 1.75, 7.0);
  labEast.castShadow = true;
  labGroup.add(labEast);

  const labNorth = new THREE.Mesh(new THREE.BoxGeometry(7.0, 3.5, 0.25), wallExtMat);
  labNorth.position.set(23.0, 1.75, 4.3);
  labNorth.castShadow = true;
  labGroup.add(labNorth);

  const labSouth = new THREE.Mesh(new THREE.BoxGeometry(7.0, 3.5, 0.25), wallExtMat);
  labSouth.position.set(23.0, 1.75, 9.7);
  labSouth.castShadow = true;
  labGroup.add(labSouth);

  const labWestN = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.5, 1.6), wallExtMat);
  labWestN.position.set(19.6, 1.75, 5.0);
  labGroup.add(labWestN);
  const labWestS = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.5, 1.6), wallExtMat);
  labWestS.position.set(19.6, 1.75, 9.0);
  labGroup.add(labWestS);
  const labHeader = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.9, 2.6), greenSafetyMat);
  labHeader.position.set(19.6, 3.05, 7.0);
  labGroup.add(labHeader);

  // Lab Bench + Sample Flasks + Analyzer Monitor + Safety Shower
  const labBench = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.95, 4.0), darkSteelMat);
  labBench.position.set(25.4, 0.52, 7.0);
  labGroup.add(labBench);
  for (const [fz, col] of [[5.8, '#fbbf24'], [6.3, '#f59e0b'], [6.8, '#38bdf8']]) {
    const flask = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.34, 10),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.2 })
    );
    flask.position.set(25.3, 1.16, fz);
    labGroup.add(flask);
  }
  const analyzer = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 0.8), dcsScreenMat);
  analyzer.position.set(25.5, 1.32, 8.1);
  labGroup.add(analyzer);

  // Green Safety Shower outside doorway
  const showerPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.7, 8), greenSafetyMat);
  showerPole.position.set(18.8, 1.35, 9.3);
  labGroup.add(showerPole);

  const labCeilingStrip = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.08, 0.5),
    new THREE.MeshBasicMaterial({ color: '#f0f9ff' })
  );
  labCeilingStrip.position.set(23.0, 3.42, 7.0);
  labGroup.add(labCeilingStrip);

  const labRoof = new THREE.Mesh(new THREE.BoxGeometry(7.3, 0.28, 5.9), roofMat);
  labRoof.position.set(23.0, 3.64, 7.0);
  labRoof.castShadow = true;
  labGroup.add(labRoof);

  tagEquipment(labGroup, 'LAB-101');
  scene.add(labGroup);
  equipGroups['LAB-101'] = labGroup;
  labelAnchors['LAB-101'] = new THREE.Vector3(23.0, 4.7, 7.0);
  enterableRooms.push({
    id: 'LAB-101',
    name: 'QC Lab & HSE Office (LAB-101)',
    bounds: { minX: 19.5, maxX: 26.5, minZ: 4.2, maxZ: 9.8 },
    approachPoint: new THREE.Vector3(18.0, 0, 7.0),
    entryTarget: new THREE.Vector3(22.6, 0, 7.0),
    roof: labRoof,
  });

  // Process Piping Network & Animated Flow Paths
  const pipeNetwork = new THREE.Group();
  const pathTankSuction = [[-22.5, 0.9, 6.8], [-17.8, 0.9, 6.8]];
  const pathCrude = [[-15, 1.2, 6.8], [-15, 2.5, -1.5], [-14.2, 2.5, -1.5]];
  const pathPreheated = [[-10.2, 3.2, -1.5], [-7.5, 3.2, -1.5]];
  const pathTransfer = [[-2.4, 3.8, -1.5], [2.4, 3.8, -1.5]];
  const pathOverhead = [[4.5, 22.0, -1.5], [4.5, 22.8, 4.5], [10.0, 6.8, 4.5]];
  const pathCondensed = [[15.8, 5.8, 4.5], [15.8, 3.6, -2.5], [14.8, 3.6, -2.5]];
  const pathReflux = [[10.8, 2.5, -2.5], [6.5, 2.5, -2.5], [6.5, 17.5, -1.5], [5.9, 17.5, -1.5]];
  const pathFlare = [[4.5, 22.2, -1.5], [4.5, 22.2, -7.5], [-22, 4.5, -7.5], [-22, 4.5, -15]];

  addPipePolyline(pipeNetwork, pathTankSuction, 0.16, pipeCrudeMat);
  addPipePolyline(pipeNetwork, pathCrude, 0.16, pipeCrudeMat);
  addPipePolyline(pipeNetwork, pathPreheated, 0.16, pipeHotMat);
  addPipePolyline(pipeNetwork, pathTransfer, 0.22, pipeHotMat);
  addPipePolyline(pipeNetwork, pathOverhead, 0.24, pipeOhMat);
  addPipePolyline(pipeNetwork, pathCondensed, 0.18, pipeOhMat);
  addPipePolyline(pipeNetwork, pathReflux, 0.15, pipeOhMat);
  addPipePolyline(pipeNetwork, pathFlare, 0.18, pipeFlareMat);
  scene.add(pipeNetwork);

  function buildFlowBeads(points, count, color) {
    const curve = new THREE.CurvePath();
    for (let i = 0; i < points.length - 1; i++) {
      curve.add(new THREE.LineCurve3(new THREE.Vector3(...points[i]), new THREE.Vector3(...points[i + 1])));
    }
    const samples = curve.getPoints(48);
    const beads = [];
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 6), mat);
      scene.add(m);
      beads.push({ mesh: m, t: i / count });
    }
    return { samples, beads, mat };
  }

  const flowGroups = {
    feed: buildFlowBeads(pathTankSuction.concat(pathCrude).concat(pathPreheated.slice(1)), 9, '#38bdf8'),
    hot: buildFlowBeads(pathTransfer, 4, '#fb923c'),
    overhead: buildFlowBeads(pathOverhead.concat(pathCondensed.slice(1)), 9, '#7dd3fc'),
    reflux: buildFlowBeads(pathReflux, 6, '#34d399'),
    flare: buildFlowBeads(pathFlare, 8, '#f87171'),
  };

  // Reusable Articulated 3D Engineer Builder (used for local OP-01 & Co-op teammates)
  const coverallMat = new THREE.MeshStandardMaterial({ color: '#1e3a8a', roughness: 0.65 });
  const vestMat = new THREE.MeshStandardMaterial({ color: '#84cc16', roughness: 0.45 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', emissive: '#64748b', emissiveIntensity: 0.2 });
  const bootMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#e2b18d', roughness: 0.7 });

  function makeLeg(xOff) {
    const hip = new THREE.Group();
    hip.position.set(xOff, 0.78, 0);
    const legMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.66, 0.22), coverallMat);
    legMesh.position.y = -0.34;
    legMesh.castShadow = true;
    hip.add(legMesh);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.3), bootMat);
    boot.position.set(0, -0.71, 0.04);
    boot.castShadow = true;
    hip.add(boot);
    return hip;
  }

  function makeArm(xOff, withTablet) {
    const shoulder = new THREE.Group();
    shoulder.position.set(xOff, 1.36, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.52, 0.16), coverallMat);
    sleeve.position.y = -0.26;
    sleeve.castShadow = true;
    shoulder.add(sleeve);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.12, 0.13), skinMat);
    hand.position.y = -0.55;
    shoulder.add(hand);
    if (withTablet) {
      const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.18), darkSteelMat);
      tablet.position.set(-0.04, -0.54, 0.12);
      shoulder.add(tablet);
    }
    return shoulder;
  }

  function buildEngineerAvatar(helmetHex = '#facc15', ringHex = '#0284c7') {
    const group = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: ringHex,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 28), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.045;
    group.add(ring);

    const engBody = new THREE.Group();
    group.add(engBody);

    const hipL = makeLeg(-0.13);
    const hipR = makeLeg(0.13);
    engBody.add(hipL, hipR);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.28), vestMat);
    torso.position.y = 1.1;
    torso.castShadow = true;
    engBody.add(torso);

    const reflBand = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.3), stripeMat);
    reflBand.position.y = 1.02;
    engBody.add(reflBand);

    const shoulderL = makeArm(-0.34, false);
    const shoulderR = makeArm(0.34, true);
    engBody.add(shoulderL, shoulderR);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, 0.28), skinMat);
    head.position.y = 1.58;
    head.castShadow = true;
    engBody.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.08, 0.06), darkSteelMat);
    visor.position.set(0, 1.61, 0.14);
    engBody.add(visor);

    const helmetMat = new THREE.MeshStandardMaterial({ color: helmetHex, roughness: 0.32, metalness: 0.1 });
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), helmetMat);
    helmet.position.y = 1.68;
    helmet.castShadow = true;
    engBody.add(helmet);

    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 16), helmetMat);
    brim.position.set(0, 1.69, 0.03);
    engBody.add(brim);

    const headlamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.06, 0.05),
      new THREE.MeshBasicMaterial({ color: '#e0f2fe' })
    );
    headlamp.position.set(0, 1.77, 0.19);
    engBody.add(headlamp);

    return { group, engBody, hipL, hipR, shoulderL, shoulderR, ringMat, helmetMat };
  }

  // Local Field Engineer (OP-01)
  const localAvatar = buildEngineerAvatar('#facc15', '#0284c7');
  const engineerGroup = localAvatar.group;
  const { engBody, hipL, hipR, shoulderL, shoulderR, ringMat: engRingMat } = localAvatar;
  engineerGroup.position.set(7.5, 0, 10.5);
  engineerGroup.rotation.y = Math.PI;

  tagEquipment(engineerGroup, 'OP-01');
  scene.add(engineerGroup);
  equipGroups['OP-01'] = engineerGroup;
  labelAnchors['OP-01'] = new THREE.Vector3(7.5, 2.35, 10.5);

  // Co-op Remote Engineers registry
  const remoteAvatars = new Map();
  function syncRemotePlayers(playersList, selfId) {
    const activeIds = new Set();
    for (const p of playersList || []) {
      if (!p || p.playerId === selfId) continue;
      activeIds.add(p.playerId);
      let entry = remoteAvatars.get(p.playerId);
      if (!entry) {
        const av = buildEngineerAvatar(p.color || '#fb923c', p.color || '#fb923c');
        const pose = p.pose || { x: 7.5, z: 10.5, rotY: 3.14, moving: false };
        av.group.position.set(pose.x, 0, pose.z);
        av.group.rotation.y = pose.rotY || 0;
        scene.add(av.group);
        entry = {
          ...av,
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
        entry.targetPos.set(Number(p.pose.x || 7.5), 0, Number(p.pose.z || 10.5));
        entry.targetYaw = Number(p.pose.rotY || 0);
        entry.moving = Boolean(p.pose.moving);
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

  // Per-unit + Per-Wall Colliders (leaving wide doorways open for CR-101, MCC-101, LAB-101!)
  const colliders = [
    { minX: -30.5, maxX: -20.5, minZ: -2.6,  maxZ: 12.6 }, // T-101 bund
    { minX: -19.8, maxX: -12.2, minZ: 4.3,   maxZ: 9.7 },  // P-101 skid
    { minX: -15.4, maxX: -9.6,  minZ: -3.0,  maxZ: 0.0 },  // E-101
    { minX: -8.6,  maxX: -1.4,  minZ: -4.6,  maxZ: 1.6 },  // F-101
    { minX: 1.5,   maxX: 7.5,   minZ: -4.5,  maxZ: 1.5 },  // C-101
    { minX: 9.0,   maxX: 17.0,  minZ: 2.0,   maxZ: 7.0 },  // E-102
    { minX: 10.2,  maxX: 15.8,  minZ: -4.0,  maxZ: -1.0 }, // V-101
    { minX: -24.5, maxX: -19.5, minZ: -17.5, maxZ: -12.5 }, // FL-101

    // CR-101 per-wall colliders (open doorway x: 15.0..17.6, z = -7.1)
    { minX: 14.4, maxX: 23.8, minZ: -14.1, maxZ: -13.6 }, // CR back
    { minX: 23.4, maxX: 23.8, minZ: -14.0, maxZ: -7.0 },  // CR right
    { minX: 14.4, maxX: 14.8, minZ: -14.0, maxZ: -7.0 },  // CR left
    { minX: 17.7, maxX: 23.8, minZ: -7.3,  maxZ: -6.9 },  // CR front-right window
    { minX: 17.5, maxX: 21.3, minZ: -10.2, maxZ: -9.0 },  // CR interior DCS desk

    // MCC-101 per-wall colliders (open doorway x: -13.2..-10.8, z = -11.5)
    { minX: -15.6, maxX: -8.4,  minZ: -16.9, maxZ: -16.4 }, // MCC back
    { minX: -15.6, maxX: -15.2, minZ: -16.8, maxZ: -11.4 }, // MCC left
    { minX: -8.8,  maxX: -8.4,  minZ: -16.8, maxZ: -11.4 }, // MCC right
    { minX: -15.6, maxX: -13.3, minZ: -11.7, maxZ: -11.3 }, // MCC front-left
    { minX: -10.7, maxX: -8.4,  minZ: -11.7, maxZ: -11.3 }, // MCC front-right
    { minX: -14.9, maxX: -9.1,  minZ: -16.4, maxZ: -15.4 }, // MCC switchgear cabinets

    // LAB-101 per-wall colliders (open doorway z: 5.8..8.2, x = 19.6)
    { minX: 26.2, maxX: 26.6, minZ: 4.1,  maxZ: 9.9 },  // LAB east
    { minX: 19.5, maxX: 26.5, minZ: 4.1,  maxZ: 4.5 },  // LAB north
    { minX: 19.5, maxX: 26.5, minZ: 9.5,  maxZ: 9.9 },  // LAB south
    { minX: 19.4, maxX: 19.8, minZ: 4.1,  maxZ: 5.7 },  // LAB west-north
    { minX: 19.4, maxX: 19.8, minZ: 8.3,  maxZ: 9.9 },  // LAB west-south
    { minX: 24.8, maxX: 26.2, minZ: 5.0,  maxZ: 9.0 },  // LAB interior bench
  ];

  function resolveCollisions(pos) {
    const r = 0.48;
    pos.x = THREE.MathUtils.clamp(pos.x, -34.5, 30.5);
    pos.z = THREE.MathUtils.clamp(pos.z, -22.5, 21.0);
    for (const box of colliders) {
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
      sun.position.set(sx, sy, sz);
      sunDisc.position.set(sx * 2.2, Math.sin(ang) * 165, sz * 2.2);
      sunDisc.visible = true;
    } else {
      sun.position.set(-35, 55, 25);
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
  const selectBox = new THREE.BoxHelper(colGroup, 0x38bdf8);
  selectBox.visible = false;
  scene.add(selectBox);
  let selectedId = null;

  // Engineer & Camera Control State (Engineer Mode active by default)
  let engineerMode = true;
  let cameraAnim = null;
  let engYaw = 0.35;
  let engPitch = 0.38;
  let engDist = 11.5;
  let walkCycle = 0;
  let moveTarget = null;
  let moveQueue = [];
  let movementEnabled = true;
  let activeRoom = null;

  const keysDown = new Set();
  let draggingLook = false;
  let lastMouse = { x: 0, y: 0 };

  function snapCameraToEngineer() {
    const lookAt = new THREE.Vector3(engineerGroup.position.x, 1.5, engineerGroup.position.z);
    const offset = new THREE.Vector3(
      Math.sin(engYaw) * Math.cos(engPitch) * engDist,
      Math.sin(engPitch) * engDist,
      Math.cos(engYaw) * Math.cos(engPitch) * engDist
    );
    camera.position.copy(lookAt).add(offset);
    camera.lookAt(lookAt);
  }
  controls.enabled = false;
  snapCameraToEngineer();

  function setPreset(name) {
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
      moveTarget = null;
      moveQueue = [];
      waypointRing.visible = false;
    }
    onEngineerModeChange?.(engineerMode);
    return engineerMode;
  }

  function walkToRoom(roomId) {
    const room = enterableRooms.find((r) => r.id === roomId);
    if (!room) return false;
    setEngineerMode(true);
    const ep = engineerGroup.position;
    const queue = [];

    if (activeRoom && activeRoom.id === room.id) {
      queue.push(room.entryTarget.clone());
    } else {
      if (activeRoom) {
        queue.push(activeRoom.approachPoint.clone());
        if (activeRoom.id === 'MCC-101') {
          queue.push(new THREE.Vector3(-0.2, 0, -9.8), new THREE.Vector3(-0.2, 0, 11.2));
        } else if (activeRoom.id === 'CR-101') {
          queue.push(new THREE.Vector3(18.0, 0, -5.2));
        }
      } else if (ep.z < 10.2) {
        // Route safely south to the main walkway via the closest open N-S corridor
        const corridorX = ep.x < 8 ? -0.2 : 18.0;
        queue.push(new THREE.Vector3(corridorX, 0, Math.min(ep.z, -5.2)));
        queue.push(new THREE.Vector3(corridorX, 0, 11.2));
      }

      if (room.id === 'MCC-101') {
        queue.push(new THREE.Vector3(-0.2, 0, 11.2), new THREE.Vector3(-0.2, 0, -9.8));
      } else if (room.id === 'CR-101') {
        queue.push(new THREE.Vector3(18.0, 0, 11.2), new THREE.Vector3(18.0, 0, -5.2));
      } else if (room.id === 'LAB-101') {
        queue.push(new THREE.Vector3(18.0, 0, 11.2));
      }

      queue.push(room.approachPoint.clone(), room.entryTarget.clone());
    }

    moveTarget = queue.shift();
    moveQueue = queue;
    const finalPt = queue.length > 0 ? queue[queue.length - 1] : moveTarget;
    waypointRing.position.set(finalPt.x, 0.05, finalPt.z);
    waypointRing.visible = true;
    return true;
  }

  function resetEngineerPosition() {
    engineerGroup.position.set(7.5, 0, 10.5);
    engineerGroup.rotation.y = Math.PI;
    moveTarget = null;
    moveQueue = [];
    waypointRing.visible = false;
    engYaw = 0.35;
    engPitch = 0.38;
    engDist = 11.5;
    if (engineerMode) snapCameraToEngineer();
  }

  function focusEquipment(equipId) {
    const group = equipGroups[equipId];
    if (!group) return;
    selectedId = equipId;
    selectBox.setFromObject(group);
    selectBox.visible = true;

    if (equipId === 'OP-01') {
      setEngineerMode(true);
      return;
    }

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

  function getNearbyEquipment() {
    if (activeRoom) {
      return { id: activeRoom.id, dist: 0, inside: true };
    }
    const ep = engineerGroup.position;
    let best = null;
    const checks = [
      { id: 'CR-101',  pos: new THREE.Vector3(16.3, 0, -7.0), radius: 5.0 },
      { id: 'MCC-101', pos: new THREE.Vector3(-12.0, 0, -11.5), radius: 5.0 },
      { id: 'LAB-101', pos: new THREE.Vector3(19.6, 0, 7.0), radius: 5.0 },
      { id: 'P-101',   pos: new THREE.Vector3(-16, 0, 7), radius: 5.8 },
      { id: 'E-101',   pos: new THREE.Vector3(-12.5, 0, -1.5), radius: 5.5 },
      { id: 'F-101',   pos: new THREE.Vector3(-5, 0, -1.5), radius: 6.2 },
      { id: 'C-101',   pos: new THREE.Vector3(4.5, 0, -1.5), radius: 6.2 },
      { id: 'E-102',   pos: new THREE.Vector3(13, 0, 4.5), radius: 6.2 },
      { id: 'V-101',   pos: new THREE.Vector3(13, 0, -2.5), radius: 5.5 },
      { id: 'T-101',   pos: new THREE.Vector3(-23, 0, 5), radius: 7.5 },
      { id: 'FL-101',  pos: new THREE.Vector3(-22, 0, -15), radius: 6.5 },
    ];
    for (const item of checks) {
      const dist = Math.hypot(ep.x - item.pos.x, ep.z - item.pos.z);
      if (dist <= item.radius && (!best || dist < best.dist)) {
        best = { id: item.id, dist, inside: false };
      }
    }
    return best;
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

  function onPointerDown(e) {
    downPos = { x: e.clientX, y: e.clientY };
    lastMouse = { x: e.clientX, y: e.clientY };
    if (engineerMode && e.button === 0) draggingLook = true;
  }

  function onPointerMove(e) {
    if (engineerMode && draggingLook) {
      const dx = e.clientX - lastMouse.x;
      const dy = e.clientY - lastMouse.y;
      lastMouse = { x: e.clientX, y: e.clientY };
      engYaw -= dx * 0.0055;
      engPitch = THREE.MathUtils.clamp(engPitch + dy * 0.0045, 0.12, 1.15);
    }
  }

  function onWheel(e) {
    if (!engineerMode) return;
    engDist = THREE.MathUtils.clamp(engDist + e.deltaY * 0.01, 4.5, 24);
  }

  function onPointerUp(e) {
    draggingLook = false;
    const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    if (moved > 5) return;

    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);

    const hits = raycaster
      .intersectObjects(Object.values(equipGroups), true)
      .filter((h) => isObjectActuallyVisible(h.object));

    if (hits.length > 0) {
      const hitObj = hits[0].object;
      const id = hitObj.userData.equipId;
      // Clicking the floor inside an enterable room walks there instead of treating it as a wall click
      const isRoomFloor =
        (id === 'CR-101' && hitObj === crFloor) ||
        (id === 'MCC-101' && hitObj === mccFloor) ||
        (id === 'LAB-101' && hitObj === labFloor);
      if (isRoomFloor && engineerMode) {
        const pt = hits[0].point.clone();
        pt.y = 0;
        resolveCollisions(pt);
        moveTarget = pt;
        moveQueue = [];
        waypointRing.position.set(pt.x, 0.05, pt.z);
        waypointRing.visible = true;
        return;
      }
      if (id) {
        focusEquipment(id);
        onSelectEquipment?.(id);
        if (id === 'DCS-01') {
          onOpenComputer?.();
        }
        return;
      }
    }

    if (engineerMode) {
      const targetPt = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(groundPlane, targetPt)) {
        resolveCollisions(targetPt);
        moveTarget = targetPt;
        moveQueue = [];
        waypointRing.position.set(targetPt.x, 0.05, targetPt.z);
        waypointRing.visible = true;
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
  renderer.domElement.addEventListener('wheel', onWheel, { passive: true });
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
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
  function update(simState, rawDtReal, elapsed) {
    const dtReal = Math.max(0, Number(rawDtReal) || 0);
    const pv = simState.pvs;
    const eq = simState.equipment;
    const c = simState.controls;

    if (typeof simState.worldTimeHours === 'number') {
      setWorldTimeHours(simState.worldTimeHours);
    }

    // Clouds drift gently
    for (const cl of clouds) {
      cl.group.position.x += dtReal * cl.speed;
      if (cl.group.position.x > 130) cl.group.position.x = -130;
    }

    // 1. Pump beacons & rotating shafts + MCC breaker LEDs
    pumpVisuals.A.beaconMat.color.set(eq.pumpARunning ? '#22c55e' : '#ef4444');
    pumpVisuals.B.beaconMat.color.set(eq.pumpBRunning ? '#22c55e' : '#f59e0b');
    if (eq.pumpARunning) pumpVisuals.A.shaft.rotation.x += dtReal * 12;
    if (eq.pumpBRunning) pumpVisuals.B.shaft.rotation.x += dtReal * 12;

    mccBreakerLeds.P101A.color.set(eq.pumpARunning ? '#22c55e' : '#ef4444');
    mccBreakerLeds.P101B.color.set(eq.pumpBRunning ? '#22c55e' : '#f59e0b');
    mccBreakerLeds.E102.color.set(eq.condenserTripped && !eq.standbyFanReady ? '#ef4444' : '#22c55e');

    // 2. Furnace firebox intensity
    const heatNorm = THREE.MathUtils.clamp((pv.cot - 240) / 170, 0.05, 1.35);
    const overheat = pv.cot >= 385 || pv.tubeSkinTemp >= 475;
    fireboxGlowMat.emissive.set(overheat ? '#ff1e00' : '#ff6a14');
    fireboxGlowMat.emissiveIntensity = eq.esdActive ? 0.15 : 0.7 + heatNorm * 2.1;
    furnaceLight.intensity = eq.esdActive ? 0.3 : 2.5 + heatNorm * 5.0;
    furnaceLight.color.set(overheat ? '#ff2a00' : '#ff7b24');

    // 3. Condenser fan rotation
    const fanSpeed = (pv.fanRpmPct / 100) * 14.0;
    for (const r of fanRotors) r.rotation.y += dtReal * fanSpeed;

    // 4. Column alarm halo
    const colWarning = pv.colPressure >= 1.75 || pv.colDeltaP >= 0.65 || pv.bottomsLevel >= 75 || pv.bottomsLevel <= 25;
    const colCrit = pv.colPressure >= 1.95 || pv.colDeltaP >= 0.78 || pv.bottomsLevel >= 82 || pv.bottomsLevel <= 18;
    if (colWarning) {
      colAlarmMat.color.set(colCrit ? '#ef4444' : '#f59e0b');
      colAlarmMat.opacity = 0.45 + 0.45 * Math.sin(elapsed * 7.5);
    } else {
      colAlarmMat.opacity = 0.0;
    }

    // 5. Reflux drum sight glass
    const drumFrac = THREE.MathUtils.clamp(pv.refluxDrumLevel / 100, 0.05, 1.0);
    sgFill.scale.y = drumFrac;
    sgFill.position.y = 2.0 + 0.7 * drumFrac;
    sgFillMat.color.set(pv.refluxDrumLevel > 80 || pv.refluxDrumLevel < 20 ? '#f59e0b' : '#38bdf8');

    // 6. Dynamic flare flame
    const flareScale = THREE.MathUtils.clamp(0.45 + Math.log1p(pv.flareLoad) * 0.95, 0.4, 3.6);
    const flicker = 0.9 + 0.16 * Math.sin(elapsed * 23) + 0.1 * Math.cos(elapsed * 37);
    flareTip.scale.set(0.7 + flareScale * 0.35, flareScale * flicker, 0.7 + flareScale * 0.35);
    flareLight.intensity = 2.0 + flareScale * 4.5 * flicker;

    // 7. Pipe flow beads
    const feedSpeed = (pv.feedFlow / 120) * 0.25;
    const ohSpeed = ((pv.feedFlow / 120) * (pv.fanRpmPct / 70)) * 0.25;
    const refSpeed = (c.refluxValve / 55) * 0.26;
    const flareSpeed = THREE.MathUtils.clamp((pv.flareLoad - 0.2) * 0.08, 0.0, 0.75);
    const speeds = { feed: feedSpeed, hot: feedSpeed * 1.15, overhead: ohSpeed, reflux: refSpeed, flare: flareSpeed };
    for (const [key, grp] of Object.entries(flowGroups)) {
      const sp = speeds[key];
      const len = grp.samples.length;
      for (const b of grp.beads) {
        b.mesh.visible = sp > 0.015;
        if (b.mesh.visible) {
          b.t = (((b.t + dtReal * sp) % 1) + 1) % 1;
          const idx = Math.floor(b.t * len) % len;
          b.mesh.position.copy(grp.samples[idx]);
        }
      }
    }

    // 8. Engineer WASD / waypoint movement
    let isMoving = false;
    const moveVec = new THREE.Vector3();
    if (engineerMode && movementEnabled) {
      const forward = new THREE.Vector3(-Math.sin(engYaw), 0, -Math.cos(engYaw));
      const right = new THREE.Vector3(Math.cos(engYaw), 0, -Math.sin(engYaw));
      if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) moveVec.add(forward);
      if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) moveVec.sub(forward);
      if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) moveVec.add(right);
      if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) moveVec.sub(right);
    }

    const speed = (keysDown.has('ShiftLeft') || keysDown.has('ShiftRight')) ? 8.0 : 4.5;
    if (moveVec.lengthSq() > 0.001) {
      isMoving = true;
      moveVec.normalize();
      engineerGroup.position.addScaledVector(moveVec, speed * dtReal);
      resolveCollisions(engineerGroup.position);
      const targetYaw = Math.atan2(moveVec.x, moveVec.z);
      let diff = targetYaw - engineerGroup.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      engineerGroup.rotation.y += diff * Math.min(1, dtReal * 12);
    } else if (moveTarget && engineerMode && movementEnabled) {
      const toTarget = new THREE.Vector3(
        moveTarget.x - engineerGroup.position.x,
        0,
        moveTarget.z - engineerGroup.position.z
      );
      const dist = toTarget.length();
      if (dist > 0.3) {
        isMoving = true;
        toTarget.normalize();
        engineerGroup.position.addScaledVector(toTarget, Math.min(dist, 4.5 * dtReal));
        resolveCollisions(engineerGroup.position);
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

    if (isMoving) {
      walkCycle += dtReal * (speed > 6 ? 13 : 9);
      const swing = Math.sin(walkCycle) * 0.55;
      hipL.rotation.x = swing;
      hipR.rotation.x = -swing;
      shoulderL.rotation.x = -swing * 0.7;
      shoulderR.rotation.x = swing * 0.5;
      engBody.position.y = Math.abs(Math.sin(walkCycle)) * 0.05;
    } else {
      hipL.rotation.x *= 0.85;
      hipR.rotation.x *= 0.85;
      shoulderL.rotation.x *= 0.85;
      shoulderR.rotation.x *= 0.85;
      engBody.position.y *= 0.85;
    }

    lastMoving = isMoving;

    // Update remote Co-op teammates' smooth movement & walk cycles
    for (const r of remoteAvatars.values()) {
      r.group.position.lerp(r.targetPos, Math.min(1, dtReal * 10));
      let diff = r.targetYaw - r.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      r.group.rotation.y += diff * Math.min(1, dtReal * 10);
      if (r.moving) {
        r.walkCycle += dtReal * 9.5;
        const swing = Math.sin(r.walkCycle) * 0.55;
        r.hipL.rotation.x = swing;
        r.hipR.rotation.x = -swing;
        r.shoulderL.rotation.x = -swing * 0.7;
        r.shoulderR.rotation.x = swing * 0.5;
        r.engBody.position.y = Math.abs(Math.sin(r.walkCycle)) * 0.05;
      } else {
        r.hipL.rotation.x *= 0.85;
        r.hipR.rotation.x *= 0.85;
        r.shoulderL.rotation.x *= 0.85;
        r.shoulderR.rotation.x *= 0.85;
        r.engBody.position.y *= 0.85;
      }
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

    engRingMat.opacity = engineerMode ? 0.65 + 0.25 * Math.sin(elapsed * 4) : 0.3;
    labelAnchors['OP-01'].set(ep.x, 2.35, ep.z);
    if (waypointRing.visible) {
      const pulse = 0.85 + 0.2 * Math.sin(elapsed * 7);
      waypointRing.scale.set(pulse, pulse, 1);
    }

    // 9. Camera follow (tighter overhead follow when inside a room)
    if (engineerMode) {
      const activeDist = activeRoom ? Math.min(engDist, 7.2) : engDist;
      const activePitch = activeRoom ? Math.max(engPitch, 0.52) : engPitch;
      const lookAt = new THREE.Vector3(ep.x, 1.45, ep.z);
      const offset = new THREE.Vector3(
        Math.sin(engYaw) * Math.cos(activePitch) * activeDist,
        Math.sin(activePitch) * activeDist,
        Math.cos(engYaw) * Math.cos(activePitch) * activeDist
      );
      const desired = lookAt.clone().add(offset);
      camera.position.lerp(desired, Math.min(1, dtReal * 10));
      camera.lookAt(lookAt);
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

    if (selectedId === 'OP-01') {
      selectBox.update();
    }

    shadowAccum += dtReal;
    if (shadowAccum >= 0.08) {
      shadowAccum = 0;
      renderer.shadowMap.needsUpdate = true;
    }

    renderer.render(scene, camera);
  }

  function getProjectedLabels() {
    const w = renderer.domElement.clientWidth;
    const h = renderer.domElement.clientHeight;
    const out = [];
    for (const [id, anchor] of Object.entries(labelAnchors)) {
      const proj = anchor.clone().project(camera);
      const visible = proj.z >= -1 && proj.z <= 1;
      out.push({
        id,
        x: (proj.x * 0.5 + 0.5) * w,
        y: (-proj.y * 0.5 + 0.5) * h,
        visible,
      });
    }
    for (const r of remoteAvatars.values()) {
      const anchor = new THREE.Vector3(r.group.position.x, 2.35, r.group.position.z);
      const proj = anchor.project(camera);
      out.push({
        id: `remote:${r.playerId}`,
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
    setPreset,
    focusEquipment,
    setEngineerMode,
    getEngineerMode: () => engineerMode,
    setMovementEnabled: (flag) => {
      movementEnabled = Boolean(flag);
      if (!movementEnabled) keysDown.clear();
    },
    setTimeOfDay,
    setWorldTimeHours,
    getWorldTimeHours: () => worldTimeHours,
    getTimeOfDay: () => (worldTimeHours >= 19.0 || worldTimeHours <= 5.8 ? 'night' : worldTimeHours >= 16.8 || worldTimeHours <= 7.2 ? 'sunset' : 'day'),
    getActiveRoom: () => activeRoom,
    walkToRoom,
    resetEngineerPosition,
    syncRemotePlayers,
    getNearbyEquipment,
    getEngineerPosition: () => ({ x: engineerGroup.position.x, z: engineerGroup.position.z }),
    getEngineerPose: () => ({
      x: Number(engineerGroup.position.x.toFixed(2)),
      z: Number(engineerGroup.position.z.toFixed(2)),
      rotY: Number(engineerGroup.rotation.y.toFixed(2)),
      moving: lastMoving,
      activeRoom: activeRoom?.id || null,
    }),
    getProjectedLabels,
    dispose,
  };
}
