"use client";
/** On the bench itself: what others have just changed, with their name, and where comments are attached. */
import { jackWorld, moduleFrame, type Layout, type P } from "@/bench2d/geometry";
import { cordPath } from "@/bench2d/Cords2D";
import { partCentre } from "@/bench2d/Module2D";
import { TRAINER_KNOBS } from "@/lab/trainer";
import type { LeadId, ModuleDef } from "@/lab/types";
import { useBench, type BenchState } from "@/store/bench";
import { colorOf } from "./parts";
import { isMe, nameOf, useShare } from "./store";

/** where a key of the bench is; null = it has no place of its own */
export function spotOf(k: string, s: Pick<BenchState, "customParts" | "leads">, mod: ModuleDef, L: Layout): { p: P; r: number; d?: string } | null {
  const [head, name = ""] = k.split(/\/(.*)/s);
  const mean = (ps: P[]): P | null => (ps.length ? [ps.reduce((a, q) => a + q[0], 0) / ps.length, ps.reduce((a, q) => a + q[1], 0) / ps.length] : null);
  const at = (p: P | null, r: number, d?: string) => p && { p, r, d };
  switch (head) {
    case "wire": {
      const [a, b] = name.split("--").map((j) => jackWorld(j, mod, L));
      if (!a || !b) return null;
      const c = cordPath(a, b);
      return at(c.mid, 6, c.d);
    }
    case "part": {
      const q = s.customParts.find((x) => x.id === name);
      const ps = q?.gpins.map((j) => jackWorld(j, mod, L)).filter((x): x is P => !!x) ?? [];
      const c = mean(ps);
      return at(c, c ? Math.max(9, ...ps.map((x) => Math.hypot(x[0] - c[0], x[1] - c[1]) + 4)) : 9);
    }
    case "lead": {
      const j = s.leads[name as LeadId];
      return at(j ? jackWorld(j, mod, L) : (L.park[name as LeadId] ?? null), 8);
    }
    case "knob": {
      const q = TRAINER_KNOBS.find((x) => x.id === name);
      return q ? at([L.panel[0] + q.x, L.panel[1] + q.y], q.r * 1.3) : null;
    }
    case "scope":
      return at([L.scope.x + L.scope.w / 2, L.scope.y + L.scope.h / 2], L.scope.w / 2.2);
    case "dmm":
    case "dmm2":
      return at([L.dmm[head].x + L.dmm[head].w / 2, L.dmm[head].y + L.dmm[head].h * 0.42], 46);
    case "module": {
      const f = moduleFrame(mod, L);
      return at([f.x + f.w / 2, f.y + 14], 12);
    }
  }
  if (/^(tr|m):/.test(k)) return at(jackWorld(k, mod, L), 7);
  if (k.startsWith("m.")) {
    const q = mod.parts.find((x) => x.id === k.slice(2));
    const c = q && partCentre(mod, q);
    const f = moduleFrame(mod, L);
    return c ? at([f.x + c[0] * f.k, f.y + c[1] * f.k], 9) : null;
  }
  return null;
}

export function ShareLayer({ L, mod }: { L: Layout; mod: ModuleDef }) {
  const now = useShare((s) => s.now),
    marks = useShare((s) => s.marks),
    about = useShare((s) => s.about);
  const customParts = useBench((s) => s.customParts),
    leads = useBench((s) => s.leads);
  if (!now) return null;
  const s = { customParts, leads };
  const named = new Set<string>();
  const open = new Map<string, number>();
  for (const c of now.comments) if (c.about && !c.done_at) open.set(c.about, (open.get(c.about) ?? 0) + 1);
  return (
    <svg data-share-layer width={L.W} height={L.H} viewBox={`0 0 ${L.W} ${L.H}`} className="pointer-events-none absolute left-0 top-0" style={{ overflow: "visible" }} aria-hidden direction="ltr">
      {marks
        .filter((m) => !isMe(m.by))
        .map((m) => {
          const q = spotOf(m.k, s, mod, L);
          if (!q) return null;
          const c = colorOf(m.by, now);
          // one name for all that one person did at once
          const tag = m.by && !named.has(`${m.by}${m.at}`) && (named.add(`${m.by}${m.at}`), nameOf(m.by, now).slice(0, 14));
          return (
            <g key={m.k} data-mark={m.k} className="share-mark">
              {q.d ? <path d={q.d} fill="none" stroke={c} strokeWidth={7} strokeOpacity={0.45} strokeLinecap="round" /> : <circle cx={q.p[0]} cy={q.p[1]} r={q.r} fill={c} fillOpacity={0.12} stroke={c} strokeWidth={1.6} />}
              {tag && (
                <g transform={`translate(${q.p[0]} ${q.p[1] - (q.d ? 7 : q.r + 6)})`}>
                  <rect x={-(tag.length * 2.1 + 3)} y={-4.6} width={tag.length * 4.2 + 6} height={9.2} rx={3} fill={c} />
                  <text y={2.3} fontSize={6.6} fontWeight={700} fill="#fff" textAnchor="middle">
                    {tag}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      {[...open].map(([k, n]) => {
        const q = spotOf(k, s, mod, L);
        if (!q) return null;
        return (
          <g key={k} data-comment-at={k} transform={`translate(${q.p[0] + Math.min(q.r, 14) * 0.8} ${q.p[1] - Math.min(q.r, 14) * 0.8})`}>
            <path d="M-5.5-5h11v8H0L-2.7 5.8V3h-2.8z" fill="#ffd54a" stroke="#3a2a00" strokeWidth={0.7} strokeLinejoin="round" />
            <text y={1.1} fontSize={5.6} fontWeight={800} fill="#3a2a00" textAnchor="middle">
              {n}
            </text>
          </g>
        );
      })}
      {about && ((q) => q && <circle cx={q.p[0]} cy={q.p[1]} r={q.r} fill="none" stroke="#ffb000" strokeWidth={1.8} strokeDasharray="4 2" />)(spotOf(about, s, mod, L))}
    </svg>
  );
}
