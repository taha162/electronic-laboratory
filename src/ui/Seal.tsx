import { useId } from "react";
import { JAR, SPARK } from "./Logo";
import { RING } from "./sealRing";

/** day, month, year as they are written on the seal */
export const sealDate = (at: number) => ((d) => `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`)(new Date(at));

const INK = "#17181d",
  PAPER = "#fff6e8";

/**
 * The lab's seal, stamped on finished work. Under the jar stands the day it was stamped: the day the
 * last reading of that circuit was written down, or the day the experiment was finished.
 */
export function Seal({ at, ar, size = 180, stamp, className = "" }: { at: number; ar: boolean; size?: number; /** come down onto the page */ stamp?: boolean; className?: string }) {
  const id = useId();
  const date = sealDate(at);
  // one digit at a time along the lower arc, read from left to right
  const R = 168,
    wide = [...date].map((c) => (c === "." ? 5 : 7));
  const all = wide.reduce((a, b) => a + b, 0);
  const place = [...date].map((c, i) => ({ c, a: all / 2 - wide.slice(0, i).reduce((a, b) => a + b, 0) - wide[i] / 2 }));
  return (
    <span className={`seal shrink-0 ${className}`} data-seal={date} data-stamp={stamp || undefined} style={{ width: size, height: size }}>
      <svg viewBox="0 0 400 400" width="100%" height="100%" role="img" aria-label={ar ? `ختم المختبر، ${date}` : `The lab's seal, ${date}`}>
        <defs>
          <radialGradient id={`${id}h`}>
            <stop offset="0" stopColor="#ffe08a" />
            <stop offset="0.6" stopColor="#ffc24d" stopOpacity="0.55" />
            <stop offset="1" stopColor="#ffb52e" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="200" cy="200" r="198" fill={INK} />
        <circle cx="200" cy="200" r="189" fill="none" stroke={PAPER} strokeWidth="2.5" />
        <circle cx="200" cy="200" r="130" fill={PAPER} />
        <circle className="m-halo" cx="200" cy="205" r="130" fill={`url(#${id}h)`} />
        <path d={RING[ar ? "ar" : "en"]} fill={PAPER} />
        {/* a spark on each side parts the name from the date */}
        {[-1, 1].map((k) => (
          <path key={k} d={SPARK} fill="#ff7a24" stroke="#ff7a24" strokeWidth="3" strokeLinejoin="round" transform={`translate(${200 + k * 158} 212) scale(.5) translate(-50 -60)`} />
        ))}
        {place.map(({ c, a }, i) => (
          <text key={i} x="200" y={200 + R} fill={PAPER} fontSize="27" fontWeight="500" textAnchor="middle" transform={`rotate(${a} 200 200)`} style={{ fontFamily: "var(--font-sans)" }}>
            {c}
          </text>
        ))}
        <g transform="translate(92 88) scale(2.16)">
          <rect className="m-rod" x="45.6" y="4" width="8.8" height="28" rx="4.2" fill={INK} />
          <rect className="m-hot" x="45.6" y="4" width="8.8" height="17" rx="4.2" fill="#ffb52e" />
          <g className="m-jar">
            <path d={JAR} fill="#ff6a1c" />
            <path className="m-warm" d={JAR} fill="#ffb52e" />
            <path d={SPARK} fill="#fff" stroke="#fff" strokeWidth="3" strokeLinejoin="round" />
            <path className="m-hot" d={SPARK} fill="#fff" stroke="#fff7d6" strokeWidth="5" strokeLinejoin="round" />
          </g>
        </g>
      </svg>
    </span>
  );
}
