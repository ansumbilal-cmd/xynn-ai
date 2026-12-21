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
.xr-pen{animation:xr-pen 1.1s ease-in-out infinite;transform-origin:left bottom}
.xr-line{animation:xr-line 2.2s linear infinite;stroke-dasharray:22;stroke-dashoffset:22}
.xr-type-l{animation:xr-type .26s ease-in-out infinite alternate;transform-origin:top}
.xr-type-r{animation:xr-type .26s ease-in-out .13s infinite alternate;transform-origin:top}
.xr-code{animation:xr-code 1.6s steps(4) infinite}
.xr-ball{animation:xr-ball 1s cubic-bezier(.5,0,.5,1) infinite}
.xr-arm-up-l{animation:xr-wave-l .45s ease-in-out infinite alternate;transform-origin:right bottom}
.xr-arm-up-r{animation:xr-wave-r .45s ease-in-out infinite alternate;transform-origin:left bottom}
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
  const body = mood === "excited" ? "xr-jump" : mood === "sad" ? "xr-droop" : "xr-bob";
  const head = mood === "sad" ? "translate(0 3)" : undefined;
  return (
    <span
      role="img"
      aria-label={MOOD_LABEL[mood]}
      className={cn("inline-block shrink-0", className)}
      style={{ width: size, height: size }}
    >
      <style>{CSS}</style>
      <svg viewBox="0 0 120 120" className="xr-svg size-full overflow-visible" aria-hidden>
        <ellipse cx="60" cy="113" rx="28" ry="4" className="fill-foreground/10" />

        {mood === "playing" ? (
          <g className="xr-ball">
            <circle cx="96" cy="58" r="7" className="fill-primary" />
            <path
              d="M89.5 56 Q96 60 102.5 56"
              className="stroke-primary-foreground"
              strokeWidth="1.4"
              fill="none"
            />
          </g>
        ) : null}

        {mood === "excited" ? (
          <g className="fill-primary">
            <path className="xr-spark" d="M16 22 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z" />
            <path
              className="xr-spark"
              style={{ animationDelay: ".35s" }}
              d="M102 16 l1.6 4 4 1.6 -4 1.6 -1.6 4 -1.6 -4 -4 -1.6 4 -1.6z"
            />
            <path
              className="xr-spark"
              style={{ animationDelay: ".7s" }}
              d="M106 62 l1.3 3.2 3.2 1.3 -3.2 1.3 -1.3 3.2 -1.3 -3.2 -3.2 -1.3 3.2 -1.3z"
            />
          </g>
        ) : null}

        <g className={body}>
          {/* antenna */}
          <g transform={head}>
            <line
              x1="60"
              y1="10"
              x2="60"
              y2="20"
              className="stroke-foreground/60"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <circle
              cx="60"
              cy="8"
              r="4"
              className={cn(
                mood === "sad" ? "fill-muted-foreground" : "fill-primary",
                mood !== "sad" && "xr-antenna",
              )}
            />
            {/* head */}
            <rect
              x="32"
              y="20"
              width="56"
              height="40"
              rx="14"
              className="fill-card stroke-foreground/70"
              strokeWidth="2.5"
            />
            <rect x="38" y="26" width="44" height="28" rx="10" className="fill-navy" />
            <Face mood={mood} />
          </g>

          {/* neck + body */}
          <rect x="54" y="60" width="12" height="5" rx="2" className="fill-foreground/50" />
          <rect
            x="38"
            y="64"
            width="44"
            height="36"
            rx="12"
            className="fill-card stroke-foreground/70"
            strokeWidth="2.5"
          />
          <circle
            cx="60"
            cy="78"
            r="5"
            className={mood === "sad" ? "fill-muted-foreground/50" : "fill-primary/80"}
          />

          {/* legs */}
          <rect x="45" y="99" width="9" height="11" rx="3" className="fill-foreground/60" />
          <rect x="66" y="99" width="9" height="11" rx="3" className="fill-foreground/60" />

          <Arms mood={mood} />
        </g>

        {mood === "writing" ? <Book /> : null}
        {mood === "building" ? <Laptop /> : null}
      </svg>
    </span>
  );
}

function Face({ mood }: { mood: RobotMood }) {
  const eye = "fill-[#7dd3fc]";
  if (mood === "excited") {
    return (
      <g className="stroke-[#7dd3fc]" strokeWidth="3" strokeLinecap="round" fill="none">
        <path d="M45 40 q4 -6 8 0" />
        <path d="M67 40 q4 -6 8 0" />
        <path d="M52 45 q8 7 16 0" />
      </g>
    );
  }
  if (mood === "sad") {
    return (
      <g>
        <g className="stroke-[#7dd3fc]" strokeWidth="2.2" strokeLinecap="round" fill="none">
          <path d="M44 33 l8 3" />
          <path d="M76 33 l-8 3" />
          <path d="M53 50 q7 -5 14 0" />
        </g>
        <ellipse cx="49" cy="40" rx="3" ry="2.4" className={eye} />
        <ellipse cx="71" cy="40" rx="3" ry="2.4" className={eye} />
        <path className="xr-tear fill-[#7dd3fc]" d="M47 44 q2 3 0 5 q-2 -2 0 -5z" />
      </g>
    );
  }
  const looking = mood === "writing" || mood === "building";
  return (
    <g>
      <g className="xr-blink">
        <ellipse cx="49" cy={looking ? 41 : 38} rx="4" ry="4.5" className={eye} />
        <ellipse cx="71" cy={looking ? 41 : 38} rx="4" ry="4.5" className={eye} />
      </g>
      {mood === "talking" ? (
        <ellipse cx="60" cy="48" rx="5" ry="3" className="xr-mouth-talk fill-[#7dd3fc]" />
      ) : mood === "playing" ? (
        <path
          d="M53 46 q7 6 14 0"
          className="stroke-[#7dd3fc]"
          strokeWidth="2.4"
          strokeLinecap="round"
          fill="none"
        />
      ) : (
        <line
          x1="55"
          y1="48"
          x2="65"
          y2="48"
          className="stroke-[#7dd3fc]"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      )}
    </g>
  );
}

