/**
 * Articulated 3D field engineer (OP-01 and co-op teammates).
 *
 * Human proportions (~1.78 m) built from capsules/spheres with real joints:
 * hips → knees → ankles, shoulders → elbows → wrists, spine and neck.
 * PPE: FR coveralls with reflective bands, hi-vis vest, hard hat with headlamp,
 * safety glasses, gloves, safety boots, radio and gas detector.
 * Forward is +Z, up is +Y.
 */
import * as THREE from 'three';
import { ROLES, SKIN_TONES, HAIR_COLORS, sanitizeLook } from './roles.js';
import { optimize } from './plant.js';

let M = null;
function materials() {
  if (M) return M;
  const std = (color, metalness = 0, roughness = 0.7, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
  M = {
    coverall: std('#1f3a68', 0, 0.78),
    vest: std('#c8f531', 0, 0.55, { emissive: '#4d6b00', emissiveIntensity: 0.18, side: THREE.DoubleSide }),
    reflective: std('#e5e7eb', 0.6, 0.22, { emissive: '#8b95a3', emissiveIntensity: 0.35, side: THREE.DoubleSide }),
    skin: std('#c99a76', 0, 0.62),
    lip: std('#a8695a', 0, 0.6),
    hair: std('#2b1d14', 0, 0.9),
    eyeWhite: std('#f5f5f4', 0, 0.3),
    pupil: std('#1c1917', 0, 0.3),
    glasses: std('#334155', 0.4, 0.08, { transparent: true, opacity: 0.55 }),
    boot: std('#3b2a1c', 0.05, 0.65),
    sole: std('#111111', 0, 0.9),
    glove: std('#d4a22a', 0, 0.75),
    belt: std('#111827', 0.3, 0.5),
    buckle: std('#cbd5e1', 0.9, 0.25),
    radio: std('#111827', 0.3, 0.5),
    detector: std('#facc15', 0.1, 0.5),
    tablet: std('#1f2937', 0.4, 0.4),
    screen: new THREE.MeshStandardMaterial({ color: '#0c4a6e', emissive: '#38bdf8', emissiveIntensity: 0.6 }),
    lamp: new THREE.MeshBasicMaterial({ color: '#e0f2fe' }),
  };
  return M;
}

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}
const capsule = (r, len, mat, x, y, z, seg = 10) => mesh(new THREE.CapsuleGeometry(r, len, 4, seg), mat, x, y, z);
const sphere = (r, mat, x, y, z, seg = 14) => mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg >> 1)), mat, x, y, z);
const matCache = new Map();
function tinted(kind, color) {
  const key = `${kind}|${color}`;
  if (matCache.has(key)) return matCache.get(key);
  let m;
  if (kind === 'vest') m = new THREE.MeshStandardMaterial({ color, roughness: 0.55, emissive: color, emissiveIntensity: 0.12, side: THREE.DoubleSide });
  else if (kind === 'skin') m = new THREE.MeshStandardMaterial({ color, roughness: 0.62 });
  else if (kind === 'hair') m = new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
  else m = new THREE.MeshStandardMaterial({ color, roughness: 0.78 });
  matCache.set(key, m);
  return m;
}
function vestTextMat(color, text) {
  const key = `vtext|${color}|${text}`;
  if (matCache.has(key)) return matCache.get(key);
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = color; ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 54px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // text centred on the back (u = 0.5 faces -Z on a cylinder)
  ctx.fillText(text, 256, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, side: THREE.DoubleSide });
  matCache.set(key, m);
  return m;
}

const band = (r, h, mat, y, sz = 1) => {
  const m = mesh(new THREE.CylinderGeometry(r, r, h, 16, 1, true), mat, 0, y, 0);
  m.scale.z = sz;
  return m;
};

