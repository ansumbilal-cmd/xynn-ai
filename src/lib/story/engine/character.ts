// Stylized 3D cartoon characters built from the saved identity (same look in every scene), with a
// procedural skeleton of joint groups, or an imported GLB/GLTF driven by its own AnimationMixer.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Action, Character, Expression } from "../types";
import { mat, rep, textures } from "./materials";

export interface PoseState {
  action: Action;
  expression: Expression;
  /** Seconds since the scene started (deterministic: scrubbing gives the same pose). */
  t: number;
  /** 0..1 mouth opening from the dialogue track. */
  talk: number;
  /** Ground speed in m/s (drives the step cycle). */
  speed: number;
}

export interface Rig {
  root: THREE.Group;
  height: number;
  kind: "procedural" | "glb";
  /** Head world position helper for close-ups. */
  head: THREE.Object3D;
  pose(s: PoseState): void;
  /** Names of animations a GLB carries (empty for procedural rigs). */
  clips: string[];
  dispose(): void;
}

const AGE_SCALE = { child: 0.62, teen: 0.86, adult: 1, elder: 0.95 } as const;
const BUILD_W = { slim: 0.86, normal: 1, chubby: 1.28 } as const;

function capsule(r: number, len: number, m: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 14), m);
  mesh.position.y = -(len / 2 + r * 0.6);
  mesh.castShadow = true;
  return mesh;
}
function sphere(r: number, m: THREE.Material, seg = 20): THREE.Mesh {
  const s = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), m);
  s.castShadow = true;
  return s;
}
function box(w: number, h: number, d: number, m: THREE.Material): THREE.Mesh {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.castShadow = true;
  return b;
}

const SLEEVE_LONG = new Set(["kemeja", "koko", "kebaya", "jaket", "batik"]);

