// Single source of truth for models, build modes, tools and credit costs.
// Client-safe: the build server reads the same values, so the UI never shows a cost the server does not charge.

export type ModelId = "astra" | "gemini" | "sonnet" | "opus" | "lunexa";
/** Every model ID, for schemas and exhaustive lists. */
export const MODEL_IDS = ["astra", "gemini", "sonnet", "opus", "lunexa"] as const satisfies readonly ModelId[];
/** Models open on every plan, whatever the plan row lists. */
export const OPEN_MODELS: readonly ModelId[] = ["lunexa"];
export type ModeId = "auto" | "fast" | "thinking" | "agent" | "standard";
export type ToolKind = "web" | "text" | "soon";

export interface ModeDef {
  id: ModeId;
  name: string;
  tagline: string;
  points: string[];
  cost: number;
  /** What the server really does for this mode. */
  applied: string;
}

export interface ModelDef {
  id: ModelId;
  name: string;
  vendor: string;
  slug: string;
  description: string;
  strengths: string[];
  /** Cheapest plan that unlocks this model; the server enforces it from the plans table. */
  plan: string;
  /** Mode preselected for new projects: the cheap one, so a build never starts on the costliest setting. */
  defaultMode: ModeId;
  modes: ModeDef[];
  /** Name shown for the slug when it is a XYNN label, not an API model (the router picks the real model). */
  routeNote?: string;
}

