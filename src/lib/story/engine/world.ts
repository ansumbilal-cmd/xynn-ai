// Procedural Indonesian environments: tiled-roof houses with terraces, fences, gardens, alleys, rice fields,
// pos ronda and warung, utility poles, props. Seeded, so a scene always rebuilds the same way.
import * as THREE from "three";
import type { EnvKind, PropId, Scene } from "../types";
import { mat, rep, rng, textures } from "./materials";

type R = () => number;
const WALLS = [
  "#f1e6cf",
  "#e9dcc0",
  "#dfe8d8",
  "#f4d9c6",
  "#d9e4ec",
  "#efe3a8",
  "#e6d3e6",
  "#cfe3cf",
];
const TRIMS = ["#7a4b2a", "#2e5e4e", "#3f5f8a", "#8a3b2e", "#5b4a3a"];

function add(
  parent: THREE.Object3D,
  mesh: THREE.Mesh,
  x = 0,
  y = 0,
  z = 0,
  cast = true,
): THREE.Mesh {
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
const B = (w: number, h: number, d: number, m: THREE.Material) =>
  new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
const C = (rt: number, rb: number, h: number, m: THREE.Material, seg = 10) =>
  new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);

/** Hip roof (limasan) from a 4-sided cone, stretched to the house footprint. */
function hipRoof(w: number, d: number, h: number, color = "#b3532f"): THREE.Mesh {
  const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1);
  g.rotateY(Math.PI / 4);
  const m = new THREE.Mesh(g, mat(color, { map: rep(textures.tiles(), 3), rough: 0.85 }));
  m.scale.set(w * 1.12, h, d * 1.12);
  return m;
}

function windowMesh(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  trim: string,
  rot = 0,
) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rot;
  add(g, B(0.9, 1.0, 0.06, mat(trim, { rough: 0.7 })));
  add(
    g,
    B(0.75, 0.85, 0.07, mat("#2b3a44", { rough: 0.15, metal: 0.3, emissive: "#ffcf7a" })),
    0,
    0,
    0.01,
    false,
  );
  add(g, B(0.04, 0.85, 0.09, mat(trim)), 0, 0, 0.02);
  add(g, B(0.75, 0.04, 0.09, mat(trim)), 0, 0.1, 0.02);
  // Jalusi (vent) above the window
  add(g, B(0.9, 0.18, 0.06, mat(trim)), 0, 0.68, 0);
  parent.add(g);
}

/** Classic Indonesian house: walls, limasan tile roof, teras with pillars, wooden door, windows. */
export function house(
  r: R,
  opts: { w?: number; d?: number; wall?: string; trim?: string; modern?: boolean } = {},
): THREE.Group {
  const g = new THREE.Group();
  const w = opts.w ?? 6 + r() * 2;
  const d = opts.d ?? 5 + r() * 1.5;
  const h = 2.9;
  const wall = opts.wall ?? WALLS[Math.floor(r() * WALLS.length)]!;
  const trim = opts.trim ?? TRIMS[Math.floor(r() * TRIMS.length)]!;
  // Plinth + walls
  add(
    g,
    B(w + 0.2, 0.35, d + 0.2, mat("#8f8a80", { map: rep(textures.concrete(), 2) })),
    0,
    0.17,
    0,
  );
  add(g, B(w, h, d, mat(wall, { rough: 0.95 })), 0, 0.35 + h / 2, 0);
  // Bottom wall band (keramik / batu alam)
  add(
    g,
    B(w + 0.02, 0.6, d + 0.02, mat("#7e776b", { map: rep(textures.brick(), 3, 1) })),
    0,
    0.65,
    0,
  );
  // Roof
  const roof = hipRoof(w, d, opts.modern ? 1.2 : 1.9, opts.modern ? "#4a4e57" : "#b3532f");
  add(g, roof, 0, 0.35 + h + (opts.modern ? 0.6 : 0.95), 0);
  add(g, B(w + 0.9, 0.12, d + 0.9, mat(trim)), 0, 0.35 + h + 0.02, 0);
  // Teras: floor, pillars and a small sloped roof
  const tz = d / 2 + 1.1;
  add(
    g,
    B(w * 0.75, 0.3, 2.2, mat("#c9c1b2", { map: rep(textures.concrete(), 3, 1) })),
    0,
    0.15,
    d / 2 + 1.1,
  );
  for (const px of [-w * 0.34, w * 0.34])
    add(g, C(0.12, 0.12, h, mat("#f3efe6")), px, 0.3 + h / 2, tz + 0.9);
  const teras = B(
    w * 0.82,
    0.12,
    2.6,
    mat(opts.modern ? "#4a4e57" : "#b3532f", { map: rep(textures.tiles(), 3, 1) }),
  );
  teras.rotation.x = 0.18;
  add(g, teras, 0, 0.3 + h + 0.15, tz);
  // Door + windows
  const doorG = new THREE.Group();
  doorG.position.set(0, 0.35, d / 2 + 0.01);
  add(doorG, B(1.15, 2.2, 0.08, mat(trim)), 0, 1.1, 0);
  add(doorG, B(0.95, 2.05, 0.1, mat("#fff", { map: rep(textures.wood(), 1, 2) })), 0, 1.05, 0.01);
  add(
    doorG,
    new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 8, 6),
      mat("#d4b24c", { metal: 0.8, rough: 0.3 }),
    ),
    0.35,
    1.05,
    0.08,
  );
  g.add(doorG);
  for (const wx of [-w * 0.3, w * 0.3]) windowMesh(g, wx, 1.75, d / 2 + 0.02, trim);
  windowMesh(g, w / 2 + 0.02, 1.75, 0, trim, Math.PI / 2);
  windowMesh(g, -w / 2 - 0.02, 1.75, 0, trim, -Math.PI / 2);
  // Teras lamp
  add(
    g,
    new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), mat("#fff6d8", { emissive: "#ffd27a" })),
    0,
    0.3 + h - 0.15,
    d / 2 + 0.3,
    false,
  );
  g.userData["doorZ"] = d / 2 + 2.2;
  return g;
}