export function buildCharacter(c: Character): Rig {
  const s = AGE_SCALE[c.age] ?? 1;
  const w = BUILD_W[c.build] ?? 1;
  const skin = mat(c.skin, { rough: 0.6 });
  const topColor = c.outfit === "koko" || c.outfit === "seragam" ? "#f4f4f0" : c.top;
  const top =
    c.outfit === "batik"
      ? mat("#fff", { map: textures.batik(c.top), rough: 0.85 })
      : mat(topColor, { rough: 0.85 });
  const bottom =
    c.outfit === "koko"
      ? mat("#fff", { map: textures.plaid(c.bottom), rough: 0.9 })
      : mat(c.bottom, { rough: 0.9 });
  const hair = mat(c.hair, { rough: 0.7 });
  const dark = mat("#1a1412", { rough: 0.5 });
  const white = mat("#fbfbf8", { rough: 0.3 });

  const root = new THREE.Group();
  root.name = c.name;
  const body = new THREE.Group();
  root.add(body);
  const legH = 0.74 * s;
  const hips = new THREE.Group();
  hips.position.y = legH;
  body.add(hips);

  // Torso
  const spine = new THREE.Group();
  hips.add(spine);
  const torsoR = 0.2 * w * s;
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(torsoR, 0.32 * s, 6, 16), top);
  torso.scale.set(1, 1, 0.78);
  torso.position.y = 0.3 * s;
  torso.castShadow = true;
  spine.add(torso);
  const pelvis = sphere(torsoR * 0.95, bottom);
  pelvis.scale.set(1, 0.55, 0.8);
  pelvis.position.y = 0.02;
  hips.add(pelvis);
  if (c.outfit === "kemeja" || c.outfit === "seragam" || c.outfit === "batik") {
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.075 * s, 0.022 * s, 8, 16),
      mat(topColor),
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.6 * s;
    spine.add(collar);
    for (let i = 0; i < 3; i++) {
      const b = sphere(0.012 * s, dark, 8);
      b.position.set(0, 0.48 * s - i * 0.11 * s, torsoR * 0.8);
      spine.add(b);
    }
  }
  if (c.outfit === "jaket") {
    const zip = box(0.015 * s, 0.42 * s, 0.01, mat("#c9c9c9", { metal: 0.6, rough: 0.3 }));
    zip.position.set(0, 0.3 * s, torsoR * 0.8);
    spine.add(zip);
  }
  if (c.outfit === "seragam") {
    const tie = box(0.04 * s, 0.18 * s, 0.01, mat(c.bottom));
    tie.position.set(0, 0.47 * s, torsoR * 0.8);
    spine.add(tie);
  }

  // Head (big, stylized)
  const neck = new THREE.Group();
  neck.position.y = 0.6 * s;
  spine.add(neck);
  const neckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05 * s, 0.06 * s, 0.1 * s, 10),
    skin,
  );
  neckMesh.position.y = 0.03 * s;
  neck.add(neckMesh);
  const head = new THREE.Group();
  const HR = 0.2 * (0.72 + 0.28 * s) * (c.age === "child" ? 1.15 : 1);
  head.position.y = HR + 0.04 * s;
  neck.add(head);
  const skull = sphere(HR, skin, 28);
  skull.scale.set(1, 1.04, 0.96);
  head.add(skull);
  const jaw = sphere(HR * 0.82, skin, 20);
  jaw.scale.set(1, 0.7, 0.9);
  jaw.position.set(0, -HR * 0.35, HR * 0.06);
  head.add(jaw);
  for (const sx of [-1, 1]) {
    const ear = sphere(HR * 0.2, skin, 10);
    ear.scale.set(0.5, 1, 0.7);
    ear.position.set(sx * HR * 0.98, -HR * 0.05, 0);
    head.add(ear);
  }
  const nose = sphere(HR * 0.13, mat(c.skin, { rough: 0.55 }), 12);
  nose.scale.set(1, 0.9, 1.1);
  nose.position.set(0, -HR * 0.12, HR * 0.95);
  head.add(nose);

  // Eyes, brows, mouth: the expression system
  const eyes: THREE.Group[] = [];
  const pupils: THREE.Mesh[] = [];
  const brows: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(sx * HR * 0.38, HR * 0.1, HR * 0.82);
    const ball = sphere(HR * 0.2, white, 16);
    ball.scale.set(1, 1.15, 0.6);
    eye.add(ball);
    const pupil = sphere(HR * 0.115, dark, 12);
    pupil.position.z = HR * 0.1;
    pupil.scale.set(1, 1.15, 0.6);
    eye.add(pupil);
    const glint = sphere(HR * 0.035, white, 6);
    glint.position.set(HR * 0.04, HR * 0.05, HR * 0.17);
    eye.add(glint);
    head.add(eye);
    eyes.push(eye);
    pupils.push(pupil);
    const brow = box(
      HR * 0.36,
      HR * 0.07,
      HR * 0.08,
      mat(c.hair === "#8c8a86" ? "#6b6965" : "#1f1915"),
    );
    brow.position.set(sx * HR * 0.38, HR * 0.4, HR * 0.86);
    head.add(brow);
    brows.push(brow);
  }
  const mouth = new THREE.Group();
  mouth.position.set(0, -HR * 0.42, HR * 0.84);
  head.add(mouth);
  const lip = mat("#7a2e2a", { rough: 0.5 });
  const smile = new THREE.Mesh(new THREE.TorusGeometry(HR * 0.2, HR * 0.035, 6, 16, Math.PI), lip);
  smile.rotation.z = Math.PI;
  smile.position.y = HR * 0.12;
  const frown = new THREE.Mesh(new THREE.TorusGeometry(HR * 0.17, HR * 0.035, 6, 16, Math.PI), lip);
  frown.position.y = -HR * 0.1;
  const flat = box(HR * 0.3, HR * 0.05, HR * 0.04, lip);
  const open = sphere(HR * 0.16, mat("#4a1414", { rough: 0.6 }), 14);
  open.scale.set(1, 0.7, 0.35);
  const smirk = new THREE.Mesh(
    new THREE.TorusGeometry(HR * 0.16, HR * 0.035, 6, 12, Math.PI * 0.7),
    lip,
  );
  smirk.rotation.z = Math.PI * 1.15;
  smirk.position.set(HR * 0.05, HR * 0.09, 0);
  mouth.add(smile, frown, flat, open, smirk);
  if (c.mustache) {
    const m = box(HR * 0.42, HR * 0.08, HR * 0.08, hair);
    m.position.set(0, -HR * 0.28, HR * 0.9);
    m.rotation.x = -0.2;
    head.add(m);
  }
  if (c.glasses) {
    const frame = mat("#222", { rough: 0.3, metal: 0.5 });
    for (const sx of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(HR * 0.22, HR * 0.025, 6, 20), frame);
      ring.position.set(sx * HR * 0.38, HR * 0.1, HR * 0.98);
      head.add(ring);
    }
    const bridge = box(HR * 0.3, HR * 0.03, HR * 0.03, frame);
    bridge.position.set(0, HR * 0.14, HR * 1.0);
    head.add(bridge);
  }

  // Hair and headwear
  const covered = c.headwear === "kerudung";
  if (!covered) {
    if (c.hairStyle !== "bald") {
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(HR * 1.06, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
        hair,
      );
      cap.rotation.x = -0.32;
      cap.position.set(0, HR * 0.06, -HR * 0.05);
      cap.castShadow = true;
      head.add(cap);
      const back = sphere(HR * 1.0, hair, 20);
      back.scale.set(1, 0.8, 0.8);
      back.position.set(0, 0, -HR * 0.22);
      head.add(back);
    } else {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(HR * 0.92, HR * 0.1, 8, 24, Math.PI * 1.2),
        hair,
      );
      ring.rotation.set(Math.PI / 2, 0, Math.PI * 0.9);
      ring.position.y = -HR * 0.05;
      head.add(ring);
    }
    if (c.hairStyle === "long") {
      const fall = new THREE.Mesh(new THREE.CapsuleGeometry(HR * 0.8, HR * 1.2, 6, 14), hair);
      fall.scale.set(1.15, 1, 0.45);
      fall.position.set(0, -HR * 0.9, -HR * 0.55);
      fall.castShadow = true;
      head.add(fall);
    }
    if (c.hairStyle === "bun") {
      const bun = sphere(HR * 0.42, hair, 14);
      bun.position.set(0, HR * 0.55, -HR * 0.85);
      head.add(bun);
    }
    if (c.hairStyle === "spiky")
      for (let i = 0; i < 7; i++) {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(HR * 0.18, HR * 0.5, 6), hair);
        const a = (i / 6 - 0.5) * 1.8;
        sp.position.set(Math.sin(a) * HR * 0.6, HR * 0.95, Math.cos(a) * HR * 0.2 - HR * 0.1);
        sp.rotation.set(-0.3, 0, -a * 0.5);
        head.add(sp);
      }
  }
  if (c.headwear === "peci") {
    const peci = new THREE.Mesh(
      new THREE.CylinderGeometry(HR * 0.88, HR * 0.95, HR * 0.55, 20),
      mat("#15151a", { rough: 0.9 }),
    );
    peci.position.set(0, HR * 0.78, -HR * 0.08);
    peci.rotation.x = -0.15;
    peci.castShadow = true;
    head.add(peci);
  } else if (c.headwear === "kerudung") {
    const hood = new THREE.Mesh(
      new THREE.SphereGeometry(
        HR * 1.13,
        26,
        16,
        Math.PI / 2 + 0.95,
        Math.PI * 2 - 1.9,
        0,
        Math.PI * 0.8,
      ),
      mat(c.top, { rough: 0.9, side: THREE.DoubleSide }),
    );
    hood.position.y = HR * 0.04;
    hood.castShadow = true;
    head.add(hood);
    const drape = new THREE.Mesh(
      new THREE.CylinderGeometry(HR * 1.0, torsoR * 1.5, HR * 1.2, 22, 1, true),
      mat(c.top, { rough: 0.9, side: THREE.DoubleSide }),
    );
    drape.position.y = -HR * 1.0;
    drape.castShadow = true;
    head.add(drape);
  } else if (c.headwear === "topi") {
    const capM = mat(c.bottom === "#3b3b46" ? "#c0392b" : c.bottom, { rough: 0.8 });
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(HR * 1.08, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
      capM,
    );
    dome.position.y = HR * 0.12;
    head.add(dome);
    const brim = box(HR * 1.3, HR * 0.06, HR * 0.9, capM);
    brim.position.set(0, HR * 0.42, HR * 0.95);
    head.add(brim);
  } else if (c.headwear === "caping") {
    const caping = new THREE.Mesh(
      new THREE.ConeGeometry(HR * 2.6, HR * 0.9, 24, 1, true),
      mat("#d8b878", { rough: 1, side: THREE.DoubleSide, map: rep(textures.wood(), 4) }),
    );
    caping.position.y = HR * 1.05;
    caping.castShadow = true;
    head.add(caping);
  }

  // Arms (shoulder → elbow → hand)
  const arms: { shoulder: THREE.Group; elbow: THREE.Group }[] = [];
  const upperLen = 0.2 * s;
  for (const sx of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(sx * (torsoR + 0.045 * s), 0.52 * s, 0);
    spine.add(shoulder);
    const ua = capsule(0.055 * s * Math.sqrt(w), upperLen, top);
    shoulder.add(ua);
    const elbow = new THREE.Group();
    elbow.position.y = -(upperLen + 0.07 * s);
    shoulder.add(elbow);
    elbow.add(capsule(0.048 * s * Math.sqrt(w), 0.18 * s, SLEEVE_LONG.has(c.outfit) ? top : skin));
    const hand = sphere(0.058 * s, skin, 12);
    hand.position.y = -0.3 * s;
    hand.scale.set(0.9, 1.1, 0.75);
    elbow.add(hand);
    arms.push({ shoulder, elbow });
  }

  // Legs (hip → knee → foot)
  const legs: { hip: THREE.Group; knee: THREE.Group }[] = [];
  const thighLen = legH * 0.42;
  for (const sx of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(sx * torsoR * 0.48, 0, 0);
    hips.add(hip);
    hip.add(capsule(0.075 * s * Math.sqrt(w), thighLen, bottom));
    const knee = new THREE.Group();
    knee.position.y = -legH * 0.5;
    hip.add(knee);
    knee.add(
      capsule(0.062 * s, legH * 0.36, c.outfit === "kebaya" || c.outfit === "koko" ? skin : bottom),
    );
    const foot = box(0.1 * s, 0.06 * s, 0.2 * s, mat("#3a2a20", { rough: 0.7 }));
    foot.position.set(0, -legH * 0.5 + 0.03, 0.04 * s);
    knee.add(foot);
    legs.push({ hip, knee });
  }
  // Sarung / long skirt
  let skirt: THREE.Mesh | null = null;
  if (c.outfit === "kebaya" || c.outfit === "koko") {
    skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(torsoR * 0.95, torsoR * 1.25, legH * 0.82, 22, 1, true),
      c.outfit === "koko"
        ? mat("#fff", { map: textures.plaid(c.bottom), side: THREE.DoubleSide, rough: 0.9 })
        : mat(c.bottom, { side: THREE.DoubleSide, rough: 0.9 }),
    );
    skirt.position.y = -legH * 0.4;
    skirt.castShadow = true;
    hips.add(skirt);
  }

  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).receiveShadow = true;
  });

  const height = legH + 0.6 * s + HR * 2.1;
  let lastBlink = 0;

  function pose(p: PoseState) {
    const t = p.t;
    const [armL, armR] = arms as [(typeof arms)[0], (typeof arms)[0]];
    const [legL, legR] = legs as [(typeof legs)[0], (typeof legs)[0]];
    // Reset
    body.position.set(0, 0, 0);
    body.rotation.set(0, 0, 0);
    hips.position.y = legH;
    hips.rotation.set(0, 0, 0);
    spine.rotation.set(0, 0, 0);
    neck.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);
    for (const a of arms) {
      a.shoulder.rotation.set(0, 0, 0);
      a.elbow.rotation.set(0, 0, 0);
    }
    for (const l of legs) {
      l.hip.rotation.set(0, 0, 0);
      l.knee.rotation.set(0, 0, 0);
    }
    armL.shoulder.rotation.z = -0.12;
    armR.shoulder.rotation.z = 0.12;
    const breathe = Math.sin(t * 2.2) * 0.012;
    spine.scale.y = 1 + breathe;
    if (c.age === "elder") spine.rotation.x = 0.12;

    const moving = (p.action === "walk" || p.action === "run") && p.speed > 0.05;
    if (moving) {
      const run = p.action === "run";
      const freq = (run ? 2.6 : 1.7) * Math.max(0.6, Math.min(1.6, p.speed / (run ? 3.2 : 1.2)));
      const ph = t * freq * Math.PI * 2;
      const amp = run ? 0.95 : 0.5;
      legL.hip.rotation.x = Math.sin(ph) * amp;
      legR.hip.rotation.x = -Math.sin(ph) * amp;
      legL.knee.rotation.x = Math.max(0, Math.cos(ph)) * (run ? 1.4 : 0.7);
      legR.knee.rotation.x = Math.max(0, -Math.cos(ph)) * (run ? 1.4 : 0.7);
      armL.shoulder.rotation.x = -Math.sin(ph) * amp * 0.9;
      armR.shoulder.rotation.x = Math.sin(ph) * amp * 0.9;
      armL.elbow.rotation.x = run ? -1.3 : -0.35;
      armR.elbow.rotation.x = run ? -1.3 : -0.35;
      body.position.y = Math.abs(Math.sin(ph)) * (run ? 0.09 : 0.04) * s;
      spine.rotation.x += run ? 0.32 : 0.05;
      spine.rotation.y = Math.sin(ph) * 0.12;
      if (skirt) skirt.rotation.x = Math.sin(ph) * 0.05;
    } else if (p.action === "sit") {
      hips.position.y = 0.46 * s;
      legL.hip.rotation.x = legR.hip.rotation.x = -Math.PI / 2;
      legL.knee.rotation.x = legR.knee.rotation.x = Math.PI / 2;
      legL.hip.rotation.z = 0.08;
      legR.hip.rotation.z = -0.08;
      armL.shoulder.rotation.x = armR.shoulder.rotation.x = -0.5;
      armL.elbow.rotation.x = armR.elbow.rotation.x = -0.6;
      spine.rotation.x = -0.05;
      if (skirt) skirt.visible = false;
    } else if (p.action === "dig") {
      const ph = t * 1.4 * Math.PI * 2;
      const k = (Math.sin(ph) + 1) / 2;
      spine.rotation.x = 0.25 + k * 0.45;
      armL.shoulder.rotation.x = armR.shoulder.rotation.x = -1.2 - k * 0.9;
      armL.elbow.rotation.x = armR.elbow.rotation.x = -0.3;
      armL.shoulder.rotation.z = 0.25;
      armR.shoulder.rotation.z = -0.25;
      legL.hip.rotation.x = -0.25;
      legR.hip.rotation.x = 0.2;
      legL.knee.rotation.x = 0.4 + k * 0.2;
      hips.position.y = legH - k * 0.05 * s;
    } else if (p.action === "point") {
      armR.shoulder.rotation.x = -1.45;
      armR.shoulder.rotation.z = 0.25;
      armR.elbow.rotation.x = -0.1;
      armL.shoulder.rotation.x = -0.2;
      spine.rotation.y = -0.15 + Math.sin(t * 6) * 0.03;
    } else if (p.action === "knock") {
      const k = Math.max(0, Math.sin(t * 9));
      armR.shoulder.rotation.x = -1.9;
      armR.elbow.rotation.x = -1.1 - k * 0.5;
      armR.shoulder.rotation.z = 0.1;
    } else {
      // idle / talk: weight shift and gestures
      hips.rotation.z = Math.sin(t * 0.9) * 0.02;
      legL.hip.rotation.z = 0.03;
      legR.hip.rotation.z = -0.03;
      armL.shoulder.rotation.x = Math.sin(t * 1.1) * 0.04;
      armR.shoulder.rotation.x = -Math.sin(t * 1.1) * 0.04;
    }
    if (skirt && p.action !== "sit") skirt.visible = true;

    // Talking: head nods and hand gestures follow the dialogue track.
    if (p.talk > 0.02 && p.action !== "run") {
      head.rotation.x = Math.sin(t * 7) * 0.06 * p.talk;
      head.rotation.z = Math.sin(t * 2.3) * 0.05;
      if (p.action === "idle" || p.action === "talk" || p.action === "sit") {
        armR.shoulder.rotation.x = -0.55 - Math.sin(t * 3.1) * 0.25;
        armR.elbow.rotation.x = -0.9 - Math.sin(t * 4.2) * 0.3;
        armR.shoulder.rotation.z = 0.35;
      }
    } else if (p.action === "talk") {
      head.rotation.x = Math.sin(t * 1.5) * 0.03;
    }

    // Expression
    const e = p.expression;
    for (const m of mouth.children) m.visible = false;
    const browY = {
      neutral: 0,
      happy: 0.03,
      angry: -0.04,
      sad: 0.02,
      surprised: 0.08,
      suspicious: -0.02,
      scared: 0.06,
      sly: -0.01,
    }[e];
    const browTilt = {
      neutral: 0,
      happy: 0.1,
      angry: -0.45,
      sad: 0.4,
      surprised: 0.05,
      suspicious: -0.25,
      scared: 0.35,
      sly: -0.3,
    }[e];
    brows.forEach((b, i) => {
      const sx = i === 0 ? -1 : 1;
      b.position.y = HR * 0.4 + browY * HR * 2;
      b.rotation.z = sx * browTilt * (e === "suspicious" || e === "sly" ? (i === 0 ? 1 : -0.3) : 1);
    });
    let eyeOpen = {
      neutral: 1,
      happy: 0.75,
      angry: 0.7,
      sad: 0.75,
      surprised: 1.3,
      suspicious: 0.45,
      scared: 1.25,
      sly: 0.5,
    }[e];
    // Blink every ~3.5 s (deterministic from time)
    const cycle = (t + c.name.length * 0.37) % 3.6;
    if (cycle < 0.12) eyeOpen *= 0.1;
    lastBlink = cycle;
    eyes.forEach((eye) => eye.scale.set(1, eyeOpen, 1));
    const look = e === "suspicious" || e === "sly" ? Math.sin(t * 0.8) * HR * 0.05 : 0;
    pupils.forEach((pp) => (pp.position.x = look));
    if (p.talk > 0.15) {
      open.visible = true;
      open.scale.set(1, 0.35 + p.talk * 0.75, 0.35);
    } else if (e === "happy") smile.visible = true;
    else if (e === "sad" || e === "angry" || e === "scared") {
      frown.visible = true;
      if (e === "scared") {
        open.visible = true;
        open.scale.set(0.7, 0.4, 0.35);
      }
    } else if (e === "surprised") {
      open.visible = true;
      open.scale.set(0.75, 0.9, 0.35);
    } else if (e === "sly") smirk.visible = true;
    else flat.visible = true;
    if (e === "angry") body.rotation.x = 0.04;
    if (e === "scared") body.position.x = Math.sin(t * 40) * 0.006;
  }
  void lastBlink;

  return {
    root,
    height,
    kind: "procedural",
    head,
    pose,
    clips: [],
    dispose() {
      root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    },
  };
}

