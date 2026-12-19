import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { strFromU8, unzipSync } from "fflate";
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  ChevronDown,
  FileArchive,
  FileText,
  Github,
  Loader2,
  Plug,
  RefreshCw,
  Server,
  Trash2,
  XCircle,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { AppNav } from "@/components/xynn/AppNav";
import { MODELS } from "@/lib/catalog";
import { MODEL_REGISTRY } from "@/lib/model-registry";
import { isReadable, type InstalledPlugin, type PluginFile } from "@/lib/plugins/adapter";
import {
  installPlugin,
  listPlugins,
  togglePlugin,
  uninstallPluginFn,
  updatePluginFn,
} from "@/lib/plugins.functions";

export const Route = createFileRoute("/_authenticated/plugins")({
  head: () => ({
    meta: [
      { title: "Plugin Hub — XYNN AI" },
      {
        name: "description",
        content:
          "Pasang plugin dan skill AI dari GitHub sekali, lalu pakai di semua model XYNN AI.",
      },
    ],
  }),
  component: PluginHub,
});

type Method = "github" | "zip" | "skill-md" | "mcp" | "xynn";
const METHODS: { id: Method; label: string; icon: typeof Github }[] = [
  { id: "github", label: "GitHub", icon: Github },
  { id: "zip", label: "ZIP", icon: FileArchive },
  { id: "skill-md", label: "SKILL.md", icon: FileText },
  { id: "mcp", label: "MCP", icon: Server },
  { id: "xynn", label: "Xynn Plugin", icon: Plug },
];

const MODEL_NAMES = [
  ...new Set([...Object.values(MODEL_REGISTRY).map((m) => m.label), ...MODELS.map((m) => m.name)]),
];

const XYNN_EXAMPLE = `{
  "name": "Gaya Kampung 3D",
  "version": "1.0.0",
  "author": "Nama kamu",
  "description": "Gaya visual kampung Indonesia 3D",
  "skills": [
    { "name": "kampung-3d", "description": "Desa Indonesia 3D, rumah genteng, pagar bambu", "instructions": "..." }
  ]
}`;

