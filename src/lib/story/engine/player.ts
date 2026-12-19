// The director: turns a StoryProject into frames. One WebGL renderer draws the 3D scene; a 2D canvas on top
// composites subtitles, title and transitions, so the preview and the exported video are the same pixels.
import * as THREE from "three";
import {
  lineTimings,
  MARKS,
  outputSize,
  projectDuration,
  type Character,
  type Scene,
  type StoryProject,
} from "../types";
import { Atmosphere } from "./atmosphere";
import { frameCamera, type Subject } from "./camera";
import { buildCharacter, loadGlbCharacter, type Rig } from "./character";
import { mat, rep, textures } from "./materials";
import { buildWorld, type World } from "./world";

export type AssetLoader = (key: string) => Promise<Blob | undefined>;

interface Built {
  key: string;
  world: World;
  extras: THREE.Group;
}

const markPos = (id: string) => MARKS.find((m) => m.id === id)?.pos ?? [0, 0];
const envKey = (s: Scene) =>
  JSON.stringify([
    s.id,
    s.environment,
    s.actors.filter((a) => a.action === "sit").map((a) => a.from),
  ]);

export function sceneAt(
  project: StoryProject,
  T: number,
): { index: number; scene: Scene; t: number; start: number } | null {
  let start = 0;
  for (let i = 0; i < project.scenes.length; i++) {
    const s = project.scenes[i]!;
    if (T < start + s.duration || i === project.scenes.length - 1)
      return { index: i, scene: s, t: Math.max(0, Math.min(s.duration, T - start)), start };
    start += s.duration;
  }
  return null;
}

function wrap(g: CanvasRenderingContext2D, text: string, max: number): string[] {
  const words = (text ?? "").split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (g.measureText(next).width > max && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 4);
}

