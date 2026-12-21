import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * XYNN's robot in the chat slot. Pure SVG + CSS, no sound.
 * - talking:  mouth moves while the AI answers (silent)
 * - writing:  writes in an open book (plan / writing a reply)
 * - building: types on a laptop (build runs)
 * - playing:  plays with a ball while waiting
 * - excited:  jumps with arms up when a run finishes well
 * - sad:      droops with a tear when something fails
 */
export type RobotMood = "talking" | "writing" | "building" | "playing" | "excited" | "sad";

const MOOD_LABEL: Record<RobotMood, string> = {
  talking: "Robot XYNN sedang ngomong",
  writing: "Robot XYNN sedang menulis di buku",
  building: "Robot XYNN sedang membangun pakai laptop",
  playing: "Robot XYNN sedang bermain",
  excited: "Robot XYNN semangat",
  sad: "Robot XYNN sedih",
};

const CSS = `
.xr-svg [class*="xr-"]{transform-box:fill-box}
.xr-bob{animation:xr-bob 2.4s ease-in-out infinite;transform-origin:center}
.xr-jump{animation:xr-jump .9s cubic-bezier(.3,1.6,.5,1) infinite;transform-origin:bottom}
.xr-droop{animation:xr-droop 3s ease-in-out infinite;transform-origin:bottom}
.xr-blink{animation:xr-blink 4s infinite;transform-origin:center}
.xr-antenna{animation:xr-glow 1.2s ease-in-out infinite}
.xr-mouth-talk{animation:xr-talk .32s ease-in-out infinite alternate;transform-origin:center}
.xr-pen{animation:xr-pen 1.1s ease-in-out infinite;transform-origin:center}
.xr-line{animation:xr-line 2.2s linear infinite;stroke-dasharray:22;stroke-dashoffset:22}
.xr-type-l{animation:xr-type .26s ease-in-out infinite alternate;transform-origin:top}
.xr-type-r{animation:xr-type .26s ease-in-out .13s infinite alternate;transform-origin:top}
.xr-code{animation:xr-code 1.6s steps(4) infinite}
.xr-ball{animation:xr-ball 1s cubic-bezier(.5,0,.5,1) infinite}
.xr-arm-up-l{animation:xr-wave-l .45s ease-in-out infinite alternate;transform-origin:center}
.xr-arm-up-r{animation:xr-wave-r .45s ease-in-out infinite alternate;transform-origin:center}
.xr-spark{animation:xr-spark 1s ease-in-out infinite}
.xr-tear{animation:xr-tear 1.8s ease-in infinite}
.xr-toss{animation:xr-toss .5s ease-in-out infinite alternate;transform-origin:left top}
@keyframes xr-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-2.5px)}}
@keyframes xr-jump{0%,100%{transform:translateY(0) scaleY(1)}15%{transform:translateY(0) scaleY(.92)}50%{transform:translateY(-9px) scaleY(1.03)}}
@keyframes xr-droop{0%,100%{transform:translateY(1px) rotate(-2deg)}50%{transform:translateY(2px) rotate(2deg)}}
@keyframes xr-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
@keyframes xr-glow{0%,100%{opacity:1}50%{opacity:.35}}
@keyframes xr-talk{from{transform:scaleY(.25)}to{transform:scaleY(1.15)}}
@keyframes xr-pen{0%{transform:translate(0,0) rotate(0)}25%{transform:translate(4px,-1px) rotate(-6deg)}50%{transform:translate(8px,0) rotate(0)}75%{transform:translate(4px,1px) rotate(5deg)}100%{transform:translate(0,0)}}
@keyframes xr-line{to{stroke-dashoffset:0}}
@keyframes xr-type{from{transform:translateY(0)}to{transform:translateY(2.5px)}}
@keyframes xr-code{0%{opacity:.25}50%{opacity:1}100%{opacity:.25}}
@keyframes xr-ball{0%,100%{transform:translateY(0)}50%{transform:translateY(-22px)}}
@keyframes xr-wave-l{from{transform:rotate(-8deg)}to{transform:rotate(12deg)}}
@keyframes xr-wave-r{from{transform:rotate(8deg)}to{transform:rotate(-12deg)}}
@keyframes xr-spark{0%,100%{opacity:0;transform:scale(.4)}50%{opacity:1;transform:scale(1)}}
@keyframes xr-tear{0%{opacity:0;transform:translateY(0)}20%{opacity:1}100%{opacity:0;transform:translateY(10px)}}
@keyframes xr-toss{from{transform:rotate(0)}to{transform:rotate(-14deg)}}
@media (prefers-reduced-motion:reduce){.xr-svg *{animation:none!important}}
`;