export function fence(
  len: number,
  kind: "wood" | "iron" | "bamboo",
  gate: [number, number] | null = null,
): THREE.Group {
  const g = new THREE.Group();
  const post = kind === "iron" ? mat("#e5e1d8") : mat("#fff", { map: rep(textures.wood(), 1) });
  const slat =
    kind === "iron"
      ? mat("#2b2d33", { metal: 0.6, rough: 0.4 })
      : kind === "bamboo"
        ? mat("#c9a65a", { rough: 0.9 })
        : mat("#f2eee4", { rough: 0.9 });
  const h = kind === "iron" ? 1.3 : 1.0;
  for (let x = -len / 2; x <= len / 2 + 0.01; x += kind === "iron" ? 2.4 : 0.22) {
    if (gate && x > gate[0] && x < gate[1]) continue;
    if (kind === "iron") add(g, B(0.35, h + 0.2, 0.35, post), x, (h + 0.2) / 2, 0);
    else add(g, B(0.09, h, 0.05, slat), x, h / 2, 0);
  }
  if (kind === "iron") {
    for (let x = -len / 2; x < len / 2; x += 0.16)
      if (!(gate && x > gate[0] && x < gate[1]))
        add(g, B(0.03, h - 0.3, 0.03, slat), x, h / 2 + 0.05, 0, false);
    add(
      g,
      B(len, 0.35, 0.3, mat("#fff", { map: rep(textures.brick(), len / 2, 0.5) })),
      0,
      0.17,
      0,
    );
  } else
    for (const y of [0.3, 0.75]) {
      const segs: [number, number][] = gate
        ? [
            [-len / 2, gate[0]],
            [gate[1], len / 2],
          ]
        : [[-len / 2, len / 2]];
      for (const [a, b] of segs) add(g, B(b - a, 0.06, 0.04, slat), (a + b) / 2, y, -0.04);
    }
  return g;
}

