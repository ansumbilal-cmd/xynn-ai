// One scene built from a SceneSpec, and renderAt(t): the single deterministic function that sets every
// pose, face and camera for time t. Preview and MP4 render both call it; nothing here reads a clock.
import * as THREE from "three";
import gsap from "gsap";
import { castLayout, hairOf, type Act, type Face, type Prop, type SceneSpec } from "../sceneSpec";
import { ASPECT, FOV, cameraAt, type Landmarks } from "./camera";
import { BODY, REST, blendPose, createCharacter, poseAt, type Character } from "./character";

export interface FaceRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface SceneRuntime {
  root: THREE.Group;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Total length to render: the scene, or the audio when it is longer (set by the caller). */
  spec: SceneSpec;
  renderAt(t: number, opts?: { camera?: boolean }): void;
  /** Faces on screen after the last renderAt, as 0..1 rectangles (top-left origin), for captions. */
  faceRects(): FaceRect[];
  stageCenter(): THREE.Vector3;
  dispose(): void;
}

const BLEND = 0.18;
const ease = gsap.parseEase("sine.inOut");

const DEFAULT_FACE: Record<string, Face> = { yell: "yell", wave: "happy", point: "neutral" };

export function createSceneRuntime(spec: SceneSpec): SceneRuntime {
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  scene.add(root);
  const bg = new THREE.Color(spec.background ?? "#cfe3ff");
  scene.background = bg;
  scene.fog = new THREE.Fog(bg, 40, 90);

  const owned: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (owned.push(x), x);

  // Light: soft sky fill plus one key light that casts shadows onto the floor.
  root.add(new THREE.HemisphereLight("#ffffff", "#b9a88f", 1.4));
  const key = new THREE.DirectionalLight("#fff4e6", 2.2);
  key.position.set(6, 14, 10);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -14;
  key.shadow.camera.right = 14;
  key.shadow.camera.top = 14;
  key.shadow.camera.bottom = -6;
  key.shadow.bias = -0.0005;
  root.add(key, key.target);

  // Always a floor and a backdrop.
  const floor = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(80, 60)),
    keep(new THREE.MeshStandardMaterial({ color: spec.floor ?? "#e9dcc6", roughness: 0.95 })),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);
  const wall = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(80, 40)),
    keep(
      new THREE.MeshStandardMaterial({
        color: bg.clone().lerp(new THREE.Color("#ffffff"), 0.35),
        roughness: 1,
      }),
    ),
  );
  wall.position.set(0, 20, -8);
  wall.receiveShadow = true;
  root.add(wall);

  for (const prop of spec.props ?? []) root.add(buildProp(prop, keep));

  const ids = Object.keys(spec.cast);
  const layout = castLayout(ids);
  const chars = new Map<string, Character>();
  for (const id of ids) {
    const member = spec.cast[id];
    if (!member) continue;
    const c = createCharacter({
      shirt: member.shirt,
      hair: hairOf(member),
      ...(member.pants ? { pants: member.pants } : {}),
      ...(member.skin ? { skin: member.skin } : {}),
    });
    c.group.position.x = layout.get(id) ?? 0;
    root.add(c.group);
    chars.set(id, c);
  }

  const camera = new THREE.PerspectiveCamera(FOV, ASPECT, 0.1, 200);
  const actsBy = new Map<string, Act[]>();
  for (const a of spec.acts) actsBy.set(a.who, [...(actsBy.get(a.who) ?? []), a]);

  const box = new THREE.Box3();
  const head = new THREE.Vector3();
  const proj = new THREE.Vector3();
  let rects: FaceRect[] = [];

  function poseFor(id: string, t: number) {
    let pose = { ...REST, ...poseAt("stand", t) };
    let face: Face = "neutral";
    let mouth = 0;
    let busy = false;
    for (const a of actsBy.get(id) ?? []) {
      const [s, e] = a.t;
      if (t < s - BLEND || t > e + BLEND) continue;
      const k = t < s ? ease((t - (s - BLEND)) / BLEND) : t > e ? ease(1 - (t - e) / BLEND) : 1;
      pose = blendPose(pose, poseAt(a.pose, Math.max(0, t - s)), Math.max(0, Math.min(1, k)));
      if (k > 0.5) {
        face = a.face ?? DEFAULT_FACE[a.pose] ?? "neutral";
        mouth = a.pose === "yell" ? 0.6 + 0.4 * Math.abs(Math.sin((t - s) * 18)) : 0;
        busy = true;
      }
    }
    // Characters turn slightly toward the middle of the stage so they read as a group.
    const x = layout.get(id) ?? 0;
    pose.turn += x === 0 ? 0 : -Math.sign(x) * 0.22;
    return { pose, face, mouth, busy };
  }

  function landmarks(id: string, c: Character): Landmarks {
    c.group.updateMatrixWorld(true);
    box.setFromObject(c.group);
    c.headWorld(head);
    return {
      id,
      left: box.min.x,
      right: box.max.x,
      headX: head.x,
      // +0.3 leaves room for the hair on top of the head.
      headTop: head.y + BODY.headR + 0.3,
      eyeY: head.y + 0.12,
      shoulderY: head.y - BODY.headY + BODY.shoulderY,
      kneeY: Math.max(0, head.y - BODY.headY - BODY.legLen * 0.5),
      footY: Math.min(0, box.min.y),
      front: box.max.z,
    };
  }

  return {
    root,
    scene,
    camera,
    spec,
    renderAt(time, opts) {
      const t = Math.max(0, Math.min(spec.duration, time));
      let busy: string | undefined;
      const marks: Landmarks[] = [];
      for (const [id, c] of chars) {
        const p = poseFor(id, t);
        c.apply(p.pose, p.face, p.mouth);
        if (p.busy && !busy) busy = id;
        marks.push(landmarks(id, c));
      }
      if (opts?.camera !== false && marks.length) {
        const cam = cameraAt(t, spec.shots, marks, busy);
        camera.position.set(...cam.pos);
        camera.lookAt(...cam.look);
      }
      camera.aspect = ASPECT;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      rects = [];
      for (const c of chars.values()) {
        c.headWorld(head);
        proj.copy(head).project(camera);
        if (proj.z > 1) continue;
        // Radius on screen from a point one head-radius above the centre.
        const top = head
          .clone()
          .setY(head.y + BODY.headR * 1.15)
          .project(camera);
        const ry = Math.abs(top.y - proj.y) / 2;
        const rx = ry / ASPECT;
        const cx = (proj.x + 1) / 2;
        const cy = (1 - proj.y) / 2;
        rects.push({ x0: cx - rx, x1: cx + rx, y0: cy - ry, y1: cy + ry });
      }
    },
    faceRects: () => rects,
    stageCenter: () => new THREE.Vector3(0, 2.5, 0),
    dispose() {
      for (const c of chars.values()) c.dispose();
      for (const x of owned) x.dispose();
      key.shadow.map?.dispose();
      scene.clear();
    },
  };
}

