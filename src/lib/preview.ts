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

  const head = `${options.report ? REPORTER : ""}<script type="importmap">${JSON.stringify({ imports }).replace(/</g, "\\u003c")}</script>`;
  if (/<head\b[^>]*>/i.test(html)) return html.replace(/<head\b[^>]*>/i, (tag) => `${tag}${head}`);
  if (/<html\b[^>]*>/i.test(html)) return html.replace(/<html\b[^>]*>/i, (tag) => `${tag}<head>${head}</head>`);
  return `${head}${html}`;
}