export function tree(r: R, kind: "mango" | "banana" | "palm" | "bush" = "mango"): THREE.Group {
  const g = new THREE.Group();
  const bark = mat("#6b4a2f", { rough: 1 });
  if (kind === "mango") {
    const h = 2.2 + r() * 1.2;
    add(g, C(0.16, 0.26, h, bark, 8), 0, h / 2, 0);
    const leaf = [mat("#3f7a2e"), mat("#4c8a35"), mat("#356b27")];
    for (let i = 0; i < 7; i++) {
      const s = 1.0 + r() * 0.8;
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), leaf[i % 3]);
      add(g, m, (r() - 0.5) * 2.4, h + 0.6 + r() * 1.4, (r() - 0.5) * 2.4);
    }
  } else if (kind === "banana") {
    const h = 2 + r() * 0.8;
    add(g, C(0.12, 0.18, h, mat("#7b8f3e"), 8), 0, h / 2, 0);
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.Mesh(
        new THREE.PlaneGeometry(0.55, 2.1, 1, 4),
        mat(i % 2 ? "#5f9e3a" : "#77b347", { side: THREE.DoubleSide }),
      );
      const pos = leaf.geometry.attributes["position"]!;
      for (let k = 0; k < pos.count; k++) pos.setZ(k, -Math.pow(pos.getY(k) / 1.05, 2) * 0.35);
      leaf.geometry.computeVertexNormals();
      leaf.geometry.translate(0, 1.05, 0);
      const holder = new THREE.Group();
      holder.position.y = h;
      holder.rotation.set(0, (i / 6) * Math.PI * 2, 0.9 + r() * 0.3);
      holder.add(leaf);
      leaf.castShadow = true;
      g.add(holder);
    }
  } else if (kind === "palm") {
    const h = 6 + r() * 3;
    const bend = (r() - 0.5) * 0.25;
    for (let i = 0; i < 8; i++) {
      const seg = C(
        0.17 - i * 0.008,
        0.19 - i * 0.008,
        h / 8 + 0.05,
        mat(i % 2 ? "#8a7356" : "#7a6449"),
        8,
      );
      add(g, seg, Math.sin(bend * i) * i * 0.2, (h / 8) * (i + 0.5), 0);
    }
    const top = new THREE.Group();
    top.position.set(Math.sin(bend * 8) * 1.6, h, 0);
    for (let i = 0; i < 9; i++) {
      const leaf = new THREE.Mesh(
        new THREE.PlaneGeometry(0.5, 3.2, 1, 5),
        mat("#4f8f34", { side: THREE.DoubleSide }),
      );
      const pos = leaf.geometry.attributes["position"]!;
      for (let k = 0; k < pos.count; k++)
        pos.setZ(k, -Math.pow((pos.getY(k) + 1.6) / 3.2, 2) * 1.2);
      leaf.geometry.computeVertexNormals();
      leaf.geometry.translate(0, 1.6, 0);
      const h2 = new THREE.Group();
      h2.rotation.set(0, (i / 9) * Math.PI * 2, 1.1);
      h2.add(leaf);
      leaf.castShadow = true;
      top.add(h2);
    }
    for (let i = 0; i < 4; i++)
      add(
        top,
        new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), mat("#6d7a2a")),
        Math.cos(i * 1.6) * 0.25,
        -0.15,
        Math.sin(i * 1.6) * 0.25,
      );
    g.add(top);
  } else {
    const leaf = mat(r() > 0.5 ? "#4b8a36" : "#3c7a2c");
    for (let i = 0; i < 3; i++)
      add(
        g,
        new THREE.Mesh(new THREE.IcosahedronGeometry(0.45 + r() * 0.25, 1), leaf),
        (r() - 0.5) * 0.7,
        0.4,
        (r() - 0.5) * 0.5,
      );
    if (r() > 0.5)
      for (let i = 0; i < 5; i++)
        add(
          g,
          new THREE.Mesh(
            new THREE.SphereGeometry(0.07, 6, 4),
            mat(["#e84a5f", "#ffcc33", "#ffffff"][i % 3]!),
          ),
          (r() - 0.5) * 0.9,
          0.6 + r() * 0.3,
          0.3 + r() * 0.2,
          false,
        );
  }
  return g;
}

function pole(): THREE.Group {
  const g = new THREE.Group();
  add(g, C(0.1, 0.14, 8, mat("#8d8f93", { metal: 0.3, rough: 0.6 })), 0, 4, 0);
  add(g, B(1.6, 0.1, 0.1, mat("#55585e")), 0, 7.4, 0);
  return g;
}
function wire(a: THREE.Vector3, b: THREE.Vector3): THREE.Line {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const p = a.clone().lerp(b, t);
    p.y -= Math.sin(t * Math.PI) * 0.6;
    pts.push(p);
  }
  return new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color: "#1d1d1f" }),
  );
}

export function streetLamp(): THREE.Group {
  const g = new THREE.Group();
  add(g, C(0.06, 0.09, 4.2, mat("#5a5d63", { metal: 0.4, rough: 0.5 })), 0, 2.1, 0);
  add(g, B(0.9, 0.06, 0.06, mat("#5a5d63")), 0.4, 4.1, 0);
  add(g, B(0.35, 0.12, 0.2, mat("#fff4cc", { emissive: "#ffd27a" })), 0.82, 4.0, 0, false);
  g.userData["light"] = new THREE.Vector3(0.82, 3.85, 0);
  return g;
}

