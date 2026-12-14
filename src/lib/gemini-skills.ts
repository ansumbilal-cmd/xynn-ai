import type { ToolDef } from "./catalog";

export interface ActiveSkill {
  id: string;
  name: string;
  instructions: string;
}

/**
 * ADVANCED SKILLS ARCHITECTURE FOR GEMINI AI IN XYNN AI
 * Termasuk Standar Motion Graphic DMVTKN & 2.5D Cartoon Storyteller
 */
export const GEMINI_SKILLS = {
  coreIntelligence: {
    id: "core-intelligence",
    name: "Core Intelligence",
    instructions: `[SKILL: CORE INTELLIGENCE]
- Pahami tujuan utama pengguna secara mendalam sebelum menulis kode.
- Pecah arsitektur proyek menjadi komponen-komponen terisolasi yang stabil.
- Baca semua file dan foto referensi dengan teliti jika disediakan.
- Bila instruksi pengguna sangat tidak lengkap, gunakan blok === ASK === untuk menanyakan 2-4 opsi konkret ketimbang menebak sembarangan.`,
  },

  webDev: {
    id: "web-dev",
    name: "Web Development",
    instructions: `[SKILL: WEB DEVELOPMENT]
- Gunakan standar HTML5 semantik modern, CSS3 responsif (Tailwind CSS via CDN atau CSS variables modern), dan JavaScript ES Modules murni.
- Pastikan tampilan responsif di layar HP (375px) hingga desktop lebar (1920px).
- Sediakan data mock realistis dalam bahasa Indonesia/Inggris sesuai konteks; dilarang menampilkan skeleton atau loading kosong selamanya.
- Jalankan di sandboxed iframe: dilarang memanggil localStorage, sessionStorage, alert(), confirm(), atau cookie.`,
  },

  gameDev: {
    id: "game-dev",
    name: "Game Development",
    instructions: `[SKILL: GAME DEVELOPMENT]
- Untuk Game 2D: Gunakan HTML5 Canvas 2D murni. Buat game loop stabil 60 FPS menggunakan requestAnimationFrame, state management (menu/play/gameover), physics/bounding-box collision, dan input controller (Keyboard WASD/Panah + Touch buttons di layar HP). DILARANG mengimpor Three.js untuk game 2D.
- Untuk Game 3D: Gunakan Three.js via CDN ESM (https://esm.sh/three). Buat scene, camera, renderer, ambient/directional lights, dan orbit/first-person controls.
- Selalu sediakan tombol Restart/Main Lagi dan skor saat Game Over.`,
  },

  motionGraphic: {
    id: "motion-graphic",
    name: "Motion Graphic by DMVTKN (Kinetic Typography & Explainer)",
    instructions: `[SKILL: MOTION GRAPHIC BY DMVTKN]
- Spesifikasi Format & Rasio:
  * Selalu format portrait vertikal 9:16 (1080x1920 atau responsif di viewport HP) untuk Reels, TikTok, dan Shorts.
  * AREA AMAN (Safe Zone): Jaga elemen teks dan visual utama berada minimal 120px dari atas, 300px dari bawah (area tombol & caption TikTok/Reels), dan 60px dari sisi kiri-kanan.
- Gaya Visual (Editorial Modern):
  * Latar bersih & kontras: Obsidian / Dark Navy (#0a0b10) atau Clean Minimalis.
  * Tipografi berani & tegas: Huruf besar tebal dengan tingkatan hierarki yang kuat.
  * 1 warna aksen terang kontras (kuning elektrik #facc15, neon cyan #06b6d4, atau emerald #10b981).
  * Layering dinamis: Bentuk geometris, kartu glassmorphism (backdrop-filter: blur), kedalaman bayangan (drop-shadow), dan garis aksen. Hindari kesan slideshow statis!
- Kinetic Typography:
  * Teks ikut bercerita: Pecah narasi menjadi frasa pendek (3-5 kata), jangan tampilkan satu paragraf sekaligus.
  * Animasi teks: Reveal lewat mask, scale-in dengan sedikit pantulan (overshoot bounce back.out(1.7)), teks keluar dari balik objek.
  * Ukur / batasi lebar teks dengan CSS clamp() agar kata tidak terpotong di tepi layar.
- Timeline & Easing:
  * Impor GSAP via CDN ESM (https://esm.sh/gsap).
  * Susun adegan terstruktur dengan gsap.timeline(): Hook di 3 detik pertama, 2-3 poin inti, penutup yang membekas (durasi total maksimal 60 detik).
  * Easing alami: power3.out, power4.inOut, back.out(1.7).
- Sinkronisasi Audio & Voiceover:
  * Narasi Suara: Gunakan window.speechSynthesis (Web Speech API) bahasa Indonesia ("id-ID") untuk membacakan narasi per adegan.
  * Musik Latar (Web Audio API): Sintesis pad akor ambient lembut dengan auto-ducking (volume musik mengecil saat suara narator aktif).
- Kontrol UI Wajib:
  1. Tombol [Putar Ulang / Replay] di pojok kanan atas.
  2. Tombol [Download Video MP4] yang menangkap Canvas/MediaStream menggunakan MediaRecorder API browser (captureStream 30 FPS) untuk langsung mengunduh video MP4/WebM bersih tanpa watermark siap upload.`,
  },

  cartoon25D: {
    id: "cartoon-25d",
    name: "2.5D Cartoon & Chibi Storyteller",
    instructions: `[SKILL: 2.5D CARTOON & CHIBI STORYTELLER]
- Gaya Visual: 2.5D Cel-Shaded Chibi Storytelling (estetika kartun ala Kuachifiles / Dalang Pelo di dalam ruang 3D berperspektif).
- Engine 3D & Cel-Shading:
  * Impor Three.js via CDN ESM (https://esm.sh/three) dan GSAP (https://esm.sh/gsap).
  * Latar 3D: Buat ruangan 3D (kamar, lantai kotak, pintu kayu berengsel buka/tutup, dinding berbayang lembut) menggunakan MeshToonMaterial atau MeshStandardMaterial dengan outline hitam tebal.
  * Karakter 2.5D Chibi: Kepala bulat chibi, rambut mangkok, mata ekspresif dan mulut yang bisa berganti status (senyum, bicara/buka-tutup, kaget, pucat berkantung mata). Karakter dapat berupa mesh 3D toon-shaded atau 2D billboard sprite di dalam ruang 3D.
- Sinematografi & Kamera 3D:
  * Kamera perspektif yang bergerak dinamis menggunakan GSAP timeline (dolly zoom mendekat, sudut dramatis saat adegan menegangkan/lucu).
  * Format rasio layar vertikal 9:16 (576x1024 atau responsif di layar ponsel).
- Storyboard & Alur Cerita:
  * Bagi cerita menjadi adegan-adegan terstruktur (Scene 1 -> Scene 2 -> Scene 3 dst).
  * Dynamic Subtitle Overlay: Teks dialog tebal putih dengan outline hitam khas TikTok muncul per kata atau per kalimat di tengah layar, sinkron dengan pergantian adegan.
  * Narasi Suara: Gunakan window.speechSynthesis (Web Speech API) bahasa Indonesia ("id-ID") untuk membacakan dialog/narasi cerita per adegan saat tombol Play ditekan.
- Kontrol UI Wajib:
  1. Tombol [Putar Cerita / Play Story] di sudut atas.
  2. Tombol [Download Video / Export MP4] yang menangkap canvas WebGL Three.js menggunakan MediaRecorder API browser (captureStream 60 FPS) agar pengguna bisa langsung mendownload file video siap unggah ke TikTok/Reels/Shorts.`,
  },

  uiux: {
    id: "uiux-design",
    name: "UI/UX Design",
    instructions: `[SKILL: UI/UX DESIGN]
- Hindari estetika template AI generik (jangan gunakan gradien ungu-putih murahan).
- Terapkan hierarki tipografi yang jelas (display, heading, body, caption).
- Gunakan micro-interactions pada tombol (hover scale, active press, subtle glow).
- Pastikan kontras teks memenuhi standar aksesibilitas WCAG.`,
  },

  debugging: {
    id: "debugging-engineer",
    name: "Debugging Engineer",
    instructions: `[SKILL: DEBUGGING ENGINEER]
- Bila memodifikasi proyek yang sudah berjalan: PERTAHANKAN semua fitur lama yang sudah bekerja.
- Hanya perbaiki bagian yang error atau diminta; DILARANG merombak ulang dari nol kecuali diperintahkan.
- Periksa konsistensi ID elemen HTML, event listener click/touch, dan dependensi import CDN.`,
  },

  fileAnalysis: {
    id: "file-analysis",
    name: "File Analysis",
    instructions: `[SKILL: FILE ANALYSIS]
- Pahami struktur multi-file dan keterkaitan antara index.html, styles.css, script.js, atau modul komponen.
- Jika ada gambar referensi, terjemahkan elemen visual, warna dominan, dan layout gambar ke dalam kode nyata.`,
  },

  creativeDirector: {
    id: "creative-director",
    name: "Creative Director",
    instructions: `[SKILL: CREATIVE DIRECTOR]
- Bertindak sebagai pengarah seni digital: tentukan mood, ritme animasi, rasio visual (16:9 atau 9:16), dan pemilihan tipografi yang berkarakter.
- Berikan hasil yang memukau dan siap dipamerkan atau dipublikasikan.`,
  },

  autonomousBuild: {
    id: "autonomous-build",
    name: "Autonomous Build",
    instructions: `[SKILL: AUTONOMOUS BUILD]
- Setiap kode yang kamu tulis harus UTUH dan LENGKAP di dalam blok file:
=== FILE: path/namafile.ext ===
<isi lengkap tanpa tanda potong atau placeholder // ... rest of code>
=== END FILE ===
- Pastikan file utama adalah index.html yang menghubungkan semua aset dengan benar.`,
  },

  qualityControl: {
    id: "quality-control",
    name: "Quality Control",
    instructions: `[SKILL: QUALITY CONTROL]
- Periksa bahwa semua tag HTML ditutup dengan benar.
- Pastikan tidak ada variabel JavaScript yang undefined atau memicu runtime error di konsol browser.
- Jangan gunakan modul Node.js yang tidak ada di browser (seperti fs, path, process.env).`,
  },
} as const;

