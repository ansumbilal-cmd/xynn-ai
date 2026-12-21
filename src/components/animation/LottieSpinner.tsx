import { Lottie } from "lottie-react";

// A tiny inline Lottie (no network): a rotating arc in the brand colour.
const SPIN = {
  v: "5.7.4",
  fr: 30,
  ip: 0,
  op: 30,
  w: 64,
  h: 64,
  nm: "spin",
  ddd: 0,
  assets: [],
  layers: [
    {
      ddd: 0,
      ind: 1,
      ty: 4,
      nm: "arc",
      sr: 1,
      ks: {
        o: { a: 0, k: 100 },
        r: {
          a: 1,
          k: [
            { t: 0, s: [0], i: { x: [0.5], y: [0.5] }, o: { x: [0.5], y: [0.5] } },
            { t: 30, s: [360] },
          ],
        },
        p: { a: 0, k: [32, 32, 0] },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
      },
      ao: 0,
      shapes: [
        {
          ty: "gr",
          nm: "g",
          it: [
            { ty: "el", nm: "e", p: { a: 0, k: [0, 0] }, s: { a: 0, k: [44, 44] } },
            { ty: "tm", nm: "t", s: { a: 0, k: 0 }, e: { a: 0, k: 70 }, o: { a: 0, k: 0 }, m: 1 },
            {
              ty: "st",
              nm: "s",
              c: { a: 0, k: [0.36, 0.33, 0.95, 1] },
              o: { a: 0, k: 100 },
              w: { a: 0, k: 6 },
              lc: 2,
              lj: 2,
            },
            {
              ty: "tr",
              p: { a: 0, k: [0, 0] },
              a: { a: 0, k: [0, 0] },
              s: { a: 0, k: [100, 100] },
              r: { a: 0, k: 0 },
              o: { a: 0, k: 100 },
            },
          ],
        },
      ],
      ip: 0,
      op: 30,
      st: 0,
      bm: 0,
    },
  ],
};

export function LottieSpinner({ className }: { className?: string }) {
  return <Lottie src={SPIN} autoplay loop className={className ?? ""} aria-hidden />;
}
