export interface FileLike {
  path: string;
  content: string;
}

const THREE_VERSION = "0.160.0";
const PROJECT = "@project/";

function clean(path: string): string {
  return path.replace(/^\.\//, "");
}

function resolve(fromFile: string, spec: string): string {
  const parts = fromFile.split("/").slice(0, -1);
  for (const seg of spec.split("/")) {
    if (seg === "." || seg === "") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return parts.join("/");
}

function base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Point relative imports at import-map names, so project modules can import each other inside one document. */
function rewriteImports(code: string, fromFile: string, js: Map<string, string>): string {
  return code.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(["'])(\.{1,2}\/[^"'\n]+)\2/g, (whole, lead: string, quote: string, spec: string) => {
    const target = resolve(fromFile, spec);
    const found = js.has(target) ? target : js.has(`${target}.js`) ? `${target}.js` : null;
    return found ? `${lead}${quote}${PROJECT}${found}${quote}` : whole;
  });
}

// Runs inside the preview only: tells the workspace about script errors so they are not silent.
const REPORTER = `<script>(function(){function s(m){try{parent.postMessage({source:"xynn-preview",message:String(m).slice(0,400)},"*")}catch(e){}}
addEventListener("error",function(e){var t=e.target;if(t&&t!==window&&(t.src||t.href))s("Gagal memuat "+(t.src||t.href).slice(0,120));else s((e.message||"Script error")+(e.lineno?" (baris "+e.lineno+")":""))},true);
addEventListener("unhandledrejection",function(e){s(e.reason&&e.reason.message||e.reason)});})();</script>`;

// Universal MP4 / WebM canvas animation recorder bridge (60 FPS)
const RECORDER = `<script>(function(){
  window.addEventListener("message", function(e){
    if (!e.data || e.data.type !== "xynn-start-recording") return;
    var duration = (e.data.duration || 10) * 1000;
    var fps = e.data.fps || 60;
    var canvas = document.querySelector("canvas");
    if (!canvas) {
      parent.postMessage({ source: "xynn-preview", type: "record-error", message: "Tidak ada canvas animasi yang ditemukan untuk direkam." }, "*");
      return;
    }
    try {
      if (typeof window.restartAnimation === "function") {
        try { window.restartAnimation(); } catch(err){}
      }
      var stream = canvas.captureStream ? canvas.captureStream(fps) : null;
      if (!stream) {
        parent.postMessage({ source: "xynn-preview", type: "record-error", message: "Browser tidak mendukung captureStream pada canvas." }, "*");
        return;
      }
      var mimeType = "";
      var types = [
        'video/mp4;codecs="avc1.42E01E,mp4a.40.2"',
        'video/mp4',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm'
      ];
      for (var i = 0; i < types.length; i++) {
        if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(types[i])) {
          mimeType = types[i];
          break;
        }
      }
      var recorder = new MediaRecorder(stream, mimeType ? { mimeType: mimeType, videoBitsPerSecond: 8000000 } : undefined);
      var chunks = [];
      recorder.ondataavailable = function(ev) {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = function() {
        var blob = new Blob(chunks, { type: mimeType || "video/mp4" });
        var reader = new FileReader();
        reader.onloadend = function() {
          parent.postMessage({
            source: "xynn-preview",
            type: "record-done",
            dataUrl: reader.result,
            mimeType: mimeType || "video/mp4"
          }, "*");
        };
        reader.readAsDataURL(blob);
      };

      recorder.start(100);
      parent.postMessage({ source: "xynn-preview", type: "record-started", duration: duration / 1000 }, "*");

      var start = Date.now();
      var ticker = setInterval(function() {
        var elapsed = (Date.now() - start) / 1000;
        var pct = Math.min(99, Math.round((elapsed / (duration / 1000)) * 100));
        parent.postMessage({ source: "xynn-preview", type: "record-progress", percent: pct, elapsed: Math.round(elapsed) }, "*");
      }, 300);

      setTimeout(function() {
        clearInterval(ticker);
        if (recorder.state === "recording") {
          recorder.stop();
        }
      }, duration);
    } catch(err) {
      parent.postMessage({ source: "xynn-preview", type: "record-error", message: err && err.message ? err.message : String(err) }, "*");
    }
  });
})();</script>`;

/** Turn the project files into one HTML document that runs inside a sandboxed iframe. */
export function buildPreviewDoc(files: FileLike[], options: { report?: boolean } = {}): string | null {
  const index = files.find((f) => clean(f.path) === "index.html") ?? files.find((f) => f.path.endsWith(".html"));
  if (!index) return null;
  const indexPath = clean(index.path);
  const byPath = new Map(files.map((f) => [clean(f.path), f.content]));
  const js = new Map([...byPath].filter(([path]) => /\.m?js$/.test(path)));

  const imports: Record<string, string> = {
    three: `https://unpkg.com/three@${THREE_VERSION}/build/three.module.js`,
    "three/addons/": `https://unpkg.com/three@${THREE_VERSION}/examples/jsm/`,
  };
  let html = index.content;
  // The document can hold one import map: fold the project's own map into ours.
  html = html.replace(/<script\b[^>]*type=["']importmap["'][^>]*>([\s\S]*?)<\/script>/gi, (_tag, body: string) => {
    try {
      const own = (JSON.parse(body) as { imports?: Record<string, string> }).imports ?? {};
      for (const [key, value] of Object.entries(own)) if (typeof value === "string" && !(key in imports)) imports[key] = value;
    } catch {
      /* unreadable map: ours still applies */
    }
    return "";
  });
  for (const [path, code] of js) imports[`${PROJECT}${path}`] = `data:text/javascript;base64,${base64(rewriteImports(code, path, js))}`;

  html = html.replace(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi, (tag, href: string) => {
    if (!/rel=["']stylesheet["']/i.test(tag)) return tag;
    const css = byPath.get(resolve(indexPath, href));
    return css === undefined ? tag : `<style>\n${css}\n</style>`;
  });
  html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (tag, attrs: string, body: string) => {
    const isModule = /type=["']module["']/i.test(attrs);
    const src = /\bsrc=["']([^"']+)["']/i.exec(attrs)?.[1];
    if (src === undefined) return isModule ? `<script${attrs}>${rewriteImports(body, indexPath, js)}</script>` : tag;
    const path = resolve(indexPath, src);
    const code = js.get(path);
    if (code === undefined) return tag;
    const rest = attrs.replace(/\s*\bsrc=["'][^"']+["']/i, "");
    if (isModule) return `<script${rest}>import "${PROJECT}${path}";</script>`;
    return `<script${rest}>\n${code.replace(/<\/script/gi, "<\\/script")}\n</script>`;
  });

  const head = `${options.report ? REPORTER : ""}${RECORDER}<script type="importmap">${JSON.stringify({ imports }).replace(/</g, "\\u003c")}</script>`;
  if (/<head\b[^>]*>/i.test(html)) return html.replace(/<head\b[^>]*>/i, (tag) => `${tag}${head}`);
  if (/<html\b[^>]*>/i.test(html)) return html.replace(/<html\b[^>]*>/i, (tag) => `${tag}<head>${head}</head>`);
  return `${head}${html}`;
}