export const MODELS: ModelDef[] = [
  {
    id: "astra",
    name: "GPT-6 Astra",
    vendor: "OpenAI",
    slug: "openai/gpt-6-astra",
    description:
      "Model paling mampu dari OpenAI untuk penalaran kompleks, coding, dan pembuatan proyek utuh.",
    strengths: ["Penalaran mendalam", "Proyek multi-file", "Perbaikan kode"],
    plan: "Astra Premium",
    defaultMode: "fast",
    modes: [
      {
        id: "auto",
        name: "Auto",
        tagline: "AI menentukan pendekatan sendiri.",
        points: [
          "Menyesuaikan dengan kompleksitas proyek",
          "Kedalaman berpikir dipilih oleh model",
        ],
        cost: 6,
        applied: "Satu kali generate dengan tingkat penalaran bawaan model.",
      },
      {
        id: "fast",
        name: "Fast",
        tagline: "Prioritas kecepatan.",
        points: ["Cocok untuk perubahan kecil", "Penalaran dibuat ringan"],
        cost: 3,
        applied: "Satu kali generate dengan penalaran rendah (low).",
      },
      {
        id: "thinking",
        name: "Thinking",
        tagline: "Analisis dan rencana dulu.",
        points: ["Menyusun rencana sebelum menulis file", "Cocok untuk fitur kompleks"],
        cost: 10,
        applied: "Tahap rencana terpisah, lalu generate dengan penalaran tinggi (high).",
      },
      {
        id: "agent",
        name: "Agent",
        tagline: "Bekerja dalam beberapa tahap.",
        points: [
          "Rencana → tulis file → periksa hasil",
          "Memperbaiki masalah yang ditemukan saat pemeriksaan",
        ],
        cost: 18,
        applied: "Tiga panggilan model: rencana, generate, lalu review dan perbaikan.",
      },
    ],
  },
  {
    id: "gemini",
    name: "Google Gemini",
    vendor: "Google",
    slug: "sesuai paket",
    description:
      "Model bawaan semua paket. Versinya mengikuti paket: Flash (Free), Argon (Starter), Carbon (Standard ke atas).",
    strengths: ["Hemat kredit", "Respons cepat", "Coding"],
    plan: "Free",
    defaultMode: "standard",
    modes: [
      {
        id: "standard",
        name: "Standard",
        tagline: "Pengaturan bawaan Gemini.",
        points: ["Satu kali generate", "Kedalaman berpikir bawaan"],
        cost: 4,
        applied: "Satu kali generate dengan pengaturan bawaan.",
      },
      {
        id: "fast",
        name: "Fast",
        tagline: "Prioritas kecepatan.",
        points: ["Penalaran dibuat ringan", "Untuk tugas sederhana"],
        cost: 2,
        applied: "Satu kali generate dengan penalaran rendah (low).",
      },
      {
        id: "thinking",
        name: "Thinking",
        tagline: "Berpikir lebih dalam.",
        points: ["Penalaran tinggi", "Untuk tugas yang rumit"],
        cost: 6,
        applied: "Satu kali generate dengan penalaran tinggi (high).",
      },
    ],
  },
  {
    id: "sonnet",
    name: "Claude Sonnet 5.5",
    vendor: "Anthropic",
    slug: "anthropic/claude-sonnet-5-5",
    description: "Model Claude untuk kode yang rapi dan proyek multi-file yang lebih rumit.",
    strengths: ["Kode rapi", "Proyek multi-file", "Perbaikan bug"],
    plan: "Pro",
    defaultMode: "standard",
    modes: [
      {
        id: "standard",
        name: "Standard",
        tagline: "Pengaturan bawaan Claude.",
        points: ["Satu kali generate", "Tanpa tahap berpikir tambahan"],
        cost: 8,
        applied: "Satu kali generate tanpa extended thinking.",
      },
      {
        id: "thinking",
        name: "Thinking",
        tagline: "Berpikir dulu sebelum menulis.",
        points: ["Extended thinking aktif", "Untuk tugas yang rumit"],
        cost: 12,
        applied: "Satu kali generate dengan extended thinking (adaptive).",
      },
    ],
  },
  {
    id: "opus",
    name: "Claude Opus 5.5",
    vendor: "Anthropic",
    slug: "anthropic/claude-opus-5-5",
    description: "Model Claude paling mampu, untuk pekerjaan terberat. Biaya kreditnya paling tinggi.",
    strengths: ["Penalaran terdalam", "Proyek besar", "Debugging sulit"],
    plan: "Ultra",
    defaultMode: "standard",
    modes: [
      {
        id: "standard",
        name: "Standard",
        tagline: "Pengaturan bawaan Claude.",
        points: ["Satu kali generate", "Tanpa tahap berpikir tambahan"],
        cost: 20,
        applied: "Satu kali generate tanpa extended thinking.",
      },
      {
        id: "thinking",
        name: "Thinking",
        tagline: "Berpikir dulu sebelum menulis.",
        points: ["Extended thinking aktif", "Untuk tugas yang paling rumit"],
        cost: 30,
        applied: "Satu kali generate dengan extended thinking (adaptive).",
      },
    ],
  },
  {
    id: "lunexa",
    name: "Lunexa 2.2",
    vendor: "XYNN Core",
    slug: "xynn/lunexa-2.2",
    description:
      "Engine animasi 3D & render otonom berbasis skill. Tahan limit kuota, membaca audio narasi, dan menampilkan test render bertahap.",
    strengths: ["3D Story & Animation", "Audio-to-Scene Slicer", "Test Render sheet.1", "Tanpa Limit Kuota"],
    plan: "Free",
    defaultMode: "fast",
    routeNote: "Gemini 3.1 Flash Lite → 3.8 Flash → 4 Hydrogen",
    modes: [
      {
        id: "auto",
        name: "Auto",
        tagline: "Lunexa membaca skill lalu menentukan kedalaman sendiri.",
        points: ["Baca skill → potong audio → test render sheet.1 → render", "Penalaran sedang"],
        cost: 3,
        applied: "Tahap baca skill, lalu satu generate dengan penalaran sedang (medium).",
      },
      {
        id: "fast",
        name: "Fast",
        tagline: "Prioritas kecepatan dan hemat kuota.",
        points: ["Baca skill → potong audio → test render sheet.1 → render", "Penalaran ringan"],
        cost: 2,
        applied: "Tahap baca skill, lalu satu generate dengan penalaran rendah (low).",
      },
      {
        id: "thinking",
        name: "Thinking/Pro",
        tagline: "Rencana adegan lebih dalam.",
        points: ["Baca skill dengan penalaran tinggi", "Generate dengan penalaran tinggi"],
        cost: 4,
        applied: "Tahap baca skill dan generate, keduanya dengan penalaran tinggi (high).",
      },
    ],
  },
];

export function getModel(id: string): ModelDef | undefined {
  return MODELS.find((m) => m.id === id);
}
export function getMode(modelId: string, modeId: string): ModeDef | undefined {
  return getModel(modelId)?.modes.find((m) => m.id === modeId);
}
export function defaultMode(modelId: string): ModeId {
  return getModel(modelId)?.defaultMode ?? "standard";
}