function buildLeg(side, suit) {
  const m = { ...materials(), coverall: suit };
  const hip = new THREE.Group();
  hip.position.set(side * 0.1, 0.95, 0);
  hip.add(capsule(0.085, 0.3, m.coverall, 0, -0.22, 0));
  hip.add(band(0.09, 0.04, m.reflective, -0.34));
  const knee = new THREE.Group();
  knee.position.y = -0.45;
  hip.add(knee);
  knee.add(capsule(0.072, 0.3, m.coverall, 0, -0.2, 0));
  knee.add(band(0.077, 0.035, m.reflective, -0.3));
  const ankle = new THREE.Group();
  ankle.position.y = -0.42;
  knee.add(ankle);
  const boot = capsule(0.062, 0.15, m.boot, 0, -0.035, 0.05);
  boot.rotation.x = Math.PI / 2;
  boot.scale.set(1.05, 1, 0.8);
  ankle.add(boot);
  ankle.add(mesh(new THREE.BoxGeometry(0.13, 0.03, 0.3), m.sole, 0, -0.085, 0.05));
  ankle.add(mesh(new THREE.CylinderGeometry(0.068, 0.07, 0.1, 12), m.boot, 0, 0.02, 0));
  return { hip, knee, ankle };
}

function buildArm(side, extra, suit, glove) {
  const m = { ...materials(), coverall: suit, glove: glove || materials().glove };
  const shoulder = new THREE.Group();
  shoulder.position.set(side * 0.225, 0.43, 0);
  shoulder.rotation.z = side * 0.08;
  shoulder.add(sphere(0.07, m.coverall, 0, -0.01, 0, 12));
  shoulder.add(capsule(0.055, 0.22, m.coverall, 0, -0.15, 0));
  shoulder.add(band(0.059, 0.035, m.reflective, -0.2));
  const elbow = new THREE.Group();
  elbow.position.y = -0.3;
  shoulder.add(elbow);
  elbow.add(capsule(0.048, 0.2, m.coverall, 0, -0.13, 0));
  elbow.add(band(0.05, 0.03, m.reflective, -0.2));
  const wrist = new THREE.Group();
  wrist.position.y = -0.27;
  elbow.add(wrist);
  const palm = sphere(0.045, m.glove, 0, -0.045, 0.005, 12);
  palm.scale.set(0.85, 1.15, 0.6);
  wrist.add(palm);
  const thumb = capsule(0.014, 0.04, m.glove, side * -0.035, -0.03, 0.025, 6);
  thumb.rotation.z = side * 0.6;
  wrist.add(thumb);
  if (extra) extra(wrist);
  return { shoulder, elbow, wrist };
}

/**
 * @param {{ helmetHex?: string, withTablet?: boolean }} opts
 */
