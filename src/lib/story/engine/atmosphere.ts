// Sky, sun/moon, hemisphere light, fog, street-lamp lights, rain and stars for each time of day and weather.
import * as THREE from "three";
import type { TimeOfDay, Weather } from "../types";
import { setNight } from "./materials";

interface Look {
  skyTop: string;
  skyBottom: string;
  fog: string;
  fogNear: number;
  fogFar: number;
  sun: string;
  sunI: number;
  sunPos: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiI: number;
  exposure: number;
}

const BASE: Record<TimeOfDay, Look> = {
  day: {
    skyTop: "#4f9fe8",
    skyBottom: "#d7ecf7",
    fog: "#cfe3ee",
    fogNear: 40,
    fogFar: 170,
    sun: "#fff3dc",
    sunI: 3.0,
    sunPos: [14, 22, 12],
    hemiSky: "#cfe8ff",
    hemiGround: "#6a7f45",
    hemiI: 1.0,
    exposure: 1.0,
  },
  sunset: {
    skyTop: "#5a5fa8",
    skyBottom: "#ffb27a",
    fog: "#f2b48a",
    fogNear: 30,
    fogFar: 140,
    sun: "#ffad66",
    sunI: 2.6,
    sunPos: [-26, 7, -14],
    hemiSky: "#ffc9a0",
    hemiGround: "#4c3a2c",
    hemiI: 0.7,
    exposure: 1.05,
  },
  night: {
    skyTop: "#050b1e",
    skyBottom: "#1b2a52",
    fog: "#0e1630",
    fogNear: 18,
    fogFar: 90,
    sun: "#a9c0ff",
    sunI: 0.55,
    sunPos: [-10, 18, 8],
    hemiSky: "#3a4a80",
    hemiGround: "#0b0f1a",
    hemiI: 0.45,
    exposure: 1.15,
  },
};

function skyTexture(top: string, bottom: string): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, top);
  grad.addColorStop(0.75, bottom);
  grad.addColorStop(1, bottom);
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const mix = (a: string, b: string, k: number) =>
  "#" + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();

export class Atmosphere {
  readonly group = new THREE.Group();
  readonly sun = new THREE.DirectionalLight();
  readonly hemi = new THREE.HemisphereLight();
  private lampLights: THREE.PointLight[] = [];
  private rain: THREE.LineSegments;
  private rainBase: Float32Array;
  private stars: THREE.Points;
  private clouds = new THREE.Group();
  private skyTex: THREE.Texture | null = null;
  private flash = 0;
  weather: Weather = "clear";
  time: TimeOfDay = "day";