export interface ToolDef {
  id: string;
  name: string;
  category: CategoryId;
  kind: ToolKind;
  description: string;
  placeholder: string;
  /** Extra instruction for the model. */
  brief: string;
}

export type CategoryId = "game" | "web" | "design" | "playground";

export const CATEGORIES: { id: CategoryId; name: string; blurb: string }[] = [
  { id: "game", name: "Game Development", blurb: "Bangun game 2D dan 3D yang bisa langsung dimainkan." },
  { id: "web", name: "Web Development", blurb: "Website, landing page, dan antarmuka." },
  { id: "design", name: "Creative Design", blurb: "Desain, ilustrasi vektor, dan animasi." },
  { id: "playground", name: "AI Playground", blurb: "Ngobrol, bereksperimen, dan menyusun prompt." },
];

const WEB_RULES =
  "Deliver a complete static web project that runs by opening index.html: index.html (required), style.css, and JavaScript split into ES modules under src/ (entry src/main.js loaded with <script type=\"module\" src=\"src/main.js\"></script>, sibling modules imported with relative paths such as './ui.js'). No build step, no npm, no bundler, no import map of your own. All data lives inside the JS files: never fetch() local JSON or a remote API, never wait on the network before rendering, never show a loading screen that depends on a request. Render the first screen immediately. Wrap startup in try/catch and show a visible error message in the page if startup fails.";

const GAME_RULES =
  "This must feel like a finished small game, not a tech demo: a start menu, a HUD (score, health or lives, level or timer), pause, game over and win or escalating difficulty, and restart without reloading. Controls: keyboard (WASD and arrows) AND touch (an on-screen virtual joystick plus action buttons, shown on touch devices). Sound effects synthesised with the Web Audio API, started after the first user gesture. Camera that follows the player, real collision handling, visual feedback (particles, flashes, screen shake), window resize handling and a capped delta time. No external images, models or audio files: build everything from code. Split the code into modules such as src/main.js, src/game.js, src/player.js, src/world.js, src/enemies.js, src/input.js, src/ui.js and src/audio.js.";