export function buildEngineerAvatar({ helmetHex = null, withTablet = true, role = 'field', look = null } = {}) {
  const base = materials();
  const lk = sanitizeLook(look);
  const outfit = (ROLES[role] || ROLES.field).outfit;
  const suit = tinted('suit', outfit.coverall);
  const m = { ...base, coverall: suit, skin: tinted('skin', SKIN_TONES[lk.skin]), hair: tinted('hair', HAIR_COLORS[lk.hairColor]) };
  m.lip = tinted('skin', new THREE.Color(SKIN_TONES[lk.skin]).multiplyScalar(0.78).getStyle());
  m.vest = outfit.vest ? tinted('vest', outfit.vest) : null;
  helmetHex = helmetHex || outfit.helmet;
  const slim = lk.build === 'f';
  const group = new THREE.Group();

  const body = new THREE.Group();
  group.add(body);

  // Pelvis & belt
  const pelvis = capsule(0.13, 0.16, m.coverall, 0, 0.98, 0);
  pelvis.rotation.z = Math.PI / 2;
  pelvis.scale.set(1, 1, 0.78);
  body.add(pelvis);
  const belt = band(0.172, 0.06, m.belt, 1.06, 0.78);
  belt.material = m.belt;
  body.add(belt);
  body.add(mesh(new THREE.BoxGeometry(0.06, 0.045, 0.02), m.buckle, 0, 1.06, 0.137));

  const legL = buildLeg(-1, suit);
  const legR = buildLeg(1, suit);
  if (slim) for (const leg of [legL, legR]) leg.hip.position.x *= 0.92;
  body.add(legL.hip, legR.hip);

  // Spine / torso
  const spine = new THREE.Group();
  spine.position.y = 1.06;
  body.add(spine);
  const chest = capsule(0.165, 0.3, m.coverall, 0, 0.27, 0, 14);
  chest.scale.set(slim ? 1.04 : 1.18, 1, slim ? 0.72 : 0.74);
  spine.add(chest);
  if (m.vest) {
    const vest = mesh(new THREE.CylinderGeometry(0.205, 0.198, 0.38, 22, 1, true), m.vest, 0, 0.25, 0);
    vest.scale.set(slim ? 0.9 : 1, 1, 0.76);
    spine.add(vest);
    for (const y of [0.15, 0.31]) {
      const s = band(0.208, 0.035, m.reflective, y, 0.765);
      s.scale.x = slim ? 0.9 : 1;
      spine.add(s);
    }
    for (const sx of [-0.1, 0.1]) {
      const strap = mesh(new THREE.BoxGeometry(0.05, 0.16, 0.25), m.vest, sx * (slim ? 0.9 : 1), 0.47, 0);
      spine.add(strap);
    }
    if (outfit.vestText) {
      // "SAFETY" printed on the back panel
      const back = mesh(new THREE.CylinderGeometry(0.209, 0.209, 0.11, 22, 1, true, Math.PI - 0.8, 1.6), vestTextMat(outfit.vest, outfit.vestText), 0, 0.235, 0);
      back.scale.set(slim ? 0.9 : 1, 1, 0.77);
      spine.add(back);
    }
  } else {
    // Board operator: shirt collar + ID lanyard instead of a vest
    const collar = mesh(new THREE.TorusGeometry(0.07, 0.018, 6, 16), m.coverall, 0, 0.47, 0.01);
    collar.rotation.x = Math.PI / 2;
    spine.add(collar);
    spine.add(mesh(new THREE.BoxGeometry(0.05, 0.07, 0.01), m.white || base.eyeWhite, 0, 0.3, 0.135));
  }
  const harness = new THREE.Group();
  const webbing = new THREE.MeshStandardMaterial({ color: '#993b22', roughness: 0.88 });
  for (const x of [-0.095, 0.095]) {
    for (const z of [-0.164, 0.164]) {
      harness.add(mesh(new THREE.BoxGeometry(0.036, 0.39, 0.025), webbing, x, 0.27, z));
    }
    harness.add(mesh(new THREE.BoxGeometry(0.04, 0.035, 0.32), webbing, x, 0.46, 0));
  }
  harness.add(mesh(new THREE.BoxGeometry(0.20, 0.036, 0.027), webbing, 0, 0.28, -0.17));
  harness.userData.dynamic = true;
  harness.visible = false;
  spine.add(harness);
  optimize(harness);

  // Radio & gas detector clipped to the vest
  const chestRadio = mesh(new THREE.BoxGeometry(0.05, 0.11, 0.03), m.radio, -0.1, 0.36, 0.145);
  spine.add(chestRadio);
  const chestAntenna = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.08, 6), m.radio, -0.115, 0.45, 0.145);
  spine.add(chestAntenna);
  spine.add(mesh(new THREE.BoxGeometry(0.05, 0.07, 0.025), m.detector, 0.1, 0.36, 0.145));

  // Neck & head
  spine.add(mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.1, 12), m.skin, 0, 0.5, 0));
  const head = new THREE.Group();
  head.position.y = 0.56;
  spine.add(head);
  const skull = sphere(0.108, m.skin, 0, 0.08, 0, 20);
  skull.scale.set(0.9, 1.08, 1.0);
  head.add(skull);
  const jaw = sphere(0.075, m.skin, 0, 0.025, 0.025, 14);
  jaw.scale.set(1, 0.8, 1);
  head.add(jaw);
  for (const s of [-1, 1]) {
    const ear = sphere(0.022, m.skin, s * 0.097, 0.075, -0.005, 8);
    ear.scale.set(0.5, 1, 0.8);
    head.add(ear);
    head.add(sphere(0.014, m.eyeWhite, s * 0.036, 0.09, 0.094, 8));
    head.add(sphere(0.0075, m.pupil, s * 0.036, 0.09, 0.106, 6));
    head.add(mesh(new THREE.BoxGeometry(0.035, 0.008, 0.01), m.hair, s * 0.037, 0.115, 0.1));
    head.add(mesh(new THREE.BoxGeometry(0.006, 0.01, 0.1), m.glasses, s * 0.088, 0.09, 0.05));
  }
  const nose = mesh(new THREE.ConeGeometry(0.016, 0.045, 8), m.skin, 0, 0.068, 0.112);
  nose.rotation.x = Math.PI / 2;
  head.add(nose);
  head.add(mesh(new THREE.BoxGeometry(0.035, 0.008, 0.01), m.lip, 0, 0.035, 0.1));
  head.add(mesh(new THREE.BoxGeometry(0.18, 0.04, 0.012), m.glasses, 0, 0.09, 0.104));
  if (lk.hair !== 'bald') {
    const hair = sphere(0.11, m.hair, 0, 0.09, -0.012, 16);
    hair.scale.set(0.93, 0.9, 1.0);
    head.add(hair);
  }
  if (lk.hair === 'long') {
    const tail = capsule(0.035, 0.16, m.hair, 0, 0.0, -0.11, 8);
    tail.rotation.x = 0.35;
    head.add(tail);
  } else if (lk.hair === 'bun') {
    head.add(sphere(0.045, m.hair, 0, 0.07, -0.115, 10));
  }
  // Hard hat
  const helmetMat = new THREE.MeshStandardMaterial({ color: helmetHex, roughness: 0.32, metalness: 0.05 });
  const dome = mesh(new THREE.SphereGeometry(0.128, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), helmetMat, 0, 0.125, 0);
  dome.scale.y = 0.85;
  head.add(dome);
  const brim = mesh(new THREE.CylinderGeometry(0.145, 0.15, 0.014, 22), helmetMat, 0, 0.128, 0.018);
  brim.scale.z = 1.12;
  head.add(brim);
  head.add(mesh(new THREE.BoxGeometry(0.022, 0.03, 0.22), helmetMat, 0, 0.228, 0));
  head.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 10), m.radio, 0, 0.175, 0.125));
  const lamp = mesh(new THREE.CircleGeometry(0.015, 10), m.lamp, 0, 0.175, 0.141);
  head.add(lamp);

  const earmuffs = new THREE.Group();
  earmuffs.name = 'earmuffs';
  earmuffs.visible = false;
  earmuffs.userData.dynamic = true;
  const cupMat = tinted('earmuff-shell', '#f1ad26');
  for (const side of [-1, 1]) {
    const shell = sphere(0.049, cupMat, side * 0.133, 0.071, -0.009, 12);
    shell.scale.set(0.57, 1.09, 0.82);
    earmuffs.add(shell);
    const seal = sphere(0.048, m.radio, side * 0.112, 0.071, -0.009, 12);
    seal.scale.set(0.29, 1.12, 0.85);
    earmuffs.add(seal);
    const mount = mesh(new THREE.BoxGeometry(0.018, 0.054, 0.032), m.radio, side * 0.142, 0.118, -0.012);
    mount.rotation.z = side * -0.16;
    earmuffs.add(mount);
  }
  head.add(earmuffs);
  optimize(earmuffs);

  // Arms (right hand carries a tablet, left hand gets a radio while talking)
  const handRadio = mesh(new THREE.BoxGeometry(0.045, 0.1, 0.03), m.radio, 0.0, -0.06, 0.04);
  handRadio.visible = false;
  const armL = buildArm(-1, (wrist) => wrist.add(handRadio), suit, role === 'board' ? m.skin : null);
  const tablet = new THREE.Group();
  tablet.userData.dynamic = true;
  if (withTablet) {
    const tab = mesh(new THREE.BoxGeometry(0.15, 0.2, 0.012), m.tablet, -0.02, -0.08, 0.05);
    tab.rotation.set(-0.3, 0.2, 0);
    tab.add(mesh(new THREE.PlaneGeometry(0.13, 0.17), m.screen, 0, 0, 0.007));
    tablet.add(tab);
  }
  const cup = mesh(new THREE.CylinderGeometry(0.047, 0.034, 0.10, 12), m.eyeWhite, 0, -0.05, 0.09);
  const vial = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.105, 10), tinted('sample', '#cc882e'), 0, -0.05, 0.07);
  const bandage = mesh(new THREE.BoxGeometry(0.065, 0.07, 0.02), m.eyeWhite, 0, -0.05, 0.043);
  const carabiner = mesh(new THREE.TorusGeometry(0.033, 0.009, 6, 12), m.buckle, 0, -0.08, 0.045);
  const props = { coffee: cup, sample: vial, firstAid: bandage, clip: carabiner };
  for (const prop of Object.values(props)) {
    prop.visible = false;
    prop.userData.dynamic = true;
  }
  const armR = buildArm(1, (wrist) => wrist.add(tablet, ...Object.values(props)), suit, role === 'board' ? m.skin : null);

  if (slim) {
    armL.shoulder.position.x *= 0.9;
    armR.shoulder.position.x *= 0.9;
  }
  spine.add(armL.shoulder, armR.shoulder);

  const joints = {
    hipL: legL.hip, kneeL: legL.knee, ankleL: legL.ankle,
    hipR: legR.hip, kneeR: legR.knee, ankleR: legR.ankle,
    shoulderL: armL.shoulder, elbowL: armL.elbow,
    shoulderR: armR.shoulder, elbowR: armR.elbow,
    spine, head,
  };
  if (slim) body.scale.setScalar(0.96);

  // Merge the static meshes of each body part (fewer draw calls per character)
  handRadio.userData.dynamic = true;
  chestRadio.userData.dynamic = true;
  const parts = [body, spine, head, legL.hip, legL.knee, legL.ankle, legR.hip, legR.knee, legR.ankle,
    armL.shoulder, armL.elbow, armR.shoulder, armR.elbow];
  for (const part of parts) part.userData.dynamic = true;
  for (const part of parts) optimize(part);

  return {
    group,
    body,
    joints,
    lookKey: `${role}|${JSON.stringify(lk)}|${helmetHex}`,
    helmetMat,
    handRadio,
    chestRadio,
    tablet,
    props,
    harness,
    earmuffs,
    phase: Math.random() * Math.PI * 2,
    idleT: Math.random() * 10,
  };
}

