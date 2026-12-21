import { FileAudio, RotateCcw, Trash2, Wand2 } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";

export function SpecEditor({
  text,
  onText,
  onApply,
  onExample,
  error,
  warnings,
  audioName,
  onAudio,
  onClearAudio,
  disabled,
}: {
  text: string;
  onText: (v: string) => void;
  onApply: () => void;
  onExample: () => void;
  error: string | null;
  warnings: string[];
  audioName: string | null;
  onAudio: (file: File) => void;
  onClearAudio: () => void;
  disabled: boolean;
}) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <section className="rounded-2xl border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-base font-bold">SceneSpec (JSON)</h2>
        <span className="text-xs text-muted-foreground">Model hanya mengisi data ini</span>
      </div>
      <textarea
        aria-label="SceneSpec JSON"
        value={text}
        onChange={(e) => onText(e.target.value)}
        spellCheck={false}
        disabled={disabled}
        className="mt-3 h-64 w-full resize-y rounded-xl border bg-secondary/50 p-3 font-mono text-xs leading-relaxed outline-hidden focus:border-primary"
      />
      {error ? <p className="mt-2 text-sm text-destructive">{error}</p> : null}
      {warnings.length ? (
        <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
          {warnings.map((w) => (
            <li key={w}>• {w}</li>
          ))}
        </ul>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button className="min-h-11" onClick={onApply} disabled={disabled}>
          <Wand2 /> Terapkan
        </Button>
        <Button className="min-h-11" variant="outline" onClick={onExample} disabled={disabled}>
          <RotateCcw /> Pakai contoh
        </Button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4">
        <input
          ref={file}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onAudio(f);
            e.target.value = "";
          }}
        />
        <Button
          className="min-h-11"
          variant="outline"
          onClick={() => file.current?.click()}
          disabled={disabled}
        >
          <FileAudio /> {audioName ? "Ganti audio" : "Tambah audio"}
        </Button>
        {audioName ? (
          <>
            <span className="min-w-0 flex-1 truncate text-sm">{audioName}</span>
            <Button
              className="min-h-11 min-w-11"
              size="icon"
              variant="ghost"
              aria-label="Hapus audio"
              onClick={onClearAudio}
              disabled={disabled}
            >
              <Trash2 />
            </Button>
          </>
        ) : (
          <span className="text-xs text-muted-foreground">
            Opsional. Video ikut sepanjang audio kalau audionya lebih panjang.
          </span>
        )}
      </div>
    </section>
  );
}