export const TOOLS: ToolDef[] = [
  {
    id: "game-3d",
    name: "3D Game Creator",
    category: "game",
    kind: "web",
    description: "Membuat game 3D yang berjalan di browser dengan Three.js.",
    placeholder: "Game balap low-poly di lintasan neon dengan kontrol keyboard dan sentuh…",
    brief: `${WEB_RULES} ${GAME_RULES} Build a playable 3D browser game with Three.js: write \`import * as THREE from "three"\` (the runtime provides "three" and "three/addons/..." at version 0.160). Use lights, shadows and fog, materials with some variety, and a third-person or first-person camera that suits the game.`,
  },
  {
    id: "game-2d",
    name: "2D Game Creator",
    category: "game",
    kind: "web",
    description: "Membuat game 2D di kanvas: platformer, puzzle, arcade.",
    placeholder: "Platformer piksel dengan 3 level, koin, dan musuh yang berpatroli…",
    brief: `${WEB_RULES} ${GAME_RULES} Build a playable 2D game: draw everything with the Canvas 2D context (canvas.getContext("2d")) in a requestAnimationFrame loop, with drawn sprites or shapes with animation, and several levels or waves. The game is flat 2D (side view or top-down): never import three, never use WebGL, 3D meshes or a perspective camera.`,
  },
  {
    id: "game-design",
    name: "Game Design Assistant",
    category: "game",
    kind: "text",
    description: "Menyusun dokumen desain game: mekanik, level, progres.",
    placeholder: "Rancang core loop dan 5 level awal untuk game puzzle fisika…",
    brief: "Act as a senior game designer. Write a structured game design document.",
  },
  {
    id: "game-asset",
    name: "Game Asset Generator",
    category: "game",
    kind: "soon",
    description: "Membuat sprite dan tekstur dari teks. Pembuat gambar belum terhubung.",
    placeholder: "",
    brief: "",
  },
  {
    id: "game-code",
    name: "Game Code Assistant",
    category: "game",
    kind: "text",
    description: "Menulis dan menjelaskan kode game: fisika, AI musuh, input.",
    placeholder: "Tulis sistem tabrakan AABB untuk game kanvas dengan penjelasannya…",
    brief: "Act as a senior game programmer. Answer with explanations and complete code blocks.",
  },
  {
    id: "website-builder",
    name: "Website Builder",
    category: "web",
    kind: "web",
    description: "Membangun website multi-bagian yang responsif.",
    placeholder: "Website studio arsitektur dengan portofolio, layanan, dan kontak…",
    brief: `${WEB_RULES} Build a polished, responsive multi-section website with a distinctive visual direction.`,
  },
  {
    id: "landing-page",
    name: "Landing Page Creator",
    category: "web",
    kind: "web",
    description: "Satu halaman fokus konversi untuk produk atau acara.",
    placeholder: "Landing page aplikasi keuangan pribadi dengan harga dan FAQ…",
    brief: `${WEB_RULES} Build a single conversion-focused landing page: hero, benefits, proof, pricing or offer, FAQ, call to action.`,
  },
  {
    id: "uiux",
    name: "UI/UX Generator",
    category: "web",
    kind: "web",
    description: "Membuat layar antarmuka interaktif: dashboard, form, alur.",
    placeholder: "Dashboard analitik penjualan dengan sidebar, kartu metrik, dan tabel…",
    brief: `${WEB_RULES} Build an interactive UI screen prototype with realistic layout, states and micro-interactions.`,
  },
  {
    id: "frontend-assistant",
    name: "Frontend Assistant",
    category: "web",
    kind: "text",
    description: "Membantu soal HTML, CSS, dan JavaScript.",
    placeholder: "Bagaimana membuat grid kartu responsif tanpa media query?",
    brief: "Act as a senior frontend engineer. Answer with explanations and complete code blocks.",
  },
  {
    id: "code-assistant",
    name: "Code Assistant",
    category: "web",
    kind: "text",
    description: "Menulis, meninjau, dan memperbaiki kode.",
    placeholder: "Tinjau fungsi ini dan perbaiki bug-nya: …",
    brief: "Act as a senior software engineer. Answer with explanations and complete code blocks.",
  },
  {
    id: "design-studio",
    name: "Design Studio",
    category: "design",
    kind: "web",
    description: "Poster, kartu, dan komposisi visual sebagai HTML dan SVG.",
    placeholder: "Poster acara musik elektronik dengan tipografi besar dan bentuk geometris…",
    brief: `${WEB_RULES} Produce a designed visual composition (poster, card, banner) using HTML, CSS and inline SVG only. No external images.`,
  },
  {
    id: "image-generator",
    name: "Image Generator",
    category: "design",
    kind: "soon",
    description: "Membuat gambar dari teks. Pembuat gambar belum terhubung.",
    placeholder: "",
    brief: "",
  },
  {
    id: "motion-designer",
    name: "Motion Designer",
    category: "design",
    kind: "web",
    description: "Animasi SVG dan CSS: logo, loader, transisi.",
    placeholder: "Animasi logo berbentuk X yang tergambar garis demi garis lalu berdenyut…",
    brief: `${WEB_RULES} Produce a motion piece using CSS and SVG animation (and JS only if needed). It should loop smoothly and include a replay control.`,
  },
  {
    id: "creative-assistant",
    name: "Creative Assistant",
    category: "design",
    kind: "text",
    description: "Ide, konsep, naming, dan arahan kreatif.",
    placeholder: "Beri 5 arah visual untuk brand kopi yang menyasar pekerja kreatif…",
    brief: "Act as a creative director. Give concrete, distinctive directions.",
  },
  {
    id: "ai-chat",
    name: "AI Chat",
    category: "playground",
    kind: "text",
    description: "Tanya apa saja ke model pilihan Anda.",
    placeholder: "Jelaskan cara kerja rendering 3D di browser secara sederhana…",
    brief: "Be a helpful, direct assistant.",
  },
  {
    id: "prompt-workspace",
    name: "Prompt Workspace",
    category: "playground",
    kind: "text",
    description: "Menyusun dan memperbaiki prompt.",
    placeholder: "Perbaiki prompt ini agar hasilnya lebih konsisten: …",
    brief: "Act as a prompt engineer. Return an improved prompt plus a short rationale.",
  },
  {
    id: "model-comparison",
    name: "AI Model Comparison",
    category: "playground",
    kind: "soon",
    description: "Membandingkan jawaban dua model berdampingan.",
    placeholder: "",
    brief: "",
  },
  {
    id: "experimental",
    name: "Experimental Tools",
    category: "playground",
    kind: "soon",
    description: "Fitur percobaan yang sedang disiapkan.",
    placeholder: "",
    brief: "",
  },
];