function PluginHub() {
  const qc = useQueryClient();
  const list = useServerFn(listPlugins);
  const install = useServerFn(installPlugin);
  const toggle = useServerFn(togglePlugin);
  const update = useServerFn(updatePluginFn);
  const remove = useServerFn(uninstallPluginFn);
  const plugins = useQuery({ queryKey: ["plugins"], queryFn: () => list() });
  const refresh = () => qc.invalidateQueries({ queryKey: ["plugins"] });

  const [method, setMethod] = useState<Method>("github");
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [zip, setZip] = useState<{ name: string; files: PluginFile[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const doInstall = useMutation({
    mutationFn: async () => {
      if (method === "github") return install({ data: { method, url } });
      if (method === "mcp") return install({ data: { method, url, name } });
      if (method === "skill-md") return install({ data: { method, name, text } });
      if (method === "xynn") return install({ data: { method, text } });
      if (!zip) throw new Error("Pilih file ZIP dulu.");
      return install({ data: { method: "zip", name: zip.name, files: zip.files } });
    },
    onSuccess: (p) => {
      toast.success(`${p.name} terpasang. Bisa dipakai semua model.`);
      setUrl("");
      setText("");
      setName("");
      setZip(null);
      void refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function readZip(file: File) {
    if (file.size > 30 * 1024 * 1024) {
      toast.error("ZIP terlalu besar (maks. 30 MB).");
      return;
    }
    try {
      const sizes: PluginFile[] = [];
      const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
        filter: (f) => {
          if (f.name.endsWith("/")) return false;
          sizes.push({ path: f.name, size: f.originalSize });
          return isReadable(f.name, f.originalSize);
        },
      });
      const files = sizes.map((f) =>
        entries[f.path] ? { ...f, text: strFromU8(entries[f.path]!) } : f,
      );
      setZip({ name: file.name, files });
    } catch {
      toast.error("File ini bukan ZIP yang bisa dibaca.");
    }
  }

  async function readText(file: File) {
    if (file.size > 200_000) {
      toast.error("File terlalu besar (maks. 200 KB).");
      return;
    }
    setText(await file.text());
    if (!name) setName(file.name.replace(/\.(md|json)$/i, ""));
  }

  const canInstall =
    !doInstall.isPending &&
    (method === "github" || method === "mcp"
      ? url.trim().length > 3
      : method === "zip"
        ? !!zip
        : text.trim().length > 0);

  return (
    <div className="min-h-screen bg-background pb-24">
      <AppNav />
      <main className="mx-auto max-w-[1100px] space-y-8 px-4 py-8">
        <header>
          <p className="label-mono text-primary">XYNN AI ECOSYSTEM</p>
          <h1 className="mt-1 text-3xl font-extrabold sm:text-4xl">Plugin Hub</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Pasang sekali, dipakai semua model: {MODEL_NAMES.slice(0, 4).join(", ")}
            {MODEL_NAMES.length > 4 ? `, dan ${MODEL_NAMES.length - 4} lainnya` : ""}. Panggil skill
            dengan menyebut namanya di pesan, misalnya{" "}
            <span className="font-mono text-foreground">/roblox</span>.
          </p>
        </header>

        <section className="rounded-2xl border bg-card p-4 shadow-float sm:p-6">
          <div className="-mx-1 flex gap-1 overflow-x-auto pb-1">
            {METHODS.map((m) => (
              <button
                key={m.id}
                onClick={() => setMethod(m.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  method === m.id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <m.icon className="size-3.5" />
                {m.label}
              </button>
            ))}
          </div>

          <div className="mt-4 space-y-3">
            {method === "github" && (
              <>
                <Input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="github.com/artemnovitckii/claude-animation-skills"
                  inputMode="url"
                />
                <p className="text-xs text-muted-foreground">
                  Repo publik. Bisa juga link folder:
                  github.com/pemilik/repo/tree/main/skills/roblox
                </p>
              </>
            )}
            {method === "mcp" && (
              <>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama (opsional)"
                />
                <Input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://server-mcp.contoh.com/mcp"
                  inputMode="url"
                />
                <p className="text-xs text-muted-foreground">
                  Server MCP jarak jauh (https). Xynn membaca daftar tool-nya; server yang butuh
                  login belum didukung.
                </p>
              </>
            )}
            {method === "zip" && (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".zip"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && readZip(e.target.files[0])}
                />
                <Button
                  variant="outline"
                  onClick={() => fileRef.current?.click()}
                  className="w-full sm:w-auto"
                >
                  <FileArchive />{" "}
                  {zip ? `${zip.name} · ${zip.files.length} file` : "Pilih file ZIP"}
                </Button>
              </>
            )}
            {(method === "skill-md" || method === "xynn") && (
              <>
                {method === "skill-md" && (
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nama skill (opsional, dibaca dari frontmatter)"
                  />
                )}
                <Textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={8}
                  className="font-mono text-xs"
                  placeholder={
                    method === "xynn"
                      ? XYNN_EXAMPLE
                      : "---\nname: kampung-3d\ndescription: ...\n---\n\n# Instruksi skill"
                  }
                />
                <input
                  ref={fileRef}
                  type="file"
                  accept={method === "xynn" ? ".json" : ".md,.txt"}
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && readText(e.target.files[0])}
                />
                <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()}>
                  <FileText /> Unggah file
                </Button>
              </>
            )}
            <Button
              onClick={() => doInstall.mutate()}
              disabled={!canInstall}
              className="w-full sm:w-auto"
            >
              {doInstall.isPending ? <Loader2 className="animate-spin" /> : <Plug />}
              {doInstall.isPending ? "Memasang & menganalisis…" : "Pasang plugin"}
            </Button>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-bold">Plugin Library</h2>
          {plugins.isLoading && <p className="text-sm text-muted-foreground">Memuat…</p>}
          {plugins.error && (
            <p className="text-sm text-destructive">{(plugins.error as Error).message}</p>
          )}
          {plugins.data?.length === 0 && (
            <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              Belum ada plugin. Coba pasang{" "}
              <span className="font-mono">artemnovitckii/claude-animation-skills</span>.
            </div>
          )}
          {plugins.data?.map((p) => (
            <PluginCard
              key={p.id}
              plugin={p}
              onToggle={(enabled, skillId) =>
                toggle({ data: { pluginId: p.id, enabled, skillId } }).then(refresh, (e: Error) =>
                  toast.error(e.message),
                )
              }
              onUpdate={() =>
                update({ data: { pluginId: p.id } }).then(
                  (r) => {
                    toast.success(
                      r.changed ? `${p.name} diperbarui.` : `${p.name} sudah versi terbaru.`,
                    );
                    void refresh();
                  },
                  (e: Error) => toast.error(e.message),
                )
              }
              onRemove={() =>
                confirmRemove(p.name) &&
                remove({ data: { pluginId: p.id } }).then(
                  () => {
                    toast.success(`${p.name} dihapus.`);
                    void refresh();
                  },
                  (e: Error) => toast.error(e.message),
                )
              }
            />
          ))}
        </section>
      </main>
    </div>
  );
}

function confirmRemove(name: string) {
  return window.confirm(`Hapus ${name}? Semua model berhenti memakainya.`);
}

const COMPAT: Record<
  InstalledPlugin["compatibility"],
  { label: string; cls: string; icon: typeof CheckCircle2 }
> = {
  full: {
    label: "Kompatibel penuh",
    cls: "text-emerald-400 border-emerald-400/30",
    icon: CheckCircle2,
  },
  partial: { label: "Sebagian", cls: "text-amber-400 border-amber-400/30", icon: AlertTriangle },
  unsupported: {
    label: "Belum didukung",
    cls: "text-destructive border-destructive/30",
    icon: XCircle,
  },
};

function PluginCard({
  plugin: p,
  onToggle,
  onUpdate,
  onRemove,
}: {
  plugin: InstalledPlugin;
  onToggle: (enabled: boolean, skillId?: string) => void;
  onUpdate: () => Promise<unknown>;
  onRemove: () => unknown;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const c = COMPAT[p.compatibility];
  return (
    <article className="rounded-2xl border bg-card p-4 shadow-float">
      <div className="flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary">
          <Box className="size-5 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="truncate font-bold">{p.name}</h3>
            <span className="font-mono text-xs text-muted-foreground">v{p.version}</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${c.cls}`}
            >
              <c.icon className="size-3" /> {c.label}
            </span>
            {p.status === "error" && (
              <span className="rounded-full border border-destructive/30 px-2 py-0.5 text-[11px] text-destructive">
                Error
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            oleh {p.author} ·{" "}
            {p.sourceUrl ? (
              <a
                href={p.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2"
              >
                {p.source === "github" ? "GitHub" : p.source.toUpperCase()}
              </a>
            ) : (
              p.source.toUpperCase()
            )}
          </p>
          {p.description && <p className="mt-2 line-clamp-2 text-sm">{p.description}</p>}
        </div>
        <Switch
          checked={p.enabled}
          onCheckedChange={(v) => onToggle(v)}
          aria-label={`Aktifkan ${p.name}`}
        />
      </div>

      <p className="mt-3 text-xs text-muted-foreground">{p.compatibilityNote}</p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => setOpen((o) => !o)}>
          <ChevronDown className={`transition-transform ${open ? "rotate-180" : ""}`} />
          {p.skills.length} skill · {p.tools.length} skrip · {p.services.length} layanan
        </Button>
        <span className="flex-1" />
        {(p.source === "github" || p.source === "mcp") && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void onUpdate().finally(() => setBusy(false));
            }}
          >
            {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />} Update
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={onRemove} className="text-destructive">
          <Trash2 /> Uninstall
        </Button>
      </div>

      {open && (
        <div className="mt-3 space-y-4 border-t pt-3 text-sm">
          {p.warnings.map((w) => (
            <p key={w} className="flex gap-2 text-xs text-amber-400">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {w}
            </p>
          ))}
          {p.skills.length > 0 && (
            <Group title="Skill instruksi — dipakai semua model">
              {p.skills.map((s) => (
                <li key={s.id} className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 font-mono text-xs font-semibold">
                      /{s.id}
                      {p.enabled && s.enabled && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-1.5 py-px font-sans text-[10px] font-medium text-emerald-500">
                          <CheckCircle2 className="size-3" /> Aktif
                        </span>
                      )}
                    </p>
                    <p className="line-clamp-2 text-xs text-muted-foreground">{s.description}</p>
                  </div>
                  <Switch
                    checked={s.enabled}
                    onCheckedChange={(v) => onToggle(v, s.id)}
                    aria-label={`Aktifkan ${s.name}`}
                  />
                </li>
              ))}
            </Group>
          )}
          {p.tools.length > 0 && (
            <details className="group rounded-lg border border-dashed px-3 py-2">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs text-muted-foreground">
                <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
                {p.tools.length} file skrip bawaan plugin (opsional)
              </summary>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Skill di atas sudah aktif lewat SKILL.md. Skrip ini dibuat untuk runner lokal; XYNN
                membuat ulang hasilnya langsung di preview, jadi tidak perlu dijalankan.
              </p>
              <ul className="mt-2 space-y-1">
                {p.tools.slice(0, 12).map((t) => (
                  <li key={t.id} className="font-mono text-[11px] text-muted-foreground/80">
                    {t.path} <span className="opacity-60">({t.runtime})</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {p.services.length > 0 && (
            <Group title="Layanan eksternal">
              {p.services.map((s) => (
                <li key={s.id} className="text-xs">
                  <span className="font-semibold">{s.name}</span>{" "}
                  <span className="text-muted-foreground">
                    ·{" "}
                    {s.status === "reachable"
                      ? `terhubung, ${s.tools.length} tool`
                      : s.status === "needs-local-runner"
                        ? "program lokal, tidak dijalankan"
                        : s.status === "unreachable"
                          ? "tidak bisa dihubungi"
                          : "belum dicek"}
                  </span>
                  {s.tools.length > 0 && (
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {s.tools.map((t) => t.name).join(", ")}
                    </p>
                  )}
                </li>
              ))}
            </Group>
          )}
          {p.dependencies.length > 0 && (
            <Group title="Dependensi">
              <li className="flex flex-wrap gap-1.5">
                {p.dependencies.map((d) => (
                  <span
                    key={`${d.ecosystem}-${d.name}`}
                    className={`rounded-full border px-2 py-0.5 font-mono text-[11px] ${d.provided ? "text-emerald-400" : "text-muted-foreground"}`}
                    title={d.provided ? "Sudah tersedia di preview Xynn" : "Tidak tersedia di Xynn"}
                  >
                    {d.name}
                    {d.version ? `@${d.version}` : ""}
                  </span>
                ))}
              </li>
            </Group>
          )}
          {p.configFiles.length > 0 && (
            <Group title="File konfigurasi terbaca">
              <li className="font-mono text-[11px] text-muted-foreground">
                {p.configFiles.join(" · ")}
              </li>
            </Group>
          )}
        </div>
      )}
    </article>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="label-mono mb-1.5 text-muted-foreground">{title}</p>
      <ul className="space-y-2">{children}</ul>
    </div>
  );
}