  constructor(
    private scene: THREE.Scene,
    shadowSize = 2048,
  ) {
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -22;
    cam.right = cam.top = 22;
    cam.near = 1;
    cam.far = 90;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.group.add(this.sun, this.sun.target, this.hemi);
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight("#ffcf80", 0, 14, 1.6);
      this.lampLights.push(l);
      this.group.add(l);
    }
    // Rain: 2400 streaks in a box that follows the camera target
    const n = 2400;
    const pos = new Float32Array(n * 6);
    this.rainBase = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      this.rainBase[i * 3] = (Math.random() - 0.5) * 34;
      this.rainBase[i * 3 + 1] = Math.random() * 14;
      this.rainBase[i * 3 + 2] = (Math.random() - 0.5) * 30;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ color: "#c9d6e6", transparent: true, opacity: 0.55 }),
    );
    this.rain.frustumCulled = false;
    this.group.add(this.rain);
    const sp = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.random() * 0.45 * Math.PI;
      sp[i * 3] = Math.cos(th) * Math.cos(ph) * 160;
      sp[i * 3 + 1] = Math.sin(ph) * 160 + 10;
      sp[i * 3 + 2] = Math.sin(th) * Math.cos(ph) * 160;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ color: "#ffffff", size: 0.6, sizeAttenuation: true, fog: false }),
    );
    this.group.add(this.stars);
    const cloudM = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 1,
      transparent: true,
      opacity: 0.92,
    });
    for (let i = 0; i < 14; i++) {
      const c = new THREE.Group();
      for (let k = 0; k < 5; k++) {
        const s = new THREE.Mesh(new THREE.IcosahedronGeometry(3 + Math.random() * 3, 1), cloudM);
        s.position.set(k * 3.2 - 6, Math.random() * 1.5, Math.random() * 2);
        c.add(s);
      }
      c.position.set(-120 + i * 18, 34 + Math.random() * 14, -60 - Math.random() * 60);
      this.clouds.add(c);
    }
    this.group.add(this.clouds);
    scene.add(this.group);
  }

  apply(time: TimeOfDay, weather: Weather, lamps: THREE.Vector3[]) {
    this.time = time;
    this.weather = weather;
    this.flash = 0;
    const b = { ...BASE[time] };
    const grey = weather === "clear" ? 0 : weather === "cloudy" ? 0.6 : 0.8;
    if (grey) {
      const g1 = time === "night" ? "#1a2030" : "#8f99a5";
      const g2 = time === "night" ? "#2a3142" : "#b9c1c9";
      b.skyTop = mix(b.skyTop, g1, grey);
      b.skyBottom = mix(b.skyBottom, g2, grey);
      b.fog = mix(b.fog, g2, grey);
      b.fogNear *= 0.6;
      b.fogFar *= weather === "rain" ? 0.45 : 0.7;
      b.sunI *= weather === "rain" ? 0.25 : 0.4;
      b.hemiI *= 1.25;
    }
    this.skyTex?.dispose();
    this.skyTex = skyTexture(b.skyTop, b.skyBottom);
    this.scene.background = this.skyTex;
    this.scene.fog = new THREE.Fog(b.fog, b.fogNear, b.fogFar);
    this.sun.color.set(b.sun);
    this.sun.intensity = b.sunI;
    this.sun.position.set(...b.sunPos);
    this.sun.shadow.radius = grey ? 6 : 2;
    this.hemi.color.set(b.hemiSky);
    this.hemi.groundColor.set(b.hemiGround);
    this.hemi.intensity = b.hemiI;
    const night = time === "night";
    setNight(night || (time === "sunset" && weather !== "clear"), night ? 1.6 : 0.6);
    this.lampLights.forEach((l, i) => {
      const p = lamps[i];
      l.intensity = p && (night || weather === "rain") ? (night ? 18 : 6) : 0;
      if (p) l.position.copy(p);
    });
    this.stars.visible = night && weather === "clear";
    this.clouds.visible = time !== "night" || weather !== "clear";
    this.clouds.children.forEach((c) =>
      ((c.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).color.set(
        grey
          ? time === "night"
            ? "#2a2f3a"
            : "#9aa3ad"
          : time === "sunset"
            ? "#ffd2b0"
            : "#ffffff",
      ),
    );
    this.rain.visible = weather === "rain";
    return b.exposure;
  }

  /** Per frame: rain streaks fall (deterministic from t), clouds drift, the sun's shadow follows the action. */
  update(t: number, focus: THREE.Vector3, lightning: boolean) {
    const sunOffset = BASE[this.time].sunPos;
    this.sun.position.set(focus.x + sunOffset[0], sunOffset[1], focus.z + sunOffset[2]);
    this.sun.target.position.copy(focus);
    this.clouds.position.x = (t * 0.6) % 40;
    if (this.rain.visible) {
      const pos = this.rain.geometry.attributes["position"] as THREE.BufferAttribute;
      const a = pos.array as Float32Array;
      const n = this.rainBase.length / 3;
      for (let i = 0; i < n; i++) {
        const x = this.rainBase[i * 3]! + focus.x;
        const z = this.rainBase[i * 3 + 2]! + focus.z;
        const y = 14 - ((this.rainBase[i * 3 + 1]! + t * 16) % 14);
        a.set([x, y, z, x - 0.04, y - 0.55, z], i * 6);
      }
      pos.needsUpdate = true;
    }
    // Lightning: two quick flashes around 1 s into the scene
    const f = lightning ? (t > 1 && t < 1.08) || (t > 1.2 && t < 1.32) : false;
    if (f !== !!this.flash) {
      this.flash = f ? 1 : 0;
      this.hemi.intensity += f ? 3 : -3;
    }
  }
}
