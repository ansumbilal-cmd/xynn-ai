// The one and only character builder. Every character in Animation Studio comes from createCharacter, so
// proportions never drift: 5 units tall, round head r=0.9, body 1.6, thick cylinder limbs r=0.18, feet on y=0.
import * as THREE from "three";
import type { Face, HairStyle, Pose } from "../sceneSpec";

export const BODY = {
  height: 5,
  headR: 0.9,
  bodyH: 1.6,
  limbR: 0.18,
  legLen: 1.7,
  armLen: 1.45,
  hipY: 1.7,
  shoulderY: 1.4,
  shoulderX: 0.8,
  headY: 2.4,
} as const;

export interface CharacterOptions {
  shirt: string;
  hair: { style: HairStyle; color: string };
  pants?: string;
  skin?: string;
}

/** Joint angles for one moment. Everything is a number so poses blend with plain interpolation. */
export interface PoseState {
  hipDrop: number;
  lean: number;
  turn: number;
  headTilt: number;
  legL: number;
  legR: number;
  armLX: number;
  armLZ: number;
  armRX: number;
  armRZ: number;
  bob: number;
}

export const REST: PoseState = {
  hipDrop: 0,
  lean: 0,
  turn: 0,
  headTilt: 0,
  legL: 0,
  legR: 0,
  armLX: 0,
  armLZ: 0.08,
  armRX: 0,
  armRZ: 0.08,
  bob: 0,
};

/** The pose at local time `u` seconds into an act. Pure: same inputs, same angles. */
export function poseAt(pose: Pose, u: number): PoseState {
  const tau = Math.PI * 2;
  switch (pose) {
    case "walk": {
      const s = Math.sin(u * tau * 1.8);
      return {
        ...REST,
        legL: 0.5 * s,
        legR: -0.5 * s,
        armLX: -0.4 * s,
        armRX: 0.4 * s,
        bob: 0.06 * Math.abs(s),
        lean: 0.05,
      };
    }
    case "yell": {
      const shake = Math.sin(u * tau * 7) * 0.03;
      return {
        ...REST,
        lean: 0.16,
        headTilt: -0.12 + shake,
        armLX: -0.35,
        armLZ: 1.05,
        armRX: -0.35,
        armRZ: 1.05,
      };
    }
    case "point":
      return { ...REST, lean: 0.05, turn: 0.15, armRX: -1.5, armRZ: 0.05, headTilt: 0.04 };
    case "wave":
      return {
        ...REST,
        armRZ: 2.55 + 0.35 * Math.sin(u * tau * 2.4),
        armRX: -0.1,
        headTilt: 0.05 * Math.sin(u * tau * 1.2),
      };
    case "sit":
      return {
        ...REST,
        hipDrop: BODY.hipY - BODY.limbR - 0.02,
        legL: -Math.PI / 2,
        legR: -Math.PI / 2,
        armLX: -0.55,
        armRX: -0.55,
        lean: -0.05,
      };
    default:
      return { ...REST, bob: 0.015 * Math.sin(u * tau * 0.4) };
  }
}

export function blendPose(a: PoseState, b: PoseState, k: number): PoseState {
  const out = { ...a };
  for (const key of Object.keys(a) as (keyof PoseState)[])
    out[key] = a[key] + (b[key] - a[key]) * k;
  return out;
}

