// Cinematic camera moves, framed for the output aspect ratio (vertical shots pull back so people fit).
import * as THREE from "three";
import type { CameraMove } from "../types";

export interface Subject {
  pos: THREE.Vector3; // feet
  head: THREE.Vector3;
  facing: THREE.Vector3; // unit, on the ground plane
  moving: boolean;
  speaking: boolean;
}

const ease = (u: number) => u * u * (3 - 2 * u);
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function frameCamera(
  cam: THREE.PerspectiveCamera,
  move: CameraMove,
  u: number,
  subjects: Subject[],
  aspect: number,
  clampX: number,
) {
  const k = aspect < 0.8 ? 1.75 : aspect < 1.2 ? 1.3 : 1;
  cam.fov = aspect < 0.8 ? 52 : aspect < 1.2 ? 46 : 38;
  // Distance that fits every subject (plus margin) inside the frame for this aspect.
  const vHalf = THREE.MathUtils.degToRad(cam.fov / 2);
  const hHalf = Math.atan(Math.tan(vHalf) * aspect);
  let minX = Infinity,
    maxX = -Infinity;
  for (const s of subjects) {
    minX = Math.min(minX, s.pos.x);
    maxX = Math.max(maxX, s.pos.x);
  }
  const spread = subjects.length ? maxX - minX : 0;
  const fit = Math.min(
    aspect < 0.8 ? 8.5 : 11,
    Math.max((spread / 2 + (aspect < 0.8 ? 0.5 : 1.3)) / Math.tan(hHalf), 1.6 / Math.tan(vHalf)),
  );
  const e = ease(Math.min(1, Math.max(0, u)));
  const focus = new THREE.Vector3();
  if (subjects.length) {
    for (const s of subjects) focus.add(s.pos);
    focus.divideScalar(subjects.length);
  }
  focus.y = 1.15;
  const speaker = subjects.find((s) => s.speaking) ?? subjects[0];
  const listener = subjects.find((s) => s !== speaker);
  const mover = subjects.find((s) => s.moving) ?? speaker;
  let pos: THREE.Vector3;
  let look = focus.clone();
  switch (move) {
    case "wide":
      pos = focus
        .clone()
        .add(v(Math.sin(e * 0.6) * 2.5, 4.2, Math.min(17, Math.max(11, fit * 1.9)) - e * 1.5));
      look = focus.clone().add(v(0, 0.4, -1));
      break;
    case "dolly-in":
      pos = focus.clone().add(v(0.9 - e * 0.5, 2.2 - e * 0.6, fit * (1.55 - e * 0.5)));
      break;
    case "orbit": {
      const a = -0.7 + e * 1.4;
      const r = fit * 1.25;
      pos = focus.clone().add(v(Math.sin(a) * r, 2.6, Math.cos(a) * r));
      break;
    }
    case "pan":
      pos = focus.clone().add(v(-4.5 + e * 9, 1.9, fit * 1.3));
      look = focus.clone().add(v(-1.2 + e * 2.4, 0, 0));
      break;
    case "close-up":
    case "over-shoulder": {
      if (!speaker) {
        pos = focus.clone().add(v(0, 2, fit * 1.2));
        break;
      }
      if (move === "over-shoulder" && listener) {
        const dir = listener.head.clone().sub(speaker.head).setY(0).normalize();
        const side = new THREE.Vector3(-dir.z, 0, dir.x);
        pos = listener.head
          .clone()
          .add(dir.multiplyScalar(1.3 * (0.8 + k * 0.3)))
          .add(side.multiplyScalar(0.6))
          .add(v(0, 0.2, 0));
        look = speaker.head.clone().add(v(0, -0.05, 0));
      } else {
        const toCam = speaker.facing
          .clone()
          .lerp(v(0, 0, 1), 0.35)
          .normalize();
        const side = new THREE.Vector3(-toCam.z, 0, toCam.x);
        pos = speaker.head
          .clone()
          .add(toCam.multiplyScalar((2.2 - e * 0.5) * (aspect < 0.8 ? 1.25 : 1)))
          .add(side.multiplyScalar(0.45))
          .add(v(0, 0.08, 0));
        look = speaker.head.clone().add(v(0, aspect < 0.8 ? -0.18 : -0.05, 0));
      }
      break;
    }
    case "tracking": {
      const p = mover ? mover.pos : focus;
      pos = p.clone().add(v(4.2 * Math.min(k, 1.3), 1.7, 3.4 * Math.min(k, 1.3)));
      look = p.clone().add(v(0, 1.1, 0));
      break;
    }
    case "low-angle":
      pos = focus.clone().add(v(1.6 - e * 0.8, 0.35, fit * 0.95 - e));
      look = focus.clone().add(v(0, 1.0, 0));
      cam.fov += 8;
      break;
  }
  pos.x = Math.max(-clampX - 0.5, Math.min(clampX + 0.5, pos.x));
  pos.y = Math.max(0.25, pos.y);
  cam.position.copy(pos);
  cam.aspect = aspect;
  cam.updateProjectionMatrix();
  cam.lookAt(look);
  return focus;
}
