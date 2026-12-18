---
name: xynn-model-routing
description: Menambah, mengganti, atau men-debug model Gemini/Claude/GPT dan fallback di xynn-ai. Pakai saat user meminta model baru, model gagal, atau kuota gateway habis.
---

# xynn-model-routing

## Langkah
1. Baca `src/lib/model-registry.ts` (MODEL_REGISTRY, FALLBACK_PRIORITY, classifyFailure).
2. Baca `src/lib/gemini-versions.ts` dan `src/lib/catalog.ts` untuk label, biaya, dan mode.
3. Tambah/ubah entri hanya di `MODEL_REGISTRY`; set `transport` ke "gateway" atau "google-direct".
4. Jika model lewat gateway, pastikan namanya ada di katalog gateway
   (lihat `gatewayCatalog()` dan `src/generated/ai-gateway/models.d.ts` — file generated, jangan diedit).
5. Ubah `callModel` di `src/lib/build.server.ts` hanya bila butuh cabang provider baru.
6. Jalankan `bun scripts/check-models.ts` (pakai `.env.local` bila butuh key), lalu
   `bun run test` dan `bun run build`.
7. Jangan mengubah tabel `plans` lewat migrasi; minta perubahan data/skema lewat Lovable.