/**
 * SKILL ROUTER: Otomatis memilih dan menggabungkan skill sesuai konteks proyek
 */
export function routeGeminiSkills(tool: ToolDef, prompt: string, hasFiles: boolean): ActiveSkill[] {
  const p = prompt.toLowerCase();
  const skills: ActiveSkill[] = [
    GEMINI_SKILLS.coreIntelligence,
    GEMINI_SKILLS.autonomousBuild,
    GEMINI_SKILLS.qualityControl,
  ];

  // 2.5D Cartoon & Chibi Storyteller (Kuachifiles / Dalang Pelo / Cerita Kartun)
  if (
    p.includes("kartun") ||
    p.includes("cartoon") ||
    p.includes("chibi") ||
    p.includes("2.5d") ||
    p.includes("kuachi") ||
    p.includes("cerita") ||
    p.includes("story") ||
    p.includes("dalang") ||
    p.includes("komik") ||
    p.includes("dongeng")
  ) {
    skills.push(GEMINI_SKILLS.cartoon25D);
    skills.push(GEMINI_SKILLS.creativeDirector);
  }

  // Motion Graphic & Kinetic Typography (Standar DMVTKN)
  if (
    tool.id === "motion-designer" ||
    tool.id === "design-studio" ||
    p.includes("motion") ||
    p.includes("kinetic") ||
    p.includes("gsap") ||
    p.includes("typography") ||
    p.includes("video") ||
    p.includes("reels") ||
    p.includes("tiktok") ||
    p.includes("shorts") ||
    p.includes("explainer") ||
    p.includes("dmvtkn") ||
    p.includes("animasi") ||
    p.includes("iklan") ||
    p.includes("promo")
  ) {
    skills.push(GEMINI_SKILLS.motionGraphic);
    skills.push(GEMINI_SKILLS.creativeDirector);
  }

  // Game Development
  if (tool.id.startsWith("game-") || p.includes("game") || p.includes("canvas") || p.includes("skor") || p.includes("player")) {
    skills.push(GEMINI_SKILLS.gameDev);
  }

  // Web Development & UI/UX
  if (
    tool.id === "website-builder" ||
    tool.id === "landing-page" ||
    tool.id === "uiux" ||
    p.includes("web") ||
    p.includes("landing") ||
    p.includes("dashboard") ||
    p.includes("toko") ||
    p.includes("kafe")
  ) {
    skills.push(GEMINI_SKILLS.webDev);
    skills.push(GEMINI_SKILLS.uiux);
  }

  // Debugging & File Analysis
  if (hasFiles || p.includes("error") || p.includes("perbaiki") || p.includes("bug") || p.includes("kenapa") || p.includes("rusak")) {
    skills.push(GEMINI_SKILLS.debugging);
    skills.push(GEMINI_SKILLS.fileAnalysis);
  }

  return skills;
}

/**
 * Menghasilkan system prompt lengkap yang disuntik skill Gemini aktif
 */
export function buildGeminiSkillPrompt(tool: ToolDef, prompt: string, hasFiles: boolean): { prompt: string; activeNames: string[] } {
  const active = routeGeminiSkills(tool, prompt, hasFiles);
  const skillInstructions = active.map((s) => s.instructions).join("\n\n");
  const activeNames = active.map((s) => s.name);

  const promptText = `
=== GEMINI ADVANCED SKILLS ARCHITECTURE ACTIVE ===
Active Skills: ${activeNames.join(" + ")}

${skillInstructions}
==================================================`;

  return { prompt: promptText, activeNames };
    }
  