function Arms({ mood }: { mood: RobotMood }) {
  const arm = "fill-card stroke-foreground/70";
  if (mood === "excited") {
    return (
      <>
        <g transform="rotate(-30 38 70)">
          <rect
            className={cn(arm, "xr-arm-up-l")}
            x="29"
            y="48"
            width="9"
            height="22"
            rx="4.5"
            strokeWidth="2.2"
          />
        </g>
        <g transform="rotate(30 82 70)">
          <rect
            className={cn(arm, "xr-arm-up-r")}
            x="82"
            y="48"
            width="9"
            height="22"
            rx="4.5"
            strokeWidth="2.2"
          />
        </g>
      </>
    );
  }
  if (mood === "sad") {
    return (
      <>
        <rect className={arm} x="29" y="68" width="9" height="24" rx="4.5" strokeWidth="2.2" />
        <rect className={arm} x="82" y="68" width="9" height="24" rx="4.5" strokeWidth="2.2" />
      </>
    );
  }
  if (mood === "playing") {
    return (
      <>
        <rect className={arm} x="29" y="68" width="9" height="22" rx="4.5" strokeWidth="2.2" />
        <g className="xr-toss">
          <rect className={arm} x="82" y="66" width="20" height="9" rx="4.5" strokeWidth="2.2" />
        </g>
      </>
    );
  }
  if (mood === "building") {
    return (
      <>
        <rect
          className={cn(arm, "xr-type-l")}
          x="36"
          y="80"
          width="18"
          height="8"
          rx="4"
          strokeWidth="2.2"
        />
        <rect
          className={cn(arm, "xr-type-r")}
          x="66"
          y="80"
          width="18"
          height="8"
          rx="4"
          strokeWidth="2.2"
        />
      </>
    );
  }
  if (mood === "writing") {
    return (
      <>
        <rect className={arm} x="34" y="84" width="18" height="8" rx="4" strokeWidth="2.2" />
        <g className="xr-pen">
          <rect className={arm} x="62" y="84" width="16" height="8" rx="4" strokeWidth="2.2" />
          <line
            x1="76"
            y1="90"
            x2="82"
            y2="82"
            className="stroke-primary"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </g>
      </>
    );
  }
  // talking: one hand gestures
  return (
    <>
      <rect className={arm} x="29" y="68" width="9" height="22" rx="4.5" strokeWidth="2.2" />
      <g className="xr-arm-up-r">
        <rect
          className={arm}
          x="82"
          y="66"
          width="18"
          height="9"
          rx="4.5"
          strokeWidth="2.2"
          transform="rotate(-25 82 70)"
        />
      </g>
    </>
  );
}

function Book() {
  return (
    <g>
      <path d="M30 96 L60 92 L90 96 L90 110 L60 106 L30 110 Z" className="fill-primary/80" />
      <path
        d="M32 94 L59 90 L59 105 L32 108 Z"
        className="fill-card stroke-foreground/50"
        strokeWidth="1.2"
      />
      <path
        d="M61 90 L88 94 L88 108 L61 105 Z"
        className="fill-card stroke-foreground/50"
        strokeWidth="1.2"
      />
      <g className="stroke-foreground/35" strokeWidth="1.2" strokeLinecap="round">
        <line x1="36" y1="97" x2="55" y2="94.5" />
        <line x1="36" y1="101" x2="55" y2="98.5" />
        <line x1="64" y1="95" x2="84" y2="98" className="xr-line" />
        <line
          x1="64"
          y1="99"
          x2="84"
          y2="102"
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
      <path d="M36 86 L84 86 L80 106 L40 106 Z" className="fill-foreground/80" />
      <rect x="40" y="89" width="40" height="14" rx="1.5" className="fill-navy" />
      <g strokeWidth="1.6" strokeLinecap="round">
        <line x1="44" y1="93" x2="58" y2="93" className="xr-code stroke-[#7dd3fc]" />
        <line
          x1="47"
          y1="96.5"
          x2="70"
          y2="96.5"
          className="xr-code stroke-primary"
          style={{ animationDelay: ".4s" }}
        />
        <line
          x1="47"
          y1="100"
          x2="62"
          y2="100"
          className="xr-code stroke-[#86efac]"
          style={{ animationDelay: ".8s" }}
        />
      </g>
      <rect x="30" y="106" width="60" height="5" rx="2" className="fill-foreground/60" />
    </g>
  );
}