function buildProp(prop: Prop, keep: <T extends { dispose(): void }>(x: T) => T): THREE.Group {
  const group = new THREE.Group();
  const mat = (color: string) => keep(new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
  // Every part is placed with its base on the floor: y = height / 2.
  const add = (
    geometry: THREE.BufferGeometry,
    color: string,
    height: number,
    x = 0,
    z = 0,
    lift = 0,
  ) => {
    const m = new THREE.Mesh(keep(geometry), mat(color));
    m.position.set(x, lift + height / 2, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  };
  const c = prop.color;
  switch (prop.kind) {
    case "table":
      add(new THREE.BoxGeometry(3, 0.2, 1.6), c ?? "#b08968", 0.2, 0, 0, 1.6);
      for (const [x, z] of [
        [-1.3, -0.6],
        [1.3, -0.6],
        [-1.3, 0.6],
        [1.3, 0.6],
      ] as const)
        add(new THREE.CylinderGeometry(0.1, 0.1, 1.6, 10), "#7f5539", 1.6, x, z);
      break;
    case "chair":
      add(new THREE.BoxGeometry(1.2, 0.18, 1.2), c ?? "#9c6644", 0.18, 0, 0, 1.1);
      add(new THREE.BoxGeometry(1.2, 1.4, 0.16), c ?? "#9c6644", 1.4, 0, -0.52, 1.28);
      for (const [x, z] of [
        [-0.5, -0.5],
        [0.5, -0.5],
        [-0.5, 0.5],
        [0.5, 0.5],
      ] as const)
        add(new THREE.CylinderGeometry(0.08, 0.08, 1.1, 8), "#6f4518", 1.1, x, z);
      break;
    case "plant":
      add(new THREE.CylinderGeometry(0.55, 0.42, 1, 16), c ?? "#c8553d", 1);
      add(new THREE.SphereGeometry(0.95, 16, 12), "#3a9d5d", 1.9, 0, 0, 0.9);
      break;
    case "lamp":
      add(new THREE.CylinderGeometry(0.45, 0.5, 0.15, 16), "#2b2d42", 0.15);
      add(new THREE.CylinderGeometry(0.07, 0.07, 4, 8), "#2b2d42", 4);
      add(new THREE.ConeGeometry(0.7, 0.8, 18, 1, true), c ?? "#ffd166", 0.8, 0, 0, 4);
      break;
    case "tree":
      add(new THREE.CylinderGeometry(0.3, 0.4, 2.5, 10), "#7f5539", 2.5);
      add(new THREE.ConeGeometry(1.8, 4, 12), c ?? "#2d6a4f", 4, 0, 0, 2.2);
      break;
    default:
      add(new THREE.BoxGeometry(1.4, 1.4, 1.4), c ?? "#ddb892", 1.4);
  }
  group.position.set(prop.x, 0, prop.z ?? -3);
  return group;
}
