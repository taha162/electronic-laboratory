"use client";
/** "Guide me": one remark about the bench as it is now, and more of it only when asked. */
import { useEffect } from "react";
import { useBench } from "@/store/bench";
import { useSim } from "@/lab/simController";
import { useLive } from "@/lab/live";
import type { Act } from "@/lab/guide";
import { closeGuide, more, perform, refresh, skip, stepTitle, useGuide } from "@/lab/guideStore";
import { CoachCard } from "./Coach";
import { Icon } from "./icons";
import { Rich } from "./lab/Eq";
import { isPhoneScreen, usePhone } from "./usePhone";
import { useUi } from "./uiState";

const W = {
  title: { en: "Guide", ar: "المرشد" },
  close: { en: "Close the guide", ar: "أغلق المرشد" },
  more1: { en: "Show me where", ar: "أين بالضبط؟" },
  more2: { en: "Help me more", ar: "ساعدني أكثر" },
  skip: { en: "Leave this", ar: "تجاوز هذا" },
  see: { en: "Bring it into view", ar: "اعرض الموضع" },
  scheme: { en: "In the schematic", ar: "في المخطط" },
  wait: { en: "Reading the circuit…", ar: "أقرأ الدائرة…" },
  experiments: { en: "Experiments", ar: "التجارب" },
  powerOn: { en: "Switch on", ar: "شغّل" },
  powerOff: { en: "Switch off", ar: "أطفئ" },
  repair: { en: "Replace the part", ar: "استبدل القطعة" },
  undo: { en: "Undo the last change", ar: "تراجع عن آخر تغيير" },
  board: { en: "Insert this board", ar: "ركّب هذه اللوحة" },
  fuse: { en: "Replace the fuse", ar: "استبدل الفيوز" },
  remove: { en: "Take this cord out", ar: "أزل هذا السلك" },
  wire: { en: "Do this one for me", ar: "ضع هذا وحده نيابة عني" },
  lead: { en: "Do this one for me", ar: "ضع هذا وحده نيابة عني" },
  set: { en: "Set it for me", ar: "اضبطه نيابة عني" },
  table: { en: "Open the table", ar: "افتح الجدول" },
  wave: { en: "Record the waveform", ar: "سجّل الموجة" },
  step: { en: "Go to it", ar: "انتقل إليها" },
  analyze: { en: "To the analysis", ar: "إلى التحليل" },
  s_wrong: { en: "Check this", ar: "راجع هذا" },
  s_stop: { en: "Stop", ar: "توقف" },
  s_missing: { en: "Next connection", ar: "التوصيلة التالية" },
  s_set: { en: "Setting", ar: "ضبط" },
  s_read: { en: "The reading", ar: "القراءة" },
  s_next: { en: "Next", ar: "التالي" },
  s_start: { en: "First", ar: "أولًا" },
} as const;
const TONE = { stop: "bg-[var(--color-bad)]/10 text-[#a92a1e]", wrong: "bg-[#f0a020]/15 text-[#8a4a00]", missing: "bg-[var(--color-accent)]/10 text-[var(--color-accent)]", set: "bg-[var(--color-accent)]/10 text-[var(--color-accent)]", read: "bg-[#f0a020]/15 text-[#8a4a00]", next: "bg-[var(--color-ok)]/10 text-[#0d6b39]", start: "bg-[var(--color-wash)] text-[var(--color-ink)]" } as const;

