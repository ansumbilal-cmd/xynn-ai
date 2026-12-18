# xynn-ai guardrails (Antigravity)

## Batas yang dikelola Lovable
- Jangan menambah/mengubah `supabase/migrations/` atau `drizzle/`. Perubahan skema diminta lewat Lovable.
- Jangan mengedit file ber-header "automatically generated" (mis. `src/routeTree.gen.ts`,
  `src/integrations/supabase/types.ts`, `src/generated/**`).
- Jangan force-push, rebase, amend, atau squash commit yang sudah di-push. Branch harus tetap bisa di-build.
- Secret dikelola Lovable. Jangan menaruh nilai secret di repo.

## AI & model
- Semua panggilan model lewat `@lovable.dev/ai-gateway` atau jalur Google-direct yang
  sudah ada di `src/lib/build.server.ts`. Jangan menambah SDK model baru tanpa diminta.
- Daftar model, ID API, dan urutan fallback HANYA di `src/lib/model-registry.ts`
  (single source of truth). Jangan hardcode nama model di tempat lain.
- `plans.gemini_slug` menyimpan label plan, bukan nama model; resolusi via `resolveAccess`
  dan `withFallback`.

## Run workspace
- Run AI hanya dimulai lewat `src/lib/run-store.ts`, tidak pernah `fetch` langsung dari screen.

## Kode server
- Logika yang memakai `supabaseAdmin` atau secret hanya di `*.server.ts` atau `src/routes/api/*`.
- `LOVABLE_API_KEY` dan `GEMINI_API_KEY` tidak boleh dibaca di kode browser; jangan pakai prefiks `VITE_` untuk secret.
- Protokol output build: blok `=== FILE: <path> ===` ... `=== END FILE ===`,
  plus `=== SUMMARY ===` / `=== ASK ===`. Jika mengubah format, perbarui
  `parseFiles`, `parseSection`, dan `detectIssues` bersamaan.
- Pesan error untuk user berbahasa Indonesia (ikuti gaya `detectIssues`).

## Sebelum selesai
- Jalankan `bun run lint` dan `bun run test`, lalu `bun run build`.
