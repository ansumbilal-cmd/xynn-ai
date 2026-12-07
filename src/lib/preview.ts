export interface FileLike {
  path: string;
  content: string;
}

/** Inline local css/js into index.html so it can run inside a sandboxed iframe. */
export function buildPreviewDoc(files: FileLike[]): string | null {
  const index = files.find((f) => f.path === "index.html") ?? files.find((f) => f.path.endsWith(".html"));
  if (!index) return null;
  const byPath = new Map(files.map((f) => [f.path.replace(/^\.\//, ""), f.content]));
  let html = index.content;
  html = html.replace(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi, (tag, href: string) => {
    if (!/rel=["']stylesheet["']/i.test(tag)) return tag;
    const css = byPath.get(href.replace(/^\.\//, ""));
    return css === undefined ? tag : `<style>\n${css}\n</style>`;
  });
  html = html.replace(
    /<script\b([^>]*)src=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
    (tag, pre: string, src: string, post: string) => {
      const js = byPath.get(src.replace(/^\.\//, ""));
      if (js === undefined) return tag;
      return `<script${pre}${post}>\n${js.replace(/<\/script/gi, "<\\/script")}\n</script>`;
    },
  );
  return html;
}
