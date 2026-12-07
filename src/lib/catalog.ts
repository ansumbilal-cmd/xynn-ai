// Single source of truth for models, build modes, tools and credit costs.
// Client-safe: the build server reads the same values, so the UI never shows a cost the server does not charge.

export type ModelId = "astra" | "gemini";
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
  modes: ModeDef[];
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
    slug: "google/gemini-4-carbon",
    description:
      "Gemini 4 Carbon — model Gemini terdepan untuk pekerjaan coding dan analisis yang rumit.",
    strengths: ["Konteks sangat panjang", "Coding", "Analisis"],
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
];

export function getModel(id: string): ModelDef | undefined {
  return MODELS.find((m) => m.id === id);
}
export function getMode(modelId: string, modeId: string): ModeDef | undefined {
  return getModel(modelId)?.modes.find((m) => m.id === modeId);
}
export function defaultMode(modelId: string): ModeId {
  return getModel(modelId)?.modes[0]?.id ?? "auto";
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
  "Deliver a complete static web project that runs by opening index.html: index.html (required), plus style.css and script.js when useful. No build step, no npm. Reference local files with relative paths. Keep all JavaScript in script.js (no local ES module imports between files).";

export const TOOLS: ToolDef[] = [
  {
    id: "game-3d",
    name: "3D Game Creator",
    category: "game",
    kind: "web",
    description: "Membuat game 3D yang berjalan di browser dengan Three.js.",
    placeholder: "Game balap low-poly di lintasan neon dengan kontrol keyboard dan sentuh…",
    brief: `${WEB_RULES} Build a playable 3D browser game with Three.js loaded from https://unpkg.com/three@0.160.0/build/three.module.js inside a <script type="module" src="script.js">. Include keyboard and touch controls, a score or goal, and a restart.`,
  },
  {
    id: "game-2d",
    name: "2D Game Creator",
    category: "game",
    kind: "web",
    description: "Membuat game 2D di kanvas: platformer, puzzle, arcade.",
    placeholder: "Platformer piksel dengan 3 level, koin, dan musuh yang berpatroli…",
    brief: `${WEB_RULES} Build a playable 2D game on an HTML canvas with a requestAnimationFrame loop, keyboard and touch controls, score, and restart.`,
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

export function getTool(id: string): ToolDef | undefined {
  return TOOLS.find((t) => t.id === id);
}

export const NEW_USER_BONUS = 100;
export const DAILY_BONUS = 10;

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

export type BuildEvent =
  | { type: "stage"; id: StageId; status: "active" | "done" | "error" | "skipped"; detail?: string }
  | { type: "progress"; chars: number; files: number; phase: string }
  | { type: "file"; path: string }
  | { type: "log"; text: string }
  | { type: "balance"; balance: number }
  | { type: "done"; files: string[]; issues: string[]; seconds: number }
  | { type: "error"; message: string; refunded: boolean };
