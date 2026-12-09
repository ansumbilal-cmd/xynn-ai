export type DiffOp = { t: "same" | "add" | "del"; text: string };

/** Line diff: common head and tail are skipped, the middle uses a longest-common-subsequence table. */
export function lineDiff(before: string, after: string): DiffOp[] {
  const a = before === "" ? [] : before.split("\n");
  const b = after === "" ? [] : after.split("\n");
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const am = a.slice(head, a.length - tail);
  const bm = b.slice(head, b.length - tail);
  const ops: DiffOp[] = a.slice(0, head).map((text) => ({ t: "same", text }));
  const n = am.length;
  const m = bm.length;
  if (n * m > 4_000_000) {
    for (const text of am) ops.push({ t: "del", text });
    for (const text of bm) ops.push({ t: "add", text });
  } else {
    const w = m + 1;
    const table = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        table[i * w + j] = am[i] === bm[j] ? (table[(i + 1) * w + j + 1] ?? 0) + 1 : Math.max(table[(i + 1) * w + j] ?? 0, table[i * w + j + 1] ?? 0);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (am[i] === bm[j]) {
        ops.push({ t: "same", text: am[i] ?? "" });
        i++;
        j++;
      } else if ((table[(i + 1) * w + j] ?? 0) >= (table[i * w + j + 1] ?? 0)) {
        ops.push({ t: "del", text: am[i] ?? "" });
        i++;
      } else {
        ops.push({ t: "add", text: bm[j] ?? "" });
        j++;
      }
    }
    for (; i < n; i++) ops.push({ t: "del", text: am[i] ?? "" });
    for (; j < m; j++) ops.push({ t: "add", text: bm[j] ?? "" });
  }
  for (const text of a.slice(a.length - tail)) ops.push({ t: "same", text });
  return ops;
}

export function diffStats(before: string, after: string): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const op of lineDiff(before, after)) {
    if (op.t === "add") added++;
    else if (op.t === "del") removed++;
  }
  return { added, removed };
}