function motor(color = "#c0392b"): THREE.Group {
  const g = new THREE.Group();
  const wheel = (z: number) => {
    const w = new THREE.Mesh(
      new THREE.TorusGeometry(0.26, 0.08, 8, 16),
      mat("#1b1b1d", { rough: 0.6 }),
    );
    w.rotation.y = Math.PI / 2;
    add(g, w, 0, 0.3, z);
    add(
      g,
      C(0.12, 0.12, 0.08, mat("#b8b8bc", { metal: 0.8, rough: 0.3 })).rotateZ(
        Math.PI / 2,
      ) as THREE.Mesh,
      0,
      0.3,
      z,
    );
  };
  wheel(0.62);
  wheel(-0.6);
  add(g, B(0.32, 0.35, 1.0, mat(color, { rough: 0.35, metal: 0.2 })), 0, 0.62, -0.1);
  add(g, B(0.3, 0.12, 0.6, mat("#1e1e22")), 0, 0.86, -0.25);
  add(g, B(0.28, 0.7, 0.12, mat(color, { rough: 0.35 })), 0, 0.75, 0.55);
  add(g, B(0.7, 0.05, 0.05, mat("#2a2a2e")), 0, 1.1, 0.5);
  add(
    g,
    new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), mat("#fffbe0", { emissive: "#fff2b0" })),
    0,
    1.0,
    0.63,
    false,
  );
  return g;
}

function bench(): THREE.Group {
  const g = new THREE.Group();
  const wood = mat("#fff", { map: rep(textures.wood(), 2, 1) });
  add(g, B(1.6, 0.08, 0.45, wood), 0, 0.42, 0);
  for (const x of [-0.7, 0.7])
    for (const z of [-0.18, 0.18]) add(g, B(0.07, 0.42, 0.07, wood), x, 0.21, z);
  return g;
}

function chicken(r: R): THREE.Group {
  const g = new THREE.Group();
  const col = r() > 0.5 ? "#f3efe6" : "#a8552b";
  add(g, new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), mat(col)), 0, 0.25, 0).scale.set(
    1,
    0.9,
    1.3,
  );
  add(g, new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mat(col)), 0, 0.42, 0.16);
  add(g, B(0.03, 0.06, 0.06, mat("#d62d20")), 0, 0.52, 0.16);
  add(
    g,
    new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.07, 6).rotateX(Math.PI / 2), mat("#e8b23a")),
    0,
    0.42,
    0.26,
  );
  add(
    g,
    new THREE.Mesh(
      new THREE.ConeGeometry(0.1, 0.2, 6).rotateX(-0.9),
      mat(col === "#f3efe6" ? "#2b2b2b" : "#3d2a1a"),
    ),
    0,
    0.34,
    -0.2,
  );
  for (const x of [-0.05, 0.05]) add(g, C(0.012, 0.012, 0.16, mat("#e8b23a")), x, 0.08, 0);
  g.userData["peck"] = true;
  return g;
}