const damp = (cur, target, k) => cur + (target - cur) * k;

// Time-normalized poses. Empty poses blend back to the current idle or walk cycle.
const INTERACTIONS = Object.freeze({
  button: [0.72, [[0.42, { shoulderR: -1.55, elbowR: -0.28, spineX: 0.12 }],
    [0.58, { shoulderR: -1.67, elbowR: -0.13, spineX: 0.16 }]]],
  breaker: [0.90, [[0.38, { shoulderR: -1.81, elbowR: -0.35, spineX: 0.12 }],
    [0.62, { shoulderR: -1.27, elbowR: -0.52, spineX: 0.16 }]]],
  valve: [1.65, [[0.22, { shoulderL: -1.56, shoulderR: -1.2, elbowL: -0.45, elbowR: -0.75, spineY: -0.15 }],
    [0.43, { shoulderL: -1.18, shoulderR: -1.61, elbowL: -0.8, elbowR: -0.4, spineY: 0.16 }],
    [0.65, { shoulderL: -1.65, shoulderR: -1.2, elbowL: -0.42, elbowR: -0.74, spineY: -0.15 }],
    [0.81, { shoulderL: -1.2, shoulderR: -1.6, elbowL: -0.76, elbowR: -0.45, spineY: 0.13 }]]],
  sample: [1.55, [[0.27, { shoulderR: -1.5, elbowR: -0.52, spineX: 0.24, headX: 0.22 }],
    [0.55, { shoulderR: -0.86, elbowR: -1.65, shoulderL: -1, elbowL: -1.25, headX: 0.28 }],
    [0.79, { shoulderR: -1.48, elbowR: -0.45, spineX: 0.2 }]]],
  coffee: [1.85, [[0.24, { shoulderR: -1.52, elbowR: -0.55, spineX: 0.13 }],
    [0.46, { shoulderR: -0.45, shoulderRZ: -0.46, elbowR: -2.24, headX: -0.12 }],
    [0.69, { shoulderR: -0.51, shoulderRZ: -0.46, elbowR: -2.20, headX: -0.1 }],
    [0.85, { shoulderR: -0.75, elbowR: -1.14 }]]],
  harness: [1.40, [[0.28, { shoulderL: -0.6, shoulderR: -0.6, elbowL: -2, elbowR: -2, headX: 0.2 }],
    [0.65, { shoulderL: -0.9, shoulderR: -0.87, elbowL: -1.45, elbowR: -1.42, headX: 0.34 }]]],
  earmuffs: [0.9, [[0.36, { shoulderL: -1.42, shoulderR: -1.42, elbowL: -2.45, elbowR: -2.45, shoulderLZ: 0.25, shoulderRZ: -0.25 }],
    [0.68, { shoulderL: -1.55, shoulderR: -1.55, elbowL: -2.53, elbowR: -2.53, shoulderLZ: 0.29, shoulderRZ: -0.29 }]]],
  clip: [0.94, [[0.32, { shoulderR: -0.65, elbowR: -1.65, headX: 0.22 }],
    [0.63, { shoulderR: -1.65, elbowR: -0.46, spineX: 0.12 }]]],
  firstAid: [1.68, [[0.28, { shoulderL: -1.2, elbowL: -1.3, shoulderR: -1, elbowR: -1.7, shoulderRZ: -0.44, headX: 0.3 }],
    [0.57, { shoulderL: -1.15, elbowL: -1.42, shoulderR: -1.04, elbowR: -1.52, shoulderRZ: -0.5, headX: 0.3 }],
    [0.79, { shoulderL: -1.22, elbowL: -1.36, shoulderR: -0.94, elbowR: -1.72, shoulderRZ: -0.42, headX: 0.26 }]]],
  inspect: [1.05, [[0.36, { shoulderR: -0.66, elbowR: -1.44, spineX: 0.13, headX: 0.23 }],
    [0.72, { shoulderR: -0.75, elbowR: -1.4, spineX: 0.12, headX: 0.12 }]]],
  terminal: [0.84, [[0.38, { shoulderR: -1.32, shoulderL: -1.1, elbowR: -0.5, elbowL: -0.6, headX: 0.18 }],
    [0.68, { shoulderR: -1.41, shoulderL: -1.19, elbowR: -0.39, elbowL: -0.55, headX: 0.2 }]]],
  recoil: [0.55, [[0.18, { shoulderL: -1.21, shoulderR: -1.1, elbowL: -1.8, elbowR: -1.9, spineX: -0.24, headX: -0.15 }],
    [0.53, { shoulderL: -0.62, shoulderR: -0.7, elbowL: -1.55, elbowR: -1.5, spineX: -0.17 }]]],
  safety: [1.10, [[0.35, { shoulderR: -1.45, elbowR: -0.77, headY: 0.17 }],
    [0.69, { shoulderR: -1.5, elbowR: -0.35, headY: 0.17 }]]],
  punch: [0.58, [[0.28, { shoulderR: 0.28, elbowR: -1.95, shoulderL: -0.65, elbowL: -1.5, spineY: 0.24 }],
    [0.48, { shoulderR: -1.42, elbowR: -0.07, shoulderL: -0.65, elbowL: -1.5, spineY: -0.24, shoulderRZ: -0.12 }],
    [0.60, { shoulderR: -1.38, elbowR: -0.12, shoulderL: -0.62, elbowL: -1.4, spineY: -0.22, shoulderRZ: -0.12 }],
    [0.83, { shoulderR: -0.68, elbowR: -1.48, shoulderL: -0.46, elbowL: -1.2, spineY: -0.05 }]]],
});

