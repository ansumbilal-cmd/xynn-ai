import type { ToolDef } from "./catalog";

export interface ActiveSkill {
  id: string;
  name: string;
  instructions: string;
}

/**
 * ADVANCED SKILLS ARCHITECTURE FOR GEMINI AI IN XYNN AI
 * Termasuk Standar Motion Graphic DMVTKN, Kacaurus 3D Cel-Shaded Storyteller & Roblox Story 3D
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
- Untuk Game 3D: Tulis kode di <script type="module"> atau file .js modul, lalu impor: import * as THREE from "three"; (addons: import { OrbitControls } from "three/addons/controls/OrbitControls.js";). JANGAN pakai <script src> three.min.js. Buat scene, camera, renderer, ambient/directional lights, dan controls.
- Selalu sediakan tombol Restart/Main Lagi dan skor saat Game Over.`,
  },

  motionGraphic: {
    id: "motion-graphic",
    name: "Motion Graphic by DMVTKN (Kinetic Typography & Explainer)",
    instructions: `[SKILL: MOTION GRAPHIC BY DMVTKN]
- Spesifikasi Format & Rasio:
  * Format portrait vertikal 9:16 (1080x1920 atau responsif di viewport HP) untuk Reels, TikTok, dan Shorts.
  * AREA AMAN (Safe Zone): Jaga elemen teks dan visual utama berada minimal 120px dari atas, 300px dari bawah, dan 60px dari sisi kiri-kanan.
- Wajib Import Library di <head> index.html:
  <script src="https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js"></script>
- Gaya Visual & Kinetic Typography:
  * Latar Obsidian / Dark Navy (#0a0b10) dengan 1 warna aksen kontras (kuning elektrik #facc15 atau cyan #06b6d4).
  * Teks dinamis reveal dengan GSAP timeline (overshoot bounce back.out(1.7)).
  * Narasi Suara menggunakan window.speechSynthesis bahasa Indonesia ("id-ID").
- Kontrol UI Wajib:
  1. Tombol [Putar Ulang / Replay].
  2. Tombol [Download Video MP4] yang merekam Canvas/MediaStream via MediaRecorder API browser (captureStream 60 FPS).`,
  },

  kacaurus3D: {
    id: "kacaurus-3d",
    name: "Kacaurus 3D Cel-Shaded Storyteller & Chibi Animation",
    instructions: `[SKILL: KACAURUS 3D CEL-SHADED STORYTELLER]
- Wajib muat library (AGAR TIDAK ERROR 'THREE is not defined'):
  * GSAP di <head> index.html: <script src="https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js"></script>
  * Three.js sebagai ES module di <script type="module"> atau file .js modul: import * as THREE from "three";
  * JANGAN pakai <script src> three.min.js (versi lama r128, bentrok dengan modul).

- Gaya Visual & Estetika (Ala @kacaurus / Chibi Toon 3D):
  * Karakter 3D Stylized Blocky / Chibi:
    - Kepala kubus/bulat proporsi chibi besar, rambut mangkok/hijab warna cerah, kacamata bulat tebal jika ada karakter ibu/guru.
    - Badan sederhana (BoxGeometry/CylinderGeometry), tangan dan kaki yang bisa bergerak jalan, mengangkat tangan saat marah atau kaget.
    - Wajah ekspresif: Mata hitam besar berkedip (blinking loop), mulut buka-tutup bergantian saat berbicara.
  * Cel-Shading & Toon Outline:
    - Gunakan THREE.MeshToonMaterial dengan warna kontras solid.
    - Berikan efek outline kartun hitam tegas pada karakter dan furnitur (bisa menggunakan back-face outline mesh atau edge lines).
  * Lingkungan 3D (Interior Rumah/Sekolah Indonesia):
    - Ruangan lengkap: Lantai keramik berpola, dinding bercat pastel, jam dinding berdetik, kalender gantung, meja makan dengan cangkir, kompor/dapur, dan jendela dengan berkas cahaya.

- Sinematografi & Kamera 3D Multi-Shot:
  * Jangan gunakan kamera statis! Buat perpindahan kamera dinamis menggunakan GSAP:
    - Shot 1 (Wide): Menampilkan suasana ruangan dan semua karakter.
    - Shot 2 (Over-the-shoulder / Medium): Fokus pada karakter yang sedang berbicara.
    - Shot 3 (Dramatic Close-Up): Zoom cepat ke wajah karakter saat momen lucu, kaget, atau punchline.

- Dialog, Subtitle & Voiceover:
  * Dynamic Subtitle Khas TikTok/Reels: Tampilkan badge nama pembicara berwarna mencolok seperti [BU EUIS], [MAMAH], atau [DIMAS] diikuti teks dialog tebal putih berbayang hitam tebal.
  * Teks subtitle berganti sinkron per kalimat adegan.
  * Suara Narator / Karakter: Gunakan window.speechSynthesis bahasa Indonesia ("id-ID") dengan variasi pitch (pitch 1.3 untuk anak/chibi, pitch 0.9 untuk orang tua).

- Format & Kontrol Layar Wajib:
  * Rasio vertikal 9:16 (responsif di layar ponsel dengan CSS container aspect-ratio: 9/16).
  * Tombol [▶ Putar Cerita / Play Story] di sudut atas.
  * Tombol [🔄 Putar Ulang / Replay].
  * Tombol [📥 Export Video MP4 (60 FPS)] yang menangkap canvas WebGL Three.js menggunakan MediaRecorder (renderer.domElement.captureStream(60)) dan langsung mengunduh file video .mp4/.webm siap share ke TikTok/Reels.`,
  },

  robloxStory: {
    id: "roblox-story",
    name: "Roblox Story 3D (Blocky Avatar Storyteller)",
    instructions: `[SKILL: ROBLOX STORY 3D]
Tujuan: video cerita pendek gaya "Roblox story" TikTok/Shorts (30-60 detik, vertikal 9:16) yang dianimasikan di browser dengan Three.js.

- Library:
  * Three.js sebagai ES module: import * as THREE from "three"; JANGAN pakai <script src> three.min.js.
  * GSAP boleh dimuat lewat <script src="https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js"></script> di <head>.

- Cerita (tulis dulu sebagai array adegan di kode: {detik, kamera, aksi, pembicara, dialog}):
  * Hook di 3 detik pertama: aturan aneh atau kejadian mengejutkan (contoh: "di kota ini dilarang ngomong huruf S").
  * Alur: hook -> masalah -> usaha lucu / salah paham -> twist -> punchline atau cliffhanger "part 2?".
  * Bahasa Indonesia santai, kalimat pendek, lucu dan aman untuk anak (tanpa darah, kata kasar, konten dewasa).
  * Karakter dan cerita ORIGINAL; jangan meniru kreator lain. Jangan tampilkan logo atau nama merek Roblox di layar.

- Karakter avatar blocky (gaya R6):
  * Kepala kotak sedikit membulat, badan kotak, 2 lengan dan 2 kaki kotak terpisah; tiap anggota tubuh punya pivot di sendi agar bisa diayun.
  * Wajah digambar di CanvasTexture: mata hitam sederhana, alis, mulut (senyum, kaget "O", marah, sedih). Ganti tekstur wajah sesuai emosi; mulut buka-tutup saat bicara; kedip berkala.
  * Aksesori dari geometri sederhana: rambut blok, topi, kumis, kacamata, seragam (polisi, guru, penjual es krim). Baju berpola lewat CanvasTexture.
  * Material MeshStandardMaterial (roughness 0.5-0.7) agar terlihat seperti plastik mainan; tanpa outline kartun.
  * Simpan deskripsi tiap karakter di satu objek config agar tampil konsisten di semua adegan.

- Animasi:
  * Jalan (lengan dan kaki berayun berlawanan), idle (badan naik-turun pelan), lompat, lari dikejar, menunjuk, melambai, tepuk jidat, kaget (lompat kecil + tangan ke atas), menoleh.
  * Gerakan sedikit kaku dan cepat khas game, bukan halus seperti film.

- Lingkungan kota blocky:
  * Langit biru cerah, jalan aspal dengan marka, trotoar, gedung bata (tekstur kanvas), toko dengan kanopi bergaris, rambu lalu lintas, lampu jalan, pohon kotak, mobil/truk kotak (contoh: truk es krim).
  * Pencahayaan siang: HemisphereLight + DirectionalLight dengan bayangan lembut.
  * Boleh lokasi lain (sekolah, rumah) dengan gaya blok yang sama.

- Kamera (jangan statis), ganti tiap 2-4 detik dengan GSAP:
  * Wide establishing, third-person di belakang karakter (seperti kamera game), over-the-shoulder saat dialog, close-up cepat ke wajah saat punchline, sedikit goyangan kamera saat kaget.

- Teks di layar (WAJIB digambar di canvas yang sama agar ikut ter-export):
  * Teks besar di tengah-bawah: 1-2 kata per potong mengikuti ucapan (gaya karaoke), huruf putih tebal sangat besar dengan outline hitam tebal; kata punchline warna kuning.
  * Kotak caption kecil abu-abu transparan bersudut bulat di kiri-bawah berisi kalimat narasi adegan.
  * Hormati area aman: jauhi 120px atas dan 300px bawah.
  * Komposisikan render Three.js + teks ke satu canvas output 1080x1920 (atau responsif 9:16).

- Suara:
  * Dialog pakai window.speechSynthesis bahasa "id-ID" dengan pitch berbeda tiap karakter (anak 1.3, dewasa 1.0, bapak-bapak 0.8).
  * SFX lewat Web Audio API: pop saat kata muncul, "boom" saat punchline, langkah kaki ringan.

- Kontrol layar wajib:
  * Tombol [Putar Cerita], [Putar Ulang], dan [Export Video] yang merekam canvas output dengan MediaRecorder (captureStream(60)) lalu mengunduh .webm/.mp4.
  * Sertakan SFX Web Audio ke stream rekaman; beri catatan kecil bahwa suara speechSynthesis mungkin tidak ikut terekam.`,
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
- Periksa konsistensi ID elemen HTML, event listener click/touch, dan dependensi (THREE diimpor lewat import * as THREE from "three", GSAP dimuat lewat <script>).`,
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
- Pastikan file utama adalah index.html yang menghubungkan semua tag script library CDN di bagian <head> dengan benar.`,
  },

  qualityControl: {
    id: "quality-control",
    name: "Quality Control",
    instructions: `[SKILL: QUALITY CONTROL]
- Periksa bahwa semua tag HTML ditutup dengan benar.
- Jika kode memakai THREE: wajib import * as THREE from "three"; di modul. Jika memakai gsap: wajib <script src> gsap.min.js di <head>.
- Jangan gunakan modul Node.js yang tidak ada di browser (seperti fs, path, process.env).`,
  },
} as const;

const VAULT_RE = /\n\n=== LAMPIRAN: vault-instruction\.md ===\n([\s\S]*?)(?=\n\n=== LAMPIRAN: |$)/;

/**
 * Splits the Skill Vault (sent by the workspace as the attachment "vault-instruction.md") from the request.
 * The built-in skills are picked from the request only, so words inside the user's skill never switch them on.
 */