function prop(id: PropId, r: R): THREE.Object3D {
  const g = new THREE.Group();
  switch (id) {
    case "patok":
      // A row of red-white boundary stakes along the land line (x = 3.2)
      for (let i = 0; i < 5; i++) {
        const p = new THREE.Group();
        add(p, B(0.14, 0.5, 0.14, mat("#efefe9")), 0, 0.25, 0);
        add(p, B(0.15, 0.14, 0.15, mat("#c62828")), 0, 0.45, 0);
        p.position.set(3.2, 0, -3 + i * 1.5);
        g.add(p);
      }
      break;
    case "motor":
      g.add(motor(["#c0392b", "#1f4e9c", "#1d1d1d"][Math.floor(r() * 3)]!));
      g.position.set(-4.2, 0, -1.2);
      g.rotation.y = 0.5;
      return g;
    case "sepeda": {
      for (const z of [0.5, -0.5]) {
        const w = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.03, 6, 20), mat("#222"));
        w.rotation.y = Math.PI / 2;
        add(g, w, 0, 0.36, z);
      }
      const frame = mat("#2e7d6b", { metal: 0.4, rough: 0.4 });
      add(g, B(0.04, 0.04, 1.0, frame), 0, 0.6, 0).rotation.x = 0.2;
      add(g, B(0.04, 0.5, 0.04, frame), 0, 0.6, -0.2);
      add(g, B(0.5, 0.04, 0.04, mat("#333")), 0, 0.95, 0.42);
      g.position.set(4.3, 0, -0.5);
      g.rotation.y = -0.4;
      return g;
    }
    case "bangku":
      g.add(bench());
      g.position.set(-3.6, 0, 1.0);
      g.rotation.y = 0.3;
      return g;
    case "meja": {
      const wood = mat("#fff", { map: rep(textures.wood(), 1) });
      add(g, B(1.2, 0.06, 0.8, wood), 0, 0.75, 0);
      for (const x of [-0.5, 0.5])
        for (const z of [-0.3, 0.3]) add(g, B(0.06, 0.75, 0.06, wood), x, 0.37, z);
      add(g, C(0.05, 0.04, 0.12, mat("#f2f2f2", { rough: 0.2 })), 0.2, 0.84, 0.1);
      add(g, C(0.05, 0.04, 0.12, mat("#f2f2f2", { rough: 0.2 })), -0.25, 0.84, -0.1);
      g.position.set(3.8, 0, -2.2);
      return g;
    }
    case "gerobak": {
      add(g, B(1.6, 0.8, 0.9, mat("#3a7bd5")), 0, 0.9, 0);
      add(g, B(1.7, 0.06, 1.0, mat("#d6d2c8")), 0, 1.33, 0);
      add(g, B(1.7, 0.05, 1.0, mat("#d84343")), 0, 2.1, 0);
      for (const x of [-0.8, 0.8]) add(g, B(0.05, 0.8, 0.05, mat("#888")), x, 1.7, 0.45);
      for (const z of [-0.45, 0.45]) {
        const w = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.06, 6, 16), mat("#222"));
        add(g, w, 0.4, 0.3, z);
      }
      g.position.set(-5, 0, 2.6);
      g.rotation.y = 0.3;
      return g;
    }
    case "jemuran": {
      const poleM = mat("#8d8f93");
      for (const x of [-1.4, 1.4]) add(g, C(0.03, 0.03, 1.9, poleM), x, 0.95, 0);
      const cols = ["#e84a5f", "#2f6db3", "#f2d14b", "#ffffff", "#4caf50"];
      for (let i = 0; i < 5; i++)
        add(
          g,
          new THREE.Mesh(
            new THREE.PlaneGeometry(0.42, 0.62),
            mat(cols[i]!, { side: THREE.DoubleSide }),
          ),
          -1.1 + i * 0.55,
          1.5,
          0,
        );
      g.add(wire(new THREE.Vector3(-1.4, 1.85, 0), new THREE.Vector3(1.4, 1.85, 0)));
      g.position.set(-4.5, 0, -3.3);
      return g;
    }
    case "pot":
      for (let i = 0; i < 4; i++) {
        const p = new THREE.Group();
        add(p, C(0.2, 0.15, 0.35, mat("#a0522d")), 0, 0.17, 0);
        p.add(
          tree(r, "bush")
            .translateY(0.1)
            .rotateY(r() * 3),
        );
        p.scale.setScalar(0.7);
        p.position.set(-2.2 + i * 1.4, 0, -3.9);
        g.add(p);
      }
      return g;
    case "cangkul": {
      add(g, C(0.03, 0.03, 1.2, mat("#8a5a33")), 0, 0.6, 0).rotation.z = 0.35;
      add(g, B(0.25, 0.3, 0.03, mat("#6f7277", { metal: 0.6, rough: 0.5 })), -0.22, 0.12, 0);
      g.position.set(2.6, 0, -1.8);
      return g;
    }
    case "lampu":
      g.add(streetLamp());
      g.position.set(-6.5, 0, 3.2);
      return g;
    case "kentongan": {
      add(g, C(0.04, 0.04, 2.2, mat("#8a5a33")), -0.4, 1.1, 0);
      add(g, C(0.04, 0.04, 2.2, mat("#8a5a33")), 0.4, 1.1, 0);
      add(g, B(1.0, 0.06, 0.06, mat("#8a5a33")), 0, 2.15, 0);
      add(g, C(0.14, 0.14, 0.7, mat("#b8894a")), 0, 1.6, 0);
      g.position.set(5.6, 0, -2);
      return g;
    }
    case "ayam":
      for (let i = 0; i < 3; i++) {
        const c = chicken(r);
        c.position.set(4 + r() * 2, 0, 0.5 + r() * 2);
        c.rotation.y = r() * 6;
        g.add(c);
      }
      return g;
  }
  return g;
}