export interface Character {
  group: THREE.Group;
  /** Apply a pose and a face. The character's feet (or seat) stay on y = 0. */
  apply(pose: PoseState, face: Face, mouth: number): void;
  /** World-space landmarks for the camera. */
  headWorld(target: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}

export function createCharacter(opts: CharacterOptions): Character {
  const own: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const g = <T extends THREE.BufferGeometry>(x: T) => (own.push(x), x);
  const m = (color: string, rough = 0.75) => {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: rough });
    mats.push(mat);
    return mat;
  };
  const skin = m(opts.skin ?? "#f1c7a5", 0.6);
  const shirt = m(opts.shirt);
  const pants = m(opts.pants ?? "#2b2f3a");
  const shoe = m("#1d1f24", 0.5);
  const hairMat = m(opts.hair.color, 0.85);
  const white = m("#ffffff", 0.3);
  const ink = m("#16181d", 0.4);
  const mouthMat = m("#7a1f2b", 0.5);

  const mesh = (geometry: THREE.BufferGeometry, mat: THREE.Material) => {
    const x = new THREE.Mesh(geometry, mat);
    x.castShadow = true;
    return x;
  };

  const group = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = BODY.hipY;
  group.add(hips);

  // Legs: thick cylinders hanging from the hips, shoes ending exactly at the floor.
  const legGeo = g(new THREE.CylinderGeometry(BODY.limbR, BODY.limbR, BODY.legLen - 0.1, 14));
  const shoeGeo = g(new THREE.BoxGeometry(0.44, 0.2, 0.62));
  const makeLeg = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0, 0);
    const leg = mesh(legGeo, pants);
    leg.position.y = -(BODY.legLen - 0.1) / 2;
    const foot = mesh(shoeGeo, shoe);
    foot.position.set(0, -BODY.legLen + 0.1, 0.1);
    pivot.add(leg, foot);
    hips.add(pivot);
    return pivot;
  };
  const legL = makeLeg(0.33);
  const legR = makeLeg(-0.33);

  // Torso pivots at the hips so leaning keeps the feet planted.
  const torso = new THREE.Group();
  hips.add(torso);
  const belt = mesh(g(new THREE.CylinderGeometry(0.6, 0.58, 0.36, 20)), pants);
  belt.position.y = 0.12;
  const body = mesh(g(new THREE.CapsuleGeometry(0.62, BODY.bodyH - 1.24, 8, 20)), shirt);
  body.position.y = BODY.bodyH / 2;
  body.scale.z = 0.78;
  torso.add(belt, body);

  const armGeo = g(new THREE.CylinderGeometry(BODY.limbR, BODY.limbR, BODY.armLen, 14));
  const handGeo = g(new THREE.SphereGeometry(0.23, 14, 12));
  const sleeveGeo = g(new THREE.SphereGeometry(0.26, 14, 12));
  const makeArm = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, BODY.shoulderY, 0);
    const sleeve = mesh(sleeveGeo, shirt);
    const arm = mesh(armGeo, shirt);
    arm.position.y = -BODY.armLen / 2;
    const hand = mesh(handGeo, skin);
    hand.position.y = -BODY.armLen - 0.05;
    pivot.add(sleeve, arm, hand);
    torso.add(pivot);
    return pivot;
  };
  const armL = makeArm(BODY.shoulderX);
  const armR = makeArm(-BODY.shoulderX);

  // Head and face.
  const head = new THREE.Group();
  head.position.y = BODY.headY;
  torso.add(head);
  head.add(mesh(g(new THREE.SphereGeometry(BODY.headR, 28, 22)), skin));
  const eyeGeo = g(new THREE.SphereGeometry(0.17, 14, 12));
  const pupilGeo = g(new THREE.SphereGeometry(0.09, 12, 10));
  const browGeo = g(new THREE.BoxGeometry(0.32, 0.075, 0.06));
  const eyes: THREE.Group[] = [];
  const brows: THREE.Mesh[] = [];
  for (const side of [1, -1]) {
    const eye = new THREE.Group();
    eye.position.set(0.32 * side, 0.12, 0.78);
    const white_ = mesh(eyeGeo, white);
    const pupil = mesh(pupilGeo, ink);
    pupil.position.z = 0.12;
    eye.add(white_, pupil);
    head.add(eye);
    eyes.push(eye);
    const brow = mesh(browGeo, hairMat);
    brow.position.set(0.32 * side, 0.4, 0.8);
    head.add(brow);
    brows.push(brow);
  }
  const mouth = mesh(g(new THREE.SphereGeometry(0.2, 16, 12)), mouthMat);
  mouth.position.set(0, -0.36, 0.82);
  head.add(mouth);

  buildHair(head, opts.hair.style, hairMat, g, mesh);

  const tmp = new THREE.Vector3();
  return {
    group,
    apply(p, face, open) {
      // Keep the lowest shoe corner exactly on y = 0 whatever the legs do; when seated the hips rest at
      // the seat height instead. The breathing/walk bob moves the upper body only, never the feet.
      const sole = Math.min(lowestShoe(p.legL), lowestShoe(p.legR));
      hips.position.y = p.hipDrop > 0 ? BODY.hipY - p.hipDrop : -sole;
      torso.position.y = p.bob;
      legL.rotation.x = p.legL;
      legR.rotation.x = p.legR;
      torso.rotation.x = p.lean;
      group.rotation.y = p.turn;
      armL.rotation.set(p.armLX, 0, p.armLZ);
      armR.rotation.set(p.armRX, 0, -p.armRZ);
      head.rotation.x = p.headTilt;
      applyFace(face, open, eyes, brows, mouth);
    },
    headWorld(target) {
      return head.getWorldPosition(target ?? tmp);
    },
    dispose() {
      for (const x of own) x.dispose();
      for (const x of mats) x.dispose();
    },
  };
}