const CLIP_HINTS: Record<Action, RegExp> = {
  idle: /idle|stand|breath/i,
  walk: /walk/i,
  run: /run|sprint|jog/i,
  sit: /sit/i,
  talk: /talk|speak|convers/i,
  dig: /dig|work|hoe|shovel|attack/i,
  point: /point|wave|gesture/i,
  knock: /knock|punch|interact/i,
};

/** Imported GLB/GLTF: scaled to the identity's height, feet on the ground, actions mapped to its clips. */
export async function loadGlbCharacter(c: Character, data: ArrayBuffer): Promise<Rig> {
  const gltf = await new Promise<import("three/examples/jsm/loaders/GLTFLoader.js").GLTF>(
    (resolve, reject) =>
      new GLTFLoader().parse(data, "", resolve, (e) =>
        reject(
          new Error(
            `Model 3D tidak bisa dibaca: ${e instanceof Error ? e.message : "format tidak didukung"}`,
          ),
        ),
      ),
  );
  const root = new THREE.Group();
  root.name = c.name;
  const model = gltf.scene;
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  const box3 = new THREE.Box3().setFromObject(model);
  const size = box3.getSize(new THREE.Vector3());
  const target = 1.65 * (AGE_SCALE[c.age] ?? 1);
  const k = size.y > 0 ? target / size.y : 1;
  model.scale.setScalar(k);
  model.position.y = -box3.min.y * k;
  root.add(model);
  const head = new THREE.Object3D();
  head.position.y = target * 0.9;
  root.add(head);
  const mixer = new THREE.AnimationMixer(model);
  const clips = gltf.animations;
  const actions = new Map<string, THREE.AnimationAction>();
  for (const clip of clips) actions.set(clip.name, mixer.clipAction(clip));
  let current: THREE.AnimationAction | null = null;
  function clipFor(a: Action): THREE.AnimationAction | null {
    const hint = CLIP_HINTS[a];
    const hit =
      clips.find((cl) => hint.test(cl.name)) ??
      clips.find((cl) => CLIP_HINTS.idle.test(cl.name)) ??
      clips[0];
    return hit ? actions.get(hit.name)! : null;
  }
  return {
    root,
    height: target,
    kind: "glb",
    head,
    clips: clips.map((cl) => cl.name),
    pose(p) {
      const want = clipFor(p.action === "talk" ? "talk" : p.action);
      if (want !== current) {
        current?.stop();
        current = want;
        current?.play();
      }
      if (current) {
        const speedK =
          p.action === "walk" || p.action === "run"
            ? Math.max(0.6, Math.min(1.6, p.speed / (p.action === "run" ? 3.2 : 1.2)))
            : 1;
        mixer.setTime(p.t * speedK);
      }
    },
    dispose() {
      mixer.stopAllAction();
    },
  };
}