export class StoryPlayer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
  private atmosphere: Atmosphere;
  private ctx: CanvasRenderingContext2D;
  private built = new Map<string, Built>();
  private rigs = new Map<string, Rig>();
  private characters = new Map<string, Character>();
  private current: Built | null = null;
  private currentScene: Scene | null = null;
  private raf = 0;
  private scale = 1;
  project: StoryProject | null = null;
  /** Problems worth telling the user (a GLB that failed to load, etc.). */
  warnings: string[] = [];

  constructor(
    private out: HTMLCanvasElement,
    opts: { shadowSize?: number } = {},
  ) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.atmosphere = new Atmosphere(this.scene, opts.shadowSize ?? 2048);
    const ctx = out.getContext("2d");
    if (!ctx) throw new Error("Browser ini tidak bisa menggambar kanvas 2D.");
    this.ctx = ctx;
  }

  get duration() {
    return this.project ? projectDuration(this.project) : 0;
  }

  /** Preview can render below export resolution (0.4..1) to stay smooth on phones. */
  setQuality(scale: number) {
    this.scale = Math.max(0.3, Math.min(1, scale));
    this.resize();
  }

  private resize() {
    if (!this.project) return;
    const { width, height } = outputSize(this.project.aspect, this.project.resolution);
    const w = Math.round((width * this.scale) / 2) * 2;
    const h = Math.round((height * this.scale) / 2) * 2;
    if (this.out.width !== w || this.out.height !== h) {
      this.out.width = w;
      this.out.height = h;
    }
    this.renderer.setSize(w, h, false);
  }

  async setCharacters(list: Character[], getAsset: AssetLoader) {
    this.warnings = [];
    const next = new Map(list.map((c) => [c.id, c]));
    for (const [id, rig] of this.rigs) {
      const was = this.characters.get(id);
      const now = next.get(id);
      if (!now || JSON.stringify(was) !== JSON.stringify(now)) {
        rig.root.removeFromParent();
        rig.dispose();
        this.rigs.delete(id);
      }
    }
    this.characters = next;
    for (const c of list) {
      if (this.rigs.has(c.id)) continue;
      let rig: Rig | null = null;
      if (c.modelKey) {
        try {
          const blob = await getAsset(c.modelKey);
          if (!blob) throw new Error("file model tidak ada di perangkat ini");
          rig = await loadGlbCharacter(c, await blob.arrayBuffer());
        } catch (e) {
          this.warnings.push(
            `${c.name}: model 3D gagal dimuat (${e instanceof Error ? e.message : "error"}), memakai karakter bawaan.`,
          );
        }
      }
      rig ??= buildCharacter(c);
      rig.root.visible = false;
      this.scene.add(rig.root);
      this.rigs.set(c.id, rig);
    }
    this.currentScene = null;
  }

  setProject(p: StoryProject) {
    const prevSize = this.project ? `${this.project.aspect}${this.project.resolution}` : "";
    this.project = p;
    if (prevSize !== `${p.aspect}${p.resolution}`) this.resize();
    const keep = new Set(p.scenes.map(envKey));
    for (const [k, b] of this.built)
      if (!keep.has(k)) {
        b.world.group.removeFromParent();
        b.extras.removeFromParent();
        b.world.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
        this.built.delete(k);
      }
    this.current = null;
    this.currentScene = null;
  }

  /** Build every scene's world up front (used before export so cuts don't stutter). */
  prebuild() {
    for (const s of this.project?.scenes ?? []) this.worldFor(s);
  }

  private worldFor(s: Scene): Built {
    const key = envKey(s);
    let b = this.built.get(key);
    if (!b) {
      const world = buildWorld(s);
      const extras = new THREE.Group();
      // A bench under everyone who sits
      for (const a of s.actors)
        if (a.action === "sit") {
          const [x, z] = markPos(a.from);
          const bench = new THREE.Group();
          const wood = mat("#fff", { map: rep(textures.wood(), 2, 1) });
          const seat = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.5), wood);
          seat.position.y = 0.42;
          seat.castShadow = seat.receiveShadow = true;
          bench.add(seat);
          for (const lx of [-0.55, 0.55]) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.42), wood);
            leg.position.set(lx, 0.21, 0);
            leg.castShadow = true;
            bench.add(leg);
          }
          bench.position.set(Math.max(-world.clampX, Math.min(world.clampX, x)), 0, z - 0.05);
          extras.add(bench);
        }
      world.group.visible = extras.visible = false;
      this.scene.add(world.group, extras);
      b = { key, world, extras };
      this.built.set(key, b);
    }
    return b;
  }

  private enter(s: Scene) {
    const b = this.worldFor(s);
    if (this.current !== b) {
      if (this.current) this.current.world.group.visible = this.current.extras.visible = false;
      b.world.group.visible = b.extras.visible = true;
      this.current = b;
    }
    if (this.currentScene !== s) {
      this.currentScene = s;
      this.renderer.toneMappingExposure = this.atmosphere.apply(
        s.environment.time,
        s.environment.weather,
        b.world.lamps,
      );
      for (const [id, rig] of this.rigs)
        rig.root.visible = s.actors.some((a) => a.characterId === id);
    }
    return b;
  }

  /** Draw the frame at timeline time T (seconds). */
  private hidden: THREE.Object3D[] = [];
  private ray = new THREE.Raycaster();
  /** Hide scenery (trees, poles, walls) that would block the view of a character's face. */
  private clearOccluders(world: THREE.Object3D, subjects: Subject[]) {
    for (const o of this.hidden) o.visible = true;
    this.hidden = [];
    const from = this.camera.position;
    for (const s of subjects) {
      for (const target of [s.head, s.pos.clone().setY(0.9)]) {
        const dir = target.clone().sub(from);
        const len = dir.length();
        this.ray.set(from, dir.normalize());
        this.ray.far = Math.max(0, len - 0.6);
        for (const hit of this.ray.intersectObject(world, true)) {
          const o = hit.object;
          if (o.visible && !o.userData["ground"]) {
            o.visible = false;
            this.hidden.push(o);
          }
        }
      }
    }
  }

  renderAt(T: number) {
    const p = this.project;
    if (!p || !p.scenes.length) return this.blank("Belum ada adegan.");
    const at = sceneAt(p, T);
    if (!at) return;
    const { scene: s, t } = at;
    const b = this.enter(s);
    const clamp = Math.min(b.world.clampX, 7);
    const timings = lineTimings(s);
    const live = timings.find((x) => t >= x.start && t < x.end);
    const subjects: Subject[] = [];
    const positions = s.actors.map((a) => {
      const [fx0, fz0] = markPos(a.from);
      const [tx, tz] = markPos(a.to);
      let fx = fx0,
        fz = fz0;
      const moving = a.action === "walk" || a.action === "run";
      if (moving && a.from === a.to) {
        fx = fx0 - (a.action === "run" ? 5 : 3);
        fz = fz0 + 1;
      }
      const t0 = s.duration * 0.05;
      const t1 = s.duration * (a.action === "run" ? 0.7 : 0.88);
      const k = moving ? Math.min(1, Math.max(0, (t - t0) / Math.max(0.1, t1 - t0))) : 0;
      const kk = k * k * (3 - 2 * k);
      const x = Math.max(-clamp, Math.min(clamp, fx + (tx - fx) * kk));
      const z = fz + (tz - fz) * kk;
      const dist = Math.hypot(tx - fx, tz - fz);
      const speed = moving && k > 0 && k < 1 ? dist / Math.max(0.1, t1 - t0) : 0;
      return { a, x, z, speed, dir: new THREE.Vector3(tx - fx, 0, tz - fz) };
    });
    positions.forEach((p0, i) => {
      const rig = this.rigs.get(p0.a.characterId);
      if (!rig) return;
      let facing: THREE.Vector3;
      if (p0.speed > 0) facing = p0.dir.clone().normalize();
      else if (p0.a.action === "knock" || p0.a.action === "dig")
        facing = new THREE.Vector3(0, 0, -1);
      else {
        const others = positions.filter((_, j) => j !== i);
        if (others.length) {
          const c = new THREE.Vector3();
          for (const o of others) c.add(new THREE.Vector3(o.x, 0, o.z));
          c.divideScalar(others.length);
          facing = c.sub(new THREE.Vector3(p0.x, 0, p0.z)).setY(0);
          if (facing.lengthSq() < 0.01) facing = new THREE.Vector3(0, 0, 1);
          facing
            .normalize()
            .lerp(new THREE.Vector3(0, 0, 1), 0.3)
            .normalize();
        } else facing = new THREE.Vector3(0, 0, 1);
      }
      rig.root.position.set(p0.x, 0, p0.z);
      rig.root.rotation.y = Math.atan2(facing.x, facing.z);
      const speaking = !!live && live.line.speaker === p0.a.characterId;
      const lt = live ? t - live.start : 0;
      const talk = speaking
        ? Math.max(0, (Math.sin(lt * 17) + Math.sin(lt * 11.3 + 1)) / 2) *
          Math.min(1, lt * 6, (live!.end - t) * 6)
        : 0;
      rig.pose({ action: p0.a.action, expression: p0.a.expression, t, talk, speed: p0.speed });
      rig.root.updateMatrixWorld(true);
      subjects.push({
        pos: rig.root.position.clone(),
        head: rig.head.getWorldPosition(new THREE.Vector3()),
        facing,
        moving: p0.speed > 0,
        speaking,
      });
    });
    for (const o of b.world.animated) {
      const ph = (t * 2 + o.id) % 2.2;
      o.rotation.x = ph < 0.3 ? Math.sin((ph / 0.3) * Math.PI) * 0.6 : 0;
    }
    const aspect = this.out.width / this.out.height;
    const focus = frameCamera(
      this.camera,
      s.camera,
      t / s.duration,
      subjects,
      aspect,
      b.world.clampX,
    );
    this.clearOccluders(b.world.group, subjects);
    this.atmosphere.update(T, focus, s.sfx.includes("petir"));
    this.renderer.render(this.scene, this.camera);
    this.composite(at.index, t, s, live?.line);
  }

  private composite(
    index: number,
    t: number,
    s: Scene,
    line: { speaker: string; text: string } | undefined,
  ) {
    const g = this.ctx;
    const W = this.out.width;
    const H = this.out.height;
    g.drawImage(this.renderer.domElement, 0, 0, W, H);
    const base = Math.min(W, H);
    const p = this.project!;
    // Opening title
    if (index === 0 && t < 3.2) {
      const a = Math.min(1, t / 0.4, (3.2 - t) / 0.5);
      g.save();
      g.globalAlpha = a;
      g.textAlign = "center";
      g.font = `900 ${Math.round(base * 0.075)}px Inter, system-ui, sans-serif`;
      g.lineJoin = "round";
      g.lineWidth = base * 0.016;
      g.strokeStyle = "rgba(0,0,0,0.85)";
      const lines = wrap(g, p.title, W * 0.86);
      lines.forEach((l, i) => {
        const y = H * (W < H ? 0.16 : 0.18) + i * base * 0.085;
        g.strokeText(l, W / 2, y);
        g.fillStyle = "#ffd84a";
        g.fillText(l, W / 2, y);
      });
      g.restore();
    }
    // Subtitles
    if (p.subtitles && line) {
      const name =
        line.speaker === "narrator" ? "" : (this.characters.get(line.speaker)?.name ?? "");
      const fs = Math.round(base * (W < H ? 0.05 : 0.045));
      g.save();
      g.textAlign = "center";
      g.lineJoin = "round";
      g.font = `800 ${fs}px Inter, system-ui, sans-serif`;
      const rows = wrap(g, line.text, W * 0.84);
      const bottom = H * (W < H ? 0.8 : 0.9);
      const top = bottom - (rows.length - 1) * fs * 1.2;
      if (name) {
        g.font = `900 ${Math.round(fs * 0.78)}px Inter, system-ui, sans-serif`;
        g.lineWidth = fs * 0.2;
        g.strokeStyle = "rgba(0,0,0,0.9)";
        g.strokeText(name, W / 2, top - fs * 1.15);
        g.fillStyle = "#ffd84a";
        g.fillText(name, W / 2, top - fs * 1.15);
        g.font = `800 ${fs}px Inter, system-ui, sans-serif`;
      }
      rows.forEach((r, i) => {
        const y = top + i * fs * 1.2;
        g.lineWidth = fs * 0.22;
        g.strokeStyle = "rgba(0,0,0,0.92)";
        g.strokeText(r, W / 2, y);
        g.fillStyle = line.speaker === "narrator" ? "#ffffff" : "#ffffff";
        g.fillText(r, W / 2, y);
      });
      g.restore();
    }
    // Cut transitions: a quick dip to black between scenes
    const dip = 0.18;
    const fade =
      index === 0 && t < 0.35
        ? 1 - t / 0.35
        : t < dip && index > 0
          ? 1 - t / dip
          : t > s.duration - dip && index < p.scenes.length - 1
            ? 1 - (s.duration - t) / dip
            : 0;
    if (fade > 0) {
      g.fillStyle = `rgba(0,0,0,${Math.min(1, fade)})`;
      g.fillRect(0, 0, W, H);
    }
  }

  private blank(text: string) {
    const g = this.ctx;
    g.fillStyle = "#0b0d12";
    g.fillRect(0, 0, this.out.width, this.out.height);
    g.fillStyle = "#9aa3b2";
    g.textAlign = "center";
    g.font = `600 ${Math.round(Math.min(this.out.width, this.out.height) * 0.04)}px Inter, system-ui, sans-serif`;
    g.fillText(text, this.out.width / 2, this.out.height / 2);
  }

  /** Play from T0 using `clock()` (seconds since start; the audio clock when sound plays). */
  play(T0: number, clock: () => number, onFrame: (T: number) => void, onEnd: () => void) {
    this.stop();
    const total = this.duration;
    const loop = () => {
      const T = T0 + clock();
      if (T >= total) {
        this.renderAt(Math.max(0, total - 0.001));
        onFrame(total);
        this.raf = 0;
        onEnd();
        return;
      }
      this.renderAt(T);
      onFrame(T);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  dispose() {
    this.stop();
    for (const r of this.rigs.values()) r.dispose();
    this.scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