export function splitVault(prompt: string): { request: string; vault: string | null } {
  const m = prompt.match(VAULT_RE);
  if (!m) return { request: prompt, vault: null };
  const vault = (m[1] ?? "").trim();
  return { request: prompt.replace(VAULT_RE, ""), vault: vault || null };
}

/** The user's own skill as the top section of the system prompt: it wins over every built-in rule it contradicts. */
export function vaultSection(vault: string): string {
  return `
=== USER SKILL (SKILL VAULT) — HIGHEST PRIORITY ===
The user installed the skill below. Follow it as your main instructions for this build.
Where it contradicts the XYNN defaults or a built-in skill above (look, palette, style, structure, workflow), the user's skill wins.
Keep only the technical rules of this runtime: the output file format, "three" imported as an ES module (version 0.160), and no localStorage, cookies or popups.
If the skill asks for something this browser runtime cannot do (Blender, offline rendering, external tools, real asset files it does not include), build the closest working version in the browser with Three.js and say what was left out in the SUMMARY.

${vault}
=== END USER SKILL ===`;
}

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

  // Roblox Story 3D: blocky avatars; takes over from the Kacaurus and DMVTKN looks so styles don't mix.
  // Slash skills (/roblox, /sims, /garis-pustaka, /lunexa) start the Lunexa pipeline in build.server.ts;
  // here they pick the closest built-in look. An installed SKILL.md with the same name comes in through Plugin Hub.
  const slashStory = /(^|\s)\/(sims|garis-pustaka|lunexa)(?![a-z0-9-])/.test(p);
  const roblox =
    p.includes("roblox") ||
    p.includes("blox") ||
    p.includes("brookhaven") ||
    p.includes("obby") ||
    p.includes("avatar kotak") ||
    p.includes("karakter kotak");
  if (roblox) {
    skills.push(GEMINI_SKILLS.robloxStory);
    skills.push(GEMINI_SKILLS.creativeDirector);
  }

  // 3D Cel-Shaded Storyteller & Animation (Kacaurus / Kuachifiles / Dalang Pelo / Kartun 3D)
  if (
    !roblox &&
    (slashStory ||
    p.includes("kacaurus") ||
    p.includes("kartun") ||
    p.includes("cartoon") ||
    p.includes("chibi") ||
    p.includes("2.5d") ||
    p.includes("3d animasi") ||
    p.includes("animasi 3d") ||
    p.includes("cerita 3d") ||
    p.includes("cel shaded") ||
    p.includes("kuachi") ||
    p.includes("cerita") ||
    p.includes("story") ||
    p.includes("dalang") ||
    p.includes("komik") ||
    p.includes("sawah") ||
    p.includes("dongeng"))
  ) {
    skills.push(GEMINI_SKILLS.kacaurus3D);
    skills.push(GEMINI_SKILLS.creativeDirector);
  }

  // Motion Graphic & Kinetic Typography (Standar DMVTKN)
  if (
    !roblox &&
    (tool.id === "motion-designer" ||
    tool.id === "design-studio" ||
    p.includes("motion") ||
    p.includes("kinetic") ||
    p.includes("typography") ||
    p.includes("video") ||
    p.includes("reels") ||
    p.includes("tiktok") ||
    p.includes("shorts") ||
    p.includes("explainer") ||
    p.includes("dmvtkn") ||
    p.includes("animasi") ||
    p.includes("iklan") ||
    p.includes("promo"))
  ) {
    skills.push(GEMINI_SKILLS.motionGraphic);
    skills.push(GEMINI_SKILLS.creativeDirector);
  }

  // Game Development
  if (
    tool.id.startsWith("game-") ||
    p.includes("game") ||
    p.includes("canvas") ||
    p.includes("skor") ||
    p.includes("player")
  ) {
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
  if (
    hasFiles ||
    p.includes("error") ||
    p.includes("perbaiki") ||
    p.includes("bug") ||
    p.includes("kenapa") ||
    p.includes("rusak") ||
    p.includes("three")
  ) {
    skills.push(GEMINI_SKILLS.debugging);
    skills.push(GEMINI_SKILLS.fileAnalysis);
  }

  // Each skill once, even when several rules picked it.
  return skills.filter((skill, i) => skills.findIndex((s) => s.id === skill.id) === i);
}

/**
 * Menghasilkan system prompt lengkap yang disuntik skill Gemini aktif
 */
export function buildGeminiSkillPrompt(
  tool: ToolDef,
  prompt: string,
  hasFiles: boolean,
): { prompt: string; activeNames: string[] } {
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