function applyFace(
  face: Face,
  open: number,
  eyes: THREE.Group[],
  brows: THREE.Mesh[],
  mouth: THREE.Mesh,
) {
  const browTilt = face === "angry" ? 0.45 : face === "sad" ? -0.35 : 0;
  const browLift = face === "surprised" ? 0.12 : face === "angry" ? -0.06 : 0;
  brows.forEach((b, i) => {
    const side = i === 0 ? 1 : -1;
    b.rotation.z = -browTilt * side;
    b.position.y = 0.4 + browLift;
  });
  const eyeScale = face === "surprised" || face === "yell" ? 1.2 : face === "happy" ? 0.85 : 1;
  for (const e of eyes) e.scale.set(1, face === "happy" ? 0.55 : eyeScale, 1);
  const MOUTH: Partial<Record<Face, [number, number]>> = {
    happy: [1.4, 0.45],
    sad: [1, 0.25],
    angry: [1.2, 0.22],
    surprised: [0.8, 0.9],
    yell: [1.3, 1.25],
  };
  const [sx, base] = MOUTH[face] ?? [1, 0.35];
  let sy = base;
  sy = sy + (1.3 - sy) * Math.max(0, Math.min(1, open)) * (face === "yell" ? 0.4 : 0.6);
  mouth.scale.set(sx, sy, 0.6);
}

/** Lowest y of a shoe (relative to the hips) for a leg swung by `angle` around x. */
function lowestShoe(angle: number): number {
  const c = Math.cos(angle);
  const sn = Math.sin(angle);
  let low = Infinity;
  for (const y of [-BODY.legLen, -BODY.legLen + 0.2])
    for (const z of [0.1 - 0.31, 0.1 + 0.31]) low = Math.min(low, y * c - z * sn);
  return low;
}

function buildHair(
  head: THREE.Group,
  style: HairStyle,
  mat: THREE.Material,
  g: <T extends THREE.BufferGeometry>(x: T) => T,
  mesh: (geometry: THREE.BufferGeometry, mat: THREE.Material) => THREE.Mesh,
) {
  if (style === "bald") return;
  const cap = mesh(
    g(new THREE.SphereGeometry(BODY.headR + 0.05, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.42)),
    mat,
  );
  cap.rotation.x = -0.18;
  head.add(cap);
  if (style === "long") {
    const back = mesh(g(new THREE.CapsuleGeometry(0.75, 0.9, 6, 16)), mat);
    back.position.set(0, -0.35, -0.42);
    back.scale.set(1.15, 1, 0.55);
    head.add(back);
  } else if (style === "curly") {
    const puff = g(new THREE.SphereGeometry(0.32, 12, 10));
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const p = mesh(puff, mat);
      p.position.set(Math.cos(a) * 0.62, 0.62 + (i % 2) * 0.14, Math.sin(a) * 0.55 - 0.08);
      head.add(p);
    }
  } else if (style === "spiky") {
    const cone = g(new THREE.ConeGeometry(0.2, 0.55, 8));
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - 0.5) * 1.6;
      const s = mesh(cone, mat);
      s.position.set(Math.sin(a) * 0.55, 0.9 - Math.abs(a) * 0.12, Math.cos(a) * 0.1 - 0.1);
      s.rotation.z = -a * 0.6;
      head.add(s);
    }
  }
}