/** "show me where" is of no use when the place is off the screen or under a card */
function reveal(ids: string[]) {
  const seen = (id: string) => {
    const e = document.querySelector(id.includes(":") ? `[data-jack="${id}"]` : `[data-lead="${id}"]`);
    const r = e?.getBoundingClientRect();
    if (!e || !r) return true;
    const [x, y] = [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
    const top = x > 0 && y > 0 && x < innerWidth && y < innerHeight ? document.elementFromPoint(x, y) : null;
    return !!top && !top.closest(".glass, aside, [data-coach]");
  };
  // once the card has taken its new height
  requestAnimationFrame(() => ids.length && !ids.every(seen) && useUi.getState().view(`@${ids.join()}`));
}

export function GuideCard() {
  const lang = useBench((s) => s.lang);
  const stash = useBench((s) => !!s.stash);
  const power = useBench((s) => s.power);
  const { issue, level } = useGuide();
  const { phone, landscape } = usePhone();
  const upright = phone && !landscape;
  const w = (k: keyof typeof W) => W[k][lang];
  useEffect(() => {
    // a challenge has its own hints, and none of them comes from the bench's secrets
    if (stash) return closeGuide();
    let t: ReturnType<typeof setTimeout> | undefined;
    const later = () => void (t ??= setTimeout(() => ((t = undefined), refresh()), 60));
    refresh();
    const a = useBench.subscribe(later),
      b = useSim.subscribe(later);
    // on a phone the bench, not a panel, is what the guide talks about
    if (isPhoneScreen()) {
      if (useBench.getState().panel !== "none") useBench.setState({ panel: "none" });
      useUi.getState().setPartsOpen(false);
    }
    return () => (a(), b(), clearTimeout(t));
  }, [stash]);
  useEffect(() => refresh(), [lang]);
  if (stash) return null;
  const label = (a: Act) => (a.do === "power" ? w(power ? "powerOff" : "powerOn") : a.do === "mode" || a.do === "knob" || a.do === "scope" || a.do === "tdiv" ? w("set") : w(a.do));
  const last = !issue || level >= issue.say.length;
  const at = issue?.pair ?? (issue?.marks ?? []).flatMap((m) => /^\[data-(?:jack|lead)="(.+)"\]$/.exec(m)?.[1] ?? []);
  return (
    <CoachCard name="guide" title={w("title")} sub={stepTitle()} onClose={closeGuide} closeLabel={w("close")}>
      <div role="status" aria-live="polite" data-issue={issue?.key} data-level={level}>
        {!issue && <p className="text-[13px] text-[var(--color-mute)]">{w("wait")}</p>}
        {issue && (
          <>
            <span className={`mb-1.5 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${TONE[issue.kind]}`}>{w(`s_${issue.kind}`)}</span>
            {issue.say.slice(0, level).map((x, k) => k < level - (upright ? 2 : phone ? 1 : 3) ? null : (
              <p key={k} className={`text-[13.5px] leading-relaxed ${k < level - 1 ? "text-[var(--color-mute)]" : ""} ${k ? "mt-1.5" : ""}`}>
                <Rich s={x} />
              </p>
            ))}
          </>
        )}
      </div>
      {issue && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {!last && (
            <button className="btn btn-primary" data-guide-more onClick={() => (more(), reveal(at))}>
              {w(level === 1 && (issue.pair || issue.marks.length) ? "more1" : "more2")}
            </button>
          )}
          {issue.act && (issue.free || last) && (
            <button className={`btn ${issue.free && last ? "btn-primary" : ""}`} data-guide-act={issue.act.do} onClick={() => {
                perform(issue.act!);
                // the breadboard brings its tray of parts, which would hide what comes next
                if (issue.act!.do === "board" && isPhoneScreen()) useUi.getState().setPartsOpen(false);
              }}>
              {label(issue.act)}
            </button>
          )}
          {level >= 2 && at.length > 0 && (
            <button className="btn" onClick={() => useUi.getState().view(`@${at.join()}`)}>
              <Icon name="inspect" size={16} /> {w("see")}
            </button>
          )}
          {level >= 2 && !!issue.points?.length && (
            <button
              className="btn"
              data-guide-schematic
              onClick={() => {
                const L = useLive.getState(),
                  [a, b] = issue.points!;
                useUi.getState().setSchematic(true);
                L.select(null);
                L.select(a);
                if (b) (L.setPicking(true), L.select(b));
              }}
            >
              <Icon name="schematic" size={16} /> {w("scheme")}
            </button>
          )}
          {issue.soft && (
            <button className="btn btn-ghost" data-guide-skip onClick={skip}>
              {w("skip")}
            </button>
          )}
        </div>
      )}
    </CoachCard>
  );
}