const NEUTRAL = {};
export function interactionDuration(name) {
  return Object.hasOwn(INTERACTIONS, name) ? INTERACTIONS[name][0] : 0;
}

function applyInteraction(pose, name, progress) {
  const frames = INTERACTIONS[name][1];
  let beforeTime = 0;
  let before = NEUTRAL;
  let afterTime = 1;
  let after = NEUTRAL;
  for (const [time, frame] of frames) {
    if (progress <= time) { afterTime = time; after = frame; break; }
    beforeTime = time;
    before = frame;
  }
  const t = (progress - beforeTime) / (afterTime - beforeTime);
  const eased = t * t * (3 - 2 * t);
  for (const joint in pose) {
    pose[joint] = damp(before[joint] ?? pose[joint], after[joint] ?? pose[joint], eased);
  }
}

/**
 * Procedural walk / run / idle / talk-on-radio animation.
 * @param {*} av avatar from buildEngineerAvatar
 * @param {{ moving: boolean, running?: boolean, talking?: boolean, dt: number }} st
 */
export function animateAvatar(av, { moving, running = false, talking = false, climbing = false, interaction = null, downed = false, carried = false, carrying = false, seated = false, sleeping = false, crouched = false, firstPerson = false, narrowView = false, tabletStowed = false, dt }) {
  const j = av.joints;
  const k = Math.min(1, dt * 12);
  av.idleT += dt;
  if (moving) av.phase += dt * (crouched ? 5.6 : running ? 10.5 : 7.2);
  const s = Math.sin(av.phase);
  const c = Math.cos(av.phase);
  const amp = moving ? (running ? 0.75 : 0.5) : 0;

  const t = {
    hipL: s * amp, hipR: -s * amp,
    kneeL: moving ? 0.08 + Math.max(0, -c) * (running ? 1.3 : 0.85) : 0.04,
    kneeR: moving ? 0.08 + Math.max(0, c) * (running ? 1.3 : 0.85) : 0.04,
    shoulderL: -s * amp * 0.85, shoulderR: s * amp * 0.85,
    elbowL: moving ? -(running ? 1.25 : 0.35) - Math.max(0, s) * 0.3 : -0.18,
    elbowR: moving ? -(running ? 1.25 : 0.55) - Math.max(0, -s) * 0.3 : -0.5,
    spineX: moving ? (running ? 0.16 : 0.05) : 0.015 * Math.sin(av.idleT * 1.7),
    spineY: moving ? s * 0.09 : 0.04 * Math.sin(av.idleT * 0.4),
    headY: moving ? -s * 0.05 : 0.25 * Math.sin(av.idleT * 0.35),
    bob: moving ? Math.abs(c) * (running ? 0.06 : 0.035) - 0.015 : 0.006 * Math.sin(av.idleT * 1.7),
    shoulderLZ: -0.08, shoulderRZ: 0.08, shoulderLY: 0, shoulderRY: 0, headX: 0, bodyRoll: 0, bodyZ: 0,
  };
  const action = !climbing && !downed && !seated && !carrying && interaction && interactionDuration(interaction.name) ? interaction.name : '';
  if (downed) {
    t.bodyRoll = -Math.PI / 2;
    t.bob = carried ? 1.42 : 0.22;
    t.bodyZ = carried ? -0.24 : 0;
    t.shoulderLZ = -0.22; t.shoulderRZ = 0.22;
    t.elbowL = -0.32; t.elbowR = -0.32;
  } else if (sleeping) {
    t.bodyRoll = -Math.PI / 2;
    t.bob = 0.14 + Math.sin(av.idleT * 1.7) * 0.008;
    t.elbowL = t.elbowR = -0.24;
    t.headY = 0;
  } else if (seated) {
    t.hipL = t.hipR = -Math.PI / 2;
    t.kneeL = t.kneeR = Math.PI / 2;
    t.elbowL = t.elbowR = -0.7;
    t.bob = -0.48;
    t.spineX = 0;
  } else if (climbing) {
    // Hands and feet alternate on the ladder rungs
    if (moving) av.phase += dt * 4.5;
    const cl = Math.sin(av.phase);
    t.shoulderL = -2.5 + cl * 0.35; t.shoulderR = -2.5 - cl * 0.35;
    t.elbowL = -0.5; t.elbowR = -0.5; t.shoulderLZ = -0.08;
    t.hipL = -0.55 - Math.max(0, cl) * 0.6; t.hipR = -0.55 - Math.max(0, -cl) * 0.6;
    t.kneeL = 0.9 + Math.max(0, cl) * 0.6; t.kneeR = 0.9 + Math.max(0, -cl) * 0.6;
    t.spineX = 0.08; t.spineY = 0; t.headY = 0; t.bob = 0;
  } else if (carrying) {
    t.shoulderL = -1.12; t.shoulderR = -1.25;
    t.elbowL = -1.32; t.elbowR = -1.19;
    t.spineX = 0.1;
  } else {
    if (crouched) {
      const stride = moving ? s * 0.22 : 0;
      t.hipL = -1.05 + stride; t.hipR = -1.05 - stride;
      t.kneeL = 2.1 - stride; t.kneeR = 2.1 + stride;
      t.spineX = 0.38;
      t.bob = -0.42 + (moving ? Math.abs(c) * 0.018 : 0);
    }
    if (firstPerson && !tabletStowed) {
      const sway = moving ? s * 0.10 : 0;
      t.shoulderL = -1.10 - sway;
      t.elbowL = -1.30;
      t.shoulderLY = narrowView ? 0.42 : 0.16;
      t.shoulderR = -1.16 + sway;
      t.elbowR = -1.35;
      t.shoulderRY = narrowView ? -0.57 : -0.32;
    }
    if (action) {
      applyInteraction(t, action, THREE.MathUtils.clamp(interaction.progress, 0, 1));
    } else if (talking) {
      // Bring the radio up to the mouth with the left hand
      t.shoulderL = -0.55;
      t.shoulderLZ = 0.35;
      t.elbowL = -2.25;
      t.headY = 0.12;
    }
  }

  j.hipL.rotation.x = damp(j.hipL.rotation.x, t.hipL, k);
  j.hipR.rotation.x = damp(j.hipR.rotation.x, t.hipR, k);
  j.kneeL.rotation.x = damp(j.kneeL.rotation.x, t.kneeL, k);
  j.kneeR.rotation.x = damp(j.kneeR.rotation.x, t.kneeR, k);
  j.ankleL.rotation.x = -(j.hipL.rotation.x * 0.25) - j.kneeL.rotation.x * 0.3;
  j.ankleR.rotation.x = -(j.hipR.rotation.x * 0.25) - j.kneeR.rotation.x * 0.3;
  j.shoulderL.rotation.x = damp(j.shoulderL.rotation.x, t.shoulderL, k);
  j.shoulderL.rotation.y = damp(j.shoulderL.rotation.y, t.shoulderLY, k);
  j.shoulderL.rotation.z = damp(j.shoulderL.rotation.z, t.shoulderLZ, k);
  const punchBlend = action === 'punch' ? Math.min(1, dt * 30) : k;
  j.shoulderR.rotation.x = damp(j.shoulderR.rotation.x, t.shoulderR, punchBlend);
  j.shoulderR.rotation.y = damp(j.shoulderR.rotation.y, t.shoulderRY, punchBlend);
  j.shoulderR.rotation.z = damp(j.shoulderR.rotation.z, t.shoulderRZ, punchBlend);
  j.elbowL.rotation.x = damp(j.elbowL.rotation.x, t.elbowL, k);
  j.elbowR.rotation.x = damp(j.elbowR.rotation.x, t.elbowR, punchBlend);
  j.spine.rotation.x = damp(j.spine.rotation.x, t.spineX, k);
  j.spine.rotation.y = damp(j.spine.rotation.y, t.spineY, k);
  j.head.rotation.y = damp(j.head.rotation.y, t.headY, k * 0.5);
  j.head.rotation.x = damp(j.head.rotation.x, t.headX, k);
  av.body.position.y = damp(av.body.position.y, t.bob, k);
  av.body.position.z = damp(av.body.position.z, t.bodyZ, k);
  av.body.rotation.z = damp(av.body.rotation.z, t.bodyRoll, k);
  const holdsRadio = talking && !action && !climbing && !downed && !carrying;
  av.handRadio.visible = holdsRadio;
  av.chestRadio.visible = !holdsRadio;
  av.tablet.visible = !tabletStowed && !climbing && !downed && !carrying && !sleeping && (!action || action === 'inspect');
  for (const [name, prop] of Object.entries(av.props)) {
    prop.visible = action === name && interaction.progress >= 0.22 && interaction.progress <= 0.85;
  }
}