/**
 * The dimension the user names in the request wins over the game tool picked on the form.
 * A project that already has files only switches when the request asks to convert it.
 */
export function gameToolFor(toolId: string, prompt: string, hasFiles: boolean): string {
  const names = (n: string, words: string) => new RegExp(`(^|[^a-z0-9])(${n}\\s?-?d|${words})(?![a-z0-9])`, "i").test(prompt);
  const two = names("2", "dua dimensi|two[- ]dimensional");
  const three = names("3", "tiga dimensi|three[- ]dimensional");
  // A new project left on the default website tool, but the request is plainly a game.
  if (toolId === "website-builder" && !hasFiles && /(^|[^a-z])(game|gim|permainan)(?![a-z])/i.test(prompt) && !/(^|[^a-z])(website|web|situs|landing|toko|blog)(?![a-z])/i.test(prompt)) {
    return three && !two ? "game-3d" : "game-2d";
  }
  if (toolId !== "game-2d" && toolId !== "game-3d") return toolId;
  if (two === three) return toolId;
  const wanted = two ? "game-2d" : "game-3d";
  if (wanted === toolId) return toolId;
  if (hasFiles && !/(^|[^a-z])(ubah|ganti|jadikan|jadiin|menjadi|buat ulang|convert|change|switch|rewrite)(?![a-z])/i.test(prompt)) return toolId;
  return wanted;
}

export function getTool(id: string): ToolDef | undefined {
  return TOOLS.find((t) => t.id === id);
}

export const NEW_USER_BONUS = 100;

export const BUILD_STAGES = [
  { id: "model", label: "Selected AI Model" },
  { id: "mode", label: "Selected Build Mode" },
  { id: "analysis", label: "Project Analysis" },
  { id: "processing", label: "Processing" },
  { id: "files", label: "File Generation" },
  { id: "save", label: "Build Progress" },
  { id: "check", label: "Error Detection" },
  { id: "result", label: "Final Result" },
] as const;
export type StageId = (typeof BUILD_STAGES)[number]["id"];

export type RunKind = "build" | "chat" | "plan";

export interface FileChange {
  path: string;
  status: "new" | "changed";
  added: number;
  removed: number;
}

export type BuildEvent =
  | { type: "stage"; id: StageId; status: "active" | "done" | "error" | "skipped"; detail?: string }
  | { type: "progress"; chars: number; files: number; phase: string }
  /** Text exactly as the model streams it: shown as the live transmission. */
  | { type: "delta"; text: string; phase: string }
  | { type: "file"; path: string }
  | { type: "log"; text: string }
  | { type: "balance"; balance: number }
  /** The model answered with text instead of files (chat, plan, or a question before building). */
  | { type: "reply"; text: string; asked: boolean }
  /** Lunexa: step n of 4 of the animation pipeline. */
  | { type: "lunexa"; step: 1 | 2 | 3 | 4; text: string; detail?: string }
  /**
   * Lunexa test render: the files written so far are enough to draw the first frames (t=0s / t=1s).
   * The browser renders them in a hidden preview and shows "Check test render: sheet.1". Sent live only, not stored.
   */
  | { type: "sheet"; name: string; files: { path: string; content: string }[] }
  | { type: "done"; kind: RunKind; files: string[]; changes: FileChange[]; summary: string; issues: string[]; seconds: number; tokensIn: number; tokensOut: number }
  | { type: "error"; message: string; refunded: boolean };

/** The four Lunexa pipeline steps, worded as the chat shows them. */
export const LUNEXA_STEPS = {
  1: "[1/4] Membaca instruksi skill animasi...",
  2: "[2/4] Memotong narasi audio MP3 & memetakan adegan...",
  3: "[3/4] Menguji frame awal (sheet.1)...",
  4: "[4/4] Menyusun render 60 FPS & timeline subtitle...",
} as const;