function riceField(r: R): THREE.Group {
  const g = new THREE.Group();
  const water = mat("#7ea7a8", { rough: 0.15, metal: 0.1 });
  for (let i = 0; i < 6; i++)
    for (const side of [-1, 1]) {
      const plot = new THREE.Group();
      add(plot, B(7, 0.08, 6, water), 0, 0.02, 0, false);
      // Rows of young rice
      const rows = new THREE.InstancedMesh(
        new THREE.ConeGeometry(0.08, 0.45, 4),
        mat(r() > 0.3 ? "#6fae3d" : "#a6c24a"),
        260,
      );
      const m = new THREE.Matrix4();
      let k = 0;
      for (let x = -3.2; x <= 3.2 && k < 260; x += 0.5)
        for (let z = -2.7; z <= 2.7 && k < 260; z += 0.5)
          rows.setMatrixAt(k++, m.makeTranslation(x + (r() - 0.5) * 0.08, 0.25, z));
      rows.count = k;
      rows.castShadow = true;
      plot.add(rows);
      // Pematang (dikes)
      add(
        plot,
        B(7.4, 0.25, 0.4, mat("#7a6a45", { map: rep(textures.dirt(), 3, 1) })),
        0,
        0.1,
        3.1,
      );
      add(
        plot,
        B(0.4, 0.25, 6.4, mat("#7a6a45", { map: rep(textures.dirt(), 1, 3) })),
        3.6,
        0.1,
        0,
      );
      plot.position.set(side * 5.3, 0, -6.5 - i * 6.4);
      g.add(plot);
    }
  // Gubuk (hut) on stilts
  const hut = new THREE.Group();
  const bamboo = mat("#c9a65a");
  for (const x of [-1, 1]) for (const z of [-1, 1]) add(hut, C(0.07, 0.07, 2.4, bamboo), x, 1.2, z);
  add(hut, B(2.3, 0.1, 2.3, mat("#fff", { map: rep(textures.wood(), 2) })), 0, 0.8, 0);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.1, 1.2, 4), mat("#9c8048", { rough: 1 }));
  roof.rotation.y = Math.PI / 4;
  add(hut, roof, 0, 3.0, 0);
  hut.position.set(-7.5, 0, -11);
  g.add(hut);
  return g;
}

function mountains(r: R): THREE.Group {
  const g = new THREE.Group();
  const cols = ["#6c8fa8", "#7d9cb2", "#5d7f98"];
  for (let i = 0; i < 7; i++) {
    const h = 18 + r() * 22;
    const m = new THREE.Mesh(
      new THREE.ConeGeometry(18 + r() * 14, h, 7),
      mat(cols[i % 3]!, { rough: 1 }),
    );
    m.position.set(-90 + i * 30 + r() * 10, h / 2 - 2, -95 - r() * 25);
    g.add(m);
  }
  return g;
}

/** Choose a base kit for a custom description. */
export function kitFor(kind: EnvKind, description: string): Exclude<EnvKind, "custom"> {
  if (kind !== "custom") return kind;
  const d = description.toLowerCase();
  if (/sawah|kebun|ladang|tanah|empang|hutan/.test(d)) return "farm";
  if (/gang|lorong|kampung padat/.test(d)) return "alley";
  if (/garasi|bengkel|motor|mobil/.test(d)) return "garage";
  if (/pasar|warung|pos ronda|masjid|musala|lapangan|balai|sekolah/.test(d)) return "public";
  if (/perumahan|kompleks|cluster|kota/.test(d)) return "neighborhood";
  return "village";
}

export interface World {
  group: THREE.Group;
  lamps: THREE.Vector3[];
  /** Objects with a small idle animation (chickens pecking, leaves). */
  animated: THREE.Object3D[];
  kit: Exclude<EnvKind, "custom">;
  /** Marks override for narrow sets (the alley). */
  clampX: number;
}

