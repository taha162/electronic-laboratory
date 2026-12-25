/**
 * The lab's mark: the Baghdad battery, a clay jar with a rod in it, and the spark that made it one.
 * The rod is the moving part. Pushed home, it lights the jar and the spark (logo.css); `charge` holds
 * it part of the way in, which is how the first page shows the loading.
 */
import { useId, type CSSProperties } from "react";

export const JAR =
  "M39.5 27C37 27 36 25.6 36 23.6V21.4C36 19.4 37.4 18 39.4 18H60.6C62.6 18 64 19.4 64 21.4V23.6C64 25.6 63 27 60.5 27C60 31 62 33 65 34.8C74 40 80 47.5 80 57C80 69 69 75 64.4 86.4C63.4 88.9 61.6 90 59 90H41C38.4 90 36.6 88.9 35.6 86.4C31 75 20 69 20 57C20 47.5 26 40 35 34.8C38 33 40 31 39.5 27Z";
export const SPARK = "M55 40L36 62H48.5L45 81L64.5 57H52Z";

interface Props {
  size?: number | string;
  /** run the rod in once: on arrival, or when `play` changes */
  play?: number | boolean;
  /** 0 … 1: how far the rod is in; 1 lights the jar and keeps it lit */
  charge?: number;
  className?: string;
}
const state = (charge?: number) => (charge === undefined ? {} : { "data-charge": charge >= 1 ? "full" : "part", style: { "--in": Math.min(1, Math.max(0, charge)) } as CSSProperties });

/** the flat mark on its orange tile */
export function LabMark({ size = 32, play, charge, className = "" }: Props) {
  const id = useId();
  return (
    <svg key={String(play)} width={size} height={size} viewBox="0 0 100 100" aria-hidden className={`mark shrink-0 ${className}`} data-play={play || undefined} {...state(charge)}>
      <defs>
        <linearGradient id={`${id}t`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff8a4a" />
          <stop offset="1" stopColor="#ff5e0e" />
        </linearGradient>
        <radialGradient id={`${id}h`}>
          <stop offset="0" stopColor="#fff3c0" />
          <stop offset="0.45" stopColor="#ffd766" stopOpacity="0.75" />
          <stop offset="1" stopColor="#ffb52e" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${id}c`}>
          <rect width="100" height="100" rx="27" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}c)`}>
        <rect width="100" height="100" fill={`url(#${id}t)`} />
        <circle className="m-halo" cx="50" cy="55" r="50" fill={`url(#${id}h)`} />
        <g transform="translate(12 11.5) scale(.76)">
          <rect className="m-rod" x="45.6" y="4" width="8.8" height="28" rx="4.2" fill="#ffd98f" />
          <rect className="m-hot" x="45.6" y="4" width="8.8" height="17" rx="4.2" fill="#fffbe8" />
          <g className="m-jar">
            <path d={JAR} fill="#fff" />
            <path className="m-warm" d={JAR} fill="#ffcf4d" />
            <path d={SPARK} fill="#ff6a1c" stroke="#ff6a1c" strokeWidth="3" strokeLinejoin="round" />
            <path className="m-hot" d={SPARK} fill="#fff" stroke="#fff" strokeWidth="4.4" strokeLinejoin="round" />
          </g>
        </g>
      </g>
    </svg>
  );
}

/** the same jar as a thing one could pick up: three pictures that lie on top of each other */
export function LabJar({ size = 120, play, charge, className = "" }: Props) {
  return (
    <span key={String(play)} aria-hidden className={`jar ${className}`} data-play={play || undefined} {...state(charge)} style={{ ...(state(charge).style ?? {}), width: size }}>
      <i className="m-halo" />
      <img className="m-rod" src="/art/jar-rod.webp" alt="" draggable={false} />
      <img className="m-hot" src="/art/jar-rod.webp" alt="" draggable={false} />
      <img className="m-jar" src="/art/jar.webp" alt="" draggable={false} />
      <img className="m-warm" src="/art/jar-lit.webp" alt="" draggable={false} />
      {[-155, -125, -55, -25, 25, 155].map((a) => (
        <b key={a} style={{ "--a": `${a}deg` } as CSSProperties} />
      ))}
    </span>
  );
}

/** the mark with the lab's name: a thin first word, then the name itself */
export function Wordmark({ ar, size = 40, play, sub, compact }: { ar: boolean; size?: number; play?: Props["play"]; sub?: string | null; compact?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <LabMark size={size} play={play} />
      <span className="min-w-0 text-start leading-[1.15]">
        <span className={compact ? "line-clamp-2 text-[.8125rem]" : "block truncate text-[.9375rem]"}>
          <span className="thin">{ar ? "مختبر" : "Electronic"}</span> <b className="font-bold">{ar ? "الدوائر الإلكترونية" : "Circuits Lab"}</b>
        </span>
        {sub && <span className="mt-0.5 block truncate text-[.6875rem] text-[var(--color-mute)]">{sub}</span>}
      </span>
    </span>
  );
}
