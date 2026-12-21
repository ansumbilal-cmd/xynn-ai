import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { DEFAULT_SCENE_SPEC, castLayout, normalizeSceneSpec, problemRanges } from "./sceneSpec";
import { ASPECT, FOV, MARGIN, cameraAt, frameRegion, type Landmarks } from "./render/camera";
import { BODY, createCharacter, poseAt } from "./render/character";
import { createSceneRuntime } from "./render/scene";
import { cellSize, sheetSeconds } from "./review/contactSheet";
import { parseSheetReview } from "./review/prompts";

const mark = (id: string, x: number): Landmarks => ({
  id,
  left: x - 1.2,
  right: x + 1.2,
  headX: x,
  headTop: 5,
  eyeY: 4.15,
  shoulderY: 3.1,
  kneeY: 0.85,
  footY: 0,
  front: 0.9,
});

function visible(pose: { pos: number[]; look: number[] }, y: number, x = pose.look[0]!) {
  const d = pose.pos[2]! - 0.9;
  const halfH = d * Math.tan((FOV * Math.PI) / 360);
  const halfW = halfH * ASPECT;
  return (
    Math.abs(y - pose.look[1]!) <= halfH * (1 - MARGIN + 0.001) &&
    Math.abs(x - pose.look[0]!) <= halfW
  );
}

describe("SceneSpec", () => {
  it("keeps the default sample valid", () => {
    const { spec, warnings } = normalizeSceneSpec(DEFAULT_SCENE_SPEC);
    expect(warnings).toEqual([]);
    expect(spec.fps).toBe(24);
  });
  it("enforces 4 characters, 6 props and known poses", () => {
    const cast = Object.fromEntries(
      ["a", "b", "c", "d", "e"].map((k) => [k, { shirt: "#ff0000", hair: "#000000" }]),
    );
    const { spec, warnings } = normalizeSceneSpec({
      duration: 5,
      cast,
      props: Array.from({ length: 8 }, () => ({ kind: "box", x: 20 })),
      acts: [{ who: "a", t: [0, 9], pose: "dance" }],
    });
    expect(Object.keys(spec.cast)).toHaveLength(4);
    expect(spec.props).toHaveLength(6);
    expect(spec.props?.[0]?.x).toBe(6);
    expect(spec.acts[0]).toMatchObject({ pose: "stand", t: [0, 5] });
    expect(warnings.length).toBeGreaterThan(0);
  });
  it("lays characters out inside -6..6, at least 2.5 apart", () => {
    const xs = [...castLayout(["a", "b", "c", "d"]).values()];
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-6);
    expect(Math.max(...xs)).toBeLessThanOrEqual(6);
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(2.5);
  });
  it("merges problem seconds into re-render ranges", () => {
    expect(problemRanges([3, 4, 9], 10)).toEqual([
      [2, 6],
      [8, 10],
    ]);
  });
});

describe("camera", () => {
  it("close shot keeps the whole head and the shoulders in frame", () => {
    const pose = frameRegion("close", [mark("a", 0)]);
    expect(visible(pose, 5)).toBe(true);
    expect(visible(pose, 3.1 - 0.35)).toBe(true);
  });
  it("wide shot fits every character with feet in frame", () => {
    const marks = [mark("a", -3), mark("b", 3)];
    const pose = frameRegion("wide", marks);
    expect(visible(pose, 0)).toBe(true);
    expect(visible(pose, 5)).toBe(true);
    expect(visible(pose, 2.5, -4.2)).toBe(true);
  });
  it("is a function of t with a 0.3 s move between shots", () => {
    const marks = [mark("a", -2), mark("b", 2)];
    const shots = [
      { t: [0, 2] as [number, number], cam: "wide" as const },
      { t: [2, 4] as [number, number], cam: "close" as const, target: "b" },
    ];
    const mid = cameraAt(2.15, shots, marks, undefined);
    const done = cameraAt(2.3, shots, marks, undefined);
    expect(cameraAt(2.15, shots, marks, undefined)).toEqual(mid);
    const later = cameraAt(3.5, shots, marks, undefined);
    done.pos.forEach((v, i) => expect(v).toBeCloseTo(later.pos[i]!, 6));
    expect(mid.pos[2]).toBeGreaterThan(done.pos[2]);
  });
});

describe("character", () => {
  it("has the fixed proportions and stands on the floor", () => {
    const c = createCharacter({ shirt: "#ff0000", hair: { style: "short", color: "#000000" } });
    for (const pose of ["stand", "walk", "sit", "yell", "point", "wave"] as const) {
      for (const u of [0, 0.13, 0.5, 0.77]) {
        c.apply(poseAt(pose, u), "neutral", 0);
        c.group.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(c.group);
        expect(box.min.y).toBeGreaterThan(-0.08);
        expect(box.min.y).toBeLessThan(0.08);
        if (pose === "stand") expect(box.max.y).toBeCloseTo(BODY.height, 0);
      }
    }
    c.dispose();
  });
});

describe("scene", () => {
  it("renderAt is deterministic", () => {
    const a = createSceneRuntime(DEFAULT_SCENE_SPEC);
    const b = createSceneRuntime(DEFAULT_SCENE_SPEC);
    for (const t of [0, 3.9, 4.7, 8.2]) {
      a.renderAt(t);
      b.renderAt(t);
      expect(a.camera.position.toArray()).toEqual(b.camera.position.toArray());
    }
    a.dispose();
    b.dispose();
  });
});

describe("review", () => {
  it("puts 12 seconds on a sheet within 2048 px", () => {
    expect(sheetSeconds([...Array(26).keys()]).map((s) => s.length)).toEqual([12, 12, 2]);
    const { w, h } = cellSize(360, 640);
    expect(Math.max(w * 4, h * 3)).toBeLessThanOrEqual(2048);
  });
  it("reads the QA JSON and snaps times to the sheet", () => {
    const r = parseSheetReview(
      '```json\n{"sheet":1,"ok":false,"issues":[{"t":"t=13s","masalah":"kepala terpotong","saran_perbaikan":"pakai medium"}]}\n```',
      2,
      [12, 13, 14],
    );
    expect(r).toEqual({
      sheet: 2,
      ok: false,
      issues: [{ t: 13, masalah: "kepala terpotong", saran_perbaikan: "pakai medium" }],
    });
  });
});