export function buildWorld(scene: Scene): World {
  const r = rng(`${scene.environment.kind}|${scene.environment.description}|${scene.id}`);
  const kit = kitFor(scene.environment.kind, scene.environment.description);
  const g = new THREE.Group();
  const lamps: THREE.Vector3[] = [];
  const animated: THREE.Object3D[] = [];

  // Ground
  const groundTex = kit === "farm" ? textures.grass() : textures.grass();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 260),
    mat("#fff", { map: groundTex, rough: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.userData["ground"] = true;
  g.add(ground);
  g.add(mountains(r));

  const place = (o: THREE.Object3D, x: number, z: number, ry = 0) => {
    o.position.set(x, o.position.y, z);
    o.rotation.y = ry;
    g.add(o);
    return o;
  };
  const roadAt = (z: number, width: number, asphalt: boolean) => {
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(160, width),
      mat("#fff", {
        map: rep(asphalt ? textures.asphalt() : textures.dirt(), 40, width / 4),
        rough: 0.95,
      }),
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.012, z);
    road.receiveShadow = true;
    g.add(road);
    if (asphalt)
      for (let x = -70; x < 70; x += 4) {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.12), mat("#f2f2ea"));
        line.rotation.x = -Math.PI / 2;
        line.position.set(x, 0.02, z);
        g.add(line);
      }
  };
  const yard = (w: number, d: number, z: number, tex = textures.dirt()) => {
    const y = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      mat("#fff", { map: rep(tex, w / 3, d / 3), rough: 1 }),
    );
    y.rotation.x = -Math.PI / 2;
    y.position.set(0, 0.008, z);
    y.receiveShadow = true;
    g.add(y);
  };
  const poles = (z: number) => {
    const ps = [-24, -8, 8, 24].map((x) => {
      place(pole(), x, z);
      return x;
    });
    for (let i = 0; i < ps.length - 1; i++)
      for (const dy of [0, 0.35, -0.3])
        g.add(
          wire(new THREE.Vector3(ps[i]!, 7.4 + dy, z), new THREE.Vector3(ps[i + 1]!, 7.4 + dy, z)),
        );
  };

  let clampX = 30;
  if (kit === "village" || kit === "garage" || kit === "neighborhood") {
    const modern = kit === "neighborhood";
    yard(18, 9, -0.5, modern ? textures.concrete() : textures.dirt());
    const main = house(r, { modern });
    place(main, 0, -7.6);
    if (kit === "garage") {
      const port = new THREE.Group();
      for (const x of [-1.6, 1.6])
        for (const z of [-1.8, 1.8])
          add(port, C(0.08, 0.08, 2.7, mat("#4a4e57", { metal: 0.5 })), x, 1.35, z);
      add(port, B(3.6, 0.08, 4.2, mat("#6f747c", { metal: 0.3, rough: 0.5 })), 0, 2.75, 0);
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(3.6, 4.2),
        mat("#fff", { map: rep(textures.concrete(), 2) }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = 0.02;
      port.add(floor);
      port.add(motor("#1f4e9c").translateZ(0.4));
      place(port, 5.6, -5.6);
    }
    for (const side of [-1, 1]) place(house(r, { modern }), side * 12.5, -8.2 - r() * 1.5);
    for (const side of [-1, 1])
      place(house(r, { modern, w: 7 }), side * 7 + (r() - 0.5) * 3, -20 - r() * 3);
    place(house(r, { modern }), 0, -22);
    place(fence(16, modern ? "iron" : r() > 0.5 ? "wood" : "bamboo", [-1.6, 1.6]), 0, 3.7);
    for (const side of [-1, 1])
      place(fence(9, modern ? "iron" : "wood"), side * 8.5, -0.7, Math.PI / 2);
    roadAt(6.2, modern ? 5 : 3.6, modern || r() > 0.4);
    poles(8.8);
    place(tree(r, "mango"), -5.6, -2.8);
    place(tree(r, "banana"), 6.4, -2.4);
    place(tree(r, "banana"), -7.2, 1.5);
    for (let i = 0; i < 5; i++) place(tree(r, "palm"), -30 + i * 14 + r() * 4, -30 - r() * 10);
    for (let i = 0; i < 6; i++) place(tree(r, "bush"), -6 + i * 2.4 + r() * 0.5, 3.1);
    if (modern) {
      for (const x of [-9, 9]) {
        const l = place(streetLamp(), x, 4.6);
        lamps.push(new THREE.Vector3(x + 0.82, 3.85, 4.6));
        void l;
      }
    }
  } else if (kit === "alley") {
    clampX = 2.2;
    const path = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 60),
      mat("#fff", { map: rep(textures.concrete(), 2, 20) }),
    );
    path.rotation.x = -Math.PI / 2;
    path.position.set(0, 0.01, -14);
    path.receiveShadow = true;
    g.add(path);
    for (const side of [-1, 1])
      for (let i = 0; i < 6; i++) {
        const h = house(r, { w: 5.2, d: 5 });
        h.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
        h.position.set(side * 6.2, 0, 4 - i * 6.2);
        g.add(h);
      }
    for (let i = 0; i < 6; i++) {
      const p = tree(r, "bush");
      p.scale.setScalar(0.6);
      place(p, (i % 2 ? 1 : -1) * 2.7, 3 - i * 3.5);
    }
    for (let z = 2; z > -30; z -= 7)
      g.add(wire(new THREE.Vector3(-3.6, 5.2, z), new THREE.Vector3(3.6, 5.6, z - 3)));
    const lampA = streetLamp();
    lampA.scale.setScalar(0.8);
    place(lampA, -2.9, -5);
    lamps.push(new THREE.Vector3(-2.2, 3.1, -5));
  } else if (kit === "farm") {
    const path = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 80),
      mat("#fff", { map: rep(textures.dirt(), 1, 26) }),
    );
    path.rotation.x = -Math.PI / 2;
    path.position.set(0, 0.012, -20);
    g.add(path);
    yard(14, 8, 0, textures.dirt());
    g.add(riceField(r));
    for (let i = 0; i < 8; i++)
      place(tree(r, "palm"), (r() > 0.5 ? 1 : -1) * (10 + r() * 14), -6 - r() * 40);
    place(tree(r, "banana"), -5.5, 1.5);
    place(house(r, { w: 5.5, d: 4.5 }), 8.5, -2.5, -0.6);
    place(fence(8, "bamboo"), -6.5, 3.4);
  } else {
    // public: pos ronda, warung, small musala, bench, road
    yard(20, 9, -0.5, textures.concrete());
    const pos = new THREE.Group();
    const wood = mat("#fff", { map: rep(textures.wood(), 2) });
    for (const x of [-1.3, 1.3])
      for (const z of [-1, 1]) add(pos, B(0.14, 2.6, 0.14, wood), x, 1.3, z);
    add(pos, B(2.8, 0.12, 2.2, wood), 0, 0.6, 0);
    const pr = hipRoof(2.7, 2.2, 1.1);
    add(pos, pr, 0, 3.1, 0);
    const kent = prop("kentongan", r);
    kent.position.set(1.8, 0, 0.9);
    kent.scale.setScalar(0.8);
    pos.add(kent);
    place(pos, -5.4, -4);
    const warung = new THREE.Group();
    add(warung, B(4, 2.6, 3, mat("#e6d3a8")), 0, 1.3, 0);
    add(warung, B(4.4, 0.1, 1.6, mat("#2f6db3")), 0, 2.7, 2.1).rotation.x = 0.25;
    add(warung, B(3.8, 0.9, 0.5, mat("#fff", { map: rep(textures.wood(), 2, 1) })), 0, 0.45, 1.7);
    const sign = add(warung, B(3.6, 0.6, 0.06, mat("#d84343")), 0, 3.1, 1.52);
    void sign;
    for (let i = 0; i < 6; i++)
      add(
        warung,
        B(0.25, 0.35, 0.05, mat(["#ffcc33", "#e84a5f", "#4caf50", "#ff8a3d"][i % 4]!)),
        -1.4 + i * 0.55,
        2.2,
        1.55,
        false,
      );
    place(warung, 5.6, -4.5);
    const musala = new THREE.Group();
    add(musala, B(6, 3.6, 6, mat("#f4f1e8")), 0, 1.8, 0);
    add(
      musala,
      new THREE.Mesh(
        new THREE.SphereGeometry(2.1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        mat("#2e8b57", { rough: 0.4, metal: 0.2 }),
      ),
      0,
      3.6,
      0,
    );
    add(musala, C(0.05, 0.05, 1, mat("#d4b24c", { metal: 0.8 })), 0, 6.1, 0);
    place(musala, 0, -19);
    place(bench(), -1.2, -1.6);
    roadAt(6.2, 4.4, true);
    poles(8.8);
    for (const x of [-9, 9]) {
      place(streetLamp(), x, 4.6);
      lamps.push(new THREE.Vector3(x + 0.82, 3.85, 4.6));
    }
    place(tree(r, "mango"), 10, -6);
    for (let i = 0; i < 5; i++) place(tree(r, "palm"), -30 + i * 15, -30 - r() * 10);
  }

  for (const p of scene.environment.props) {
    const o = prop(p, r);
    if (kit === "alley") o.position.x = Math.max(-2.6, Math.min(2.6, o.position.x * 0.5));
    if (p === "lampu") lamps.push(new THREE.Vector3(o.position.x + 0.82, 3.85, o.position.z));
    o.traverse((c) => c.userData["peck"] && animated.push(c));
    g.add(o);
  }
  // Every mesh casts/receives shadows by default above; lines don't.
  return { group: g, lamps, animated, kit, clampX };
}
