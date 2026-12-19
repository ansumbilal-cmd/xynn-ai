// Browser storage for 3D Story Studio: projects, characters and binary assets (GLB models, voice, music)
// live in this device's IndexedDB, one database per signed-in account. Nothing here leaves the device.
import type { Character, StoryProject } from "./types";

type Store = "projects" | "characters" | "assets";
export interface Asset {
  key: string;
  name: string;
  type: string;
  blob: Blob;
  createdAt: number;
}

const cache = new Map<string, Promise<IDBDatabase>>();

function open(userId: string): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined")
    return Promise.reject(new Error("Browser ini tidak punya penyimpanan lokal (IndexedDB)."));
  const name = `xynn-story-${userId}`;
  let p = cache.get(name);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s of ["projects", "characters"])
          if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: "id" });
        if (!db.objectStoreNames.contains("assets"))
          db.createObjectStore("assets", { keyPath: "key" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("Gagal membuka penyimpanan lokal."));
    });
    cache.set(name, p);
    p.catch(() => cache.delete(name));
  }
  return p;
}

function tx<T>(
  userId: string,
  store: Store,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return open(userId).then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const req = fn(t.objectStore(store));
        t.oncomplete = () => resolve(req.result);
        t.onerror = () => reject(t.error ?? new Error("Penyimpanan lokal gagal."));
        t.onabort = () => reject(t.error ?? new Error("Penyimpanan lokal penuh atau dibatalkan."));
      }),
  );
}

export const storyDb = {
  listProjects: async (u: string) =>
    ((await tx(u, "projects", "readonly", (s) => s.getAll())) as StoryProject[]).sort(
      (a, b) => b.updatedAt - a.updatedAt,
    ),
  getProject: (u: string, id: string) =>
    tx(u, "projects", "readonly", (s) => s.get(id)) as Promise<StoryProject | undefined>,
  saveProject: (u: string, p: StoryProject) =>
    tx(u, "projects", "readwrite", (s) => s.put({ ...p, updatedAt: Date.now() })),
  deleteProject: (u: string, id: string) => tx(u, "projects", "readwrite", (s) => s.delete(id)),

  listCharacters: async (u: string) =>
    ((await tx(u, "characters", "readonly", (s) => s.getAll())) as Character[]).sort(
      (a, b) => b.updatedAt - a.updatedAt,
    ),
  saveCharacter: (u: string, c: Character) =>
    tx(u, "characters", "readwrite", (s) => s.put({ ...c, updatedAt: Date.now() })),
  deleteCharacter: (u: string, id: string) => tx(u, "characters", "readwrite", (s) => s.delete(id)),

  getAsset: (u: string, key: string) =>
    tx(u, "assets", "readonly", (s) => s.get(key)) as Promise<Asset | undefined>,
  putAsset: (u: string, a: Asset) => tx(u, "assets", "readwrite", (s) => s.put(a)),
  deleteAsset: (u: string, key: string) => tx(u, "assets", "readwrite", (s) => s.delete(key)),
};

/** Ask the browser not to evict the studio data when space runs low (best effort). */
export async function persistStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