export function RobotMascot({
  mood,
  size = 72,
  className,
}: {
  mood: RobotMood;
  size?: number;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const id = (n: string) => `xr${uid}${n}`;
  const shell = `url(#${id("shell")})`;
  const visor = `url(#${id("visor")})`;
  const glow = `url(#${id("glow")})`;
  const motion = mood === "excited" ? "xr-jump" : mood === "sad" ? "xr-droop" : "xr-bob";
  return (
    <span
      role="img"
      aria-label={MOOD_LABEL[mood]}
      className={cn("inline-block shrink-0", className)}
      style={{ width: size, height: size }}
    >
      <style>{CSS}</style>
      <svg viewBox="0 0 120 120" className="xr-svg size-full overflow-visible" aria-hidden>
        <defs>
          <radialGradient id={id("shell")} cx="35%" cy="28%" r="80%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="45%" stopColor="#e6e9f5" />
            <stop offset="85%" stopColor="#a9b0cc" />
            <stop offset="100%" stopColor="#8088a8" />
          </radialGradient>
          <radialGradient id={id("visor")} cx="40%" cy="30%" r="85%">
            <stop offset="0%" stopColor="#2b3480" />
            <stop offset="70%" stopColor="#0d1236" />
            <stop offset="100%" stopColor="#060820" />
          </radialGradient>
          <radialGradient id={id("glow")} cx="35%" cy="30%" r="75%">
            <stop offset="0%" stopColor={mood === "sad" ? "#d4d4d8" : "#c7c9ff"} />
            <stop offset="60%" stopColor={mood === "sad" ? "#a1a1aa" : "#6d6af8"} />
            <stop offset="100%" stopColor={mood === "sad" ? "#71717a" : "#3b37c8"} />
          </radialGradient>
        </defs>

        <ellipse cx="60" cy="114" rx="26" ry="4" fill="#000" opacity="0.12" />

        {mood === "playing" ? (
          <g className="xr-ball">
            <circle cx="98" cy="58" r="7.5" fill={glow} />
            <ellipse cx="95.5" cy="55" rx="2.4" ry="1.6" fill="#fff" opacity="0.8" />
          </g>
        ) : null}

        {mood === "excited" ? (
          <g fill="#6d6af8">
            <path className="xr-spark" d="M14 24 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z" />
            <path
              className="xr-spark"
              style={{ animationDelay: ".35s" }}
              d="M104 14 l1.6 4 4 1.6 -4 1.6 -1.6 4 -1.6 -4 -4 -1.6 4 -1.6z"
            />
            <path
              className="xr-spark"
              style={{ animationDelay: ".7s" }}
              d="M108 60 l1.3 3.2 3.2 1.3 -3.2 1.3 -1.3 3.2 -1.3 -3.2 -3.2 -1.3 3.2 -1.3z"
            />
          </g>
        ) : null}

        <g className={motion}>
          {/* feet */}
          <ellipse cx="50" cy="106" rx="8" ry="5.5" fill={shell} />
          <ellipse cx="70" cy="106" rx="8" ry="5.5" fill={shell} />

          {/* round body */}
          <circle cx="60" cy="84" r="20" fill={shell} />
          <ellipse cx="53" cy="75" rx="7" ry="4.5" fill="#fff" opacity="0.7" />
          <circle
            cx="60"
            cy="86"
            r="5.5"
            fill={glow}
            className={mood !== "sad" ? "xr-antenna" : undefined}
          />

          <Arms mood={mood} shell={shell} />

          <g transform={mood === "sad" ? "translate(0 3)" : undefined}>
            {/* antenna */}
            <line
              x1="60"
              y1="8"
              x2="60"
              y2="16"
              stroke="#8088a8"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <circle
              cx="60"
              cy="7"
              r="4.5"
              fill={glow}
              className={mood !== "sad" ? "xr-antenna" : undefined}
            />
            {/* round head */}
            <circle cx="60" cy="40" r="25" fill={shell} />
            <ellipse cx="60" cy="42" rx="18" ry="13.5" fill={visor} />
            <ellipse cx="53" cy="34" rx="7" ry="3" fill="#fff" opacity="0.18" />
            <ellipse cx="49" cy="25" rx="8" ry="4" fill="#fff" opacity="0.85" />
            <Face mood={mood} />
          </g>
        </g>

        {mood === "writing" ? <Book /> : null}
        {mood === "building" ? <Laptop /> : null}
      </svg>
    </span>
  );
}

function Face({ mood }: { mood: RobotMood }) {
  const c = "#7dd3fc";
  if (mood === "excited") {
    return (
      <g stroke={c} strokeWidth="3" strokeLinecap="round" fill="none">
        <path d="M48 41 q4 -6 8 0" />
        <path d="M64 41 q4 -6 8 0" />
        <path d="M54 46 q6 6 12 0" />
      </g>
    );
  }
  if (mood === "sad") {
    return (
      <g>
        <g stroke={c} strokeWidth="2.2" strokeLinecap="round" fill="none">
          <path d="M47 37 l7 -3" />
          <path d="M73 37 l-7 -3" />
          <path d="M54 50 q6 -4.5 12 0" />
        </g>
        <ellipse cx="52" cy="42" rx="3" ry="2.4" fill={c} />
        <ellipse cx="68" cy="42" rx="3" ry="2.4" fill={c} />
        <path className="xr-tear" fill={c} d="M50 46 q2 3 0 5 q-2 -2 0 -5z" />
      </g>
    );
  }
  const y = mood === "writing" || mood === "building" ? 43 : 40;
  return (
    <g>
      <g className="xr-blink">
        <ellipse cx="52" cy={y} rx="4" ry="4.5" fill={c} />
        <ellipse cx="68" cy={y} rx="4" ry="4.5" fill={c} />
        <circle cx="53.3" cy={y - 1.6} r="1.2" fill="#fff" />
        <circle cx="69.3" cy={y - 1.6} r="1.2" fill="#fff" />
      </g>
      {mood === "talking" ? (
        <ellipse cx="60" cy="49" rx="4.5" ry="2.8" className="xr-mouth-talk" fill={c} />
      ) : mood === "playing" ? (
        <path
          d="M55 47.5 q5 5 10 0"
          stroke={c}
          strokeWidth="2.4"
          strokeLinecap="round"
          fill="none"
        />
      ) : (
        <line x1="56" y1="49" x2="64" y2="49" stroke={c} strokeWidth="2.4" strokeLinecap="round" />
      )}
    </g>
  );
}

function Arms({ mood, shell }: { mood: RobotMood; shell: string }) {
  const hand = (cx: number, cy: number, r = 6.5) => <circle cx={cx} cy={cy} r={r} fill={shell} />;
  if (mood === "excited") {
    return (
      <>
        <g className="xr-arm-up-l">{hand(34, 62)}</g>
        <g className="xr-arm-up-r">{hand(86, 62)}</g>
      </>
    );
  }
  if (mood === "sad") {
    return (
      <>
        {hand(38, 92)}
        {hand(82, 92)}
      </>
    );
  }
  if (mood === "playing") {
    return (
      <>
        {hand(38, 88)}
        <g className="xr-toss">{hand(88, 74)}</g>
      </>
    );
  }
  if (mood === "building") {
    return (
      <>
        <g className="xr-type-l">{hand(46, 92, 6)}</g>
        <g className="xr-type-r">{hand(74, 92, 6)}</g>
      </>
    );
  }
  if (mood === "writing") {
    return (
      <>
        {hand(44, 96, 6)}
        <g className="xr-pen">
          {hand(70, 96, 6)}
          <line
            x1="72"
            y1="99"
            x2="79"
            y2="88"
            stroke="#6d6af8"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </g>
      </>
    );
  }
  return (
    <>
      {hand(38, 90)}
      <g className="xr-arm-up-r">{hand(86, 70)}</g>
    </>
  );
}

function Book() {
  return (
    <g>
      <path d="M30 98 L60 94 L90 98 L90 112 L60 108 L30 112 Z" fill="#4f4bd8" />
      <path d="M32 96 L59 92 L59 107 L32 110 Z" fill="#fdfcf7" stroke="#c9c6b8" strokeWidth="1" />
      <path d="M61 92 L88 96 L88 110 L61 107 Z" fill="#f3f1e8" stroke="#c9c6b8" strokeWidth="1" />
      <g stroke="#9a978a" strokeWidth="1.2" strokeLinecap="round">
        <line x1="36" y1="99" x2="55" y2="96.5" />
        <line x1="36" y1="103" x2="55" y2="100.5" />
        <line x1="64" y1="97" x2="84" y2="100" className="xr-line" />
        <line
          x1="64"
          y1="101"
          x2="84"
          y2="104"
          className="xr-line"
          style={{ animationDelay: ".9s" }}
        />
      </g>
    </g>
  );
}

function Laptop() {
  return (
    <g>
      <path d="M36 87 L84 87 L80 107 L40 107 Z" fill="#3a3f55" />
      <rect x="40" y="90" width="40" height="14" rx="1.5" fill="#0d1236" />
      <g strokeWidth="1.6" strokeLinecap="round">
        <line x1="44" y1="94" x2="58" y2="94" className="xr-code" stroke="#7dd3fc" />
        <line
          x1="47"
          y1="97.5"
          x2="70"
          y2="97.5"
          className="xr-code"
          stroke="#8b88ff"
          style={{ animationDelay: ".4s" }}
        />
        <line
          x1="47"
          y1="101"
          x2="62"
          y2="101"
          className="xr-code"
          stroke="#86efac"
          style={{ animationDelay: ".8s" }}
        />
      </g>
      <rect x="30" y="107" width="60" height="5" rx="2.5" fill="#6b7190" />
    </g>
  );
}
