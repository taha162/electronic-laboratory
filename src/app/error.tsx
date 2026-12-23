"use client";
import { useEffect } from "react";

const KEY = "mosul-elab-bench-v2";

/**
 * Shown instead of a blank page when the lab cannot start or crashes. Uses nothing from the lab
 * itself, so it still works when that is what failed.
 */
export default function LabError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  /** empty the bench but keep the student's saved work and results */
  const clearBench = () => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
      const s = raw?.state ?? {};
      const keep = Object.fromEntries(["saves", "results", "lang", "sound"].filter((k) => k in s).map((k) => [k, s[k]]));
      if (raw) localStorage.setItem(KEY, JSON.stringify({ ...raw, state: keep }));
    } catch {
      /* unreadable storage: reloading starts afresh anyway */
    }
    location.reload();
  };
  return (
    <main role="alert" className="fixed inset-0 overflow-auto p-6">
      <div className="glass mx-auto mt-[12vh] flex max-w-md flex-col gap-4 rounded-2xl p-5 text-sm leading-relaxed">
        <h1 className="text-lg font-semibold">تعذر تشغيل المختبر</h1>
        <p>حدث خطأ أثناء تحميل المختبر أو تشغيله. أعد المحاولة، وإذا تكرر الخطأ أفرغ الطاولة؛ أعمالك المحفوظة ونتائج الجداول تبقى كما هي.</p>
        <p dir="ltr" lang="en">
          The lab could not start or stopped working. Try again; if it keeps happening, clear the bench. Your saved work and table results are kept.
        </p>
        <div className="flex flex-wrap gap-2">
          <button className="btn min-h-11" onClick={reset}>
            إعادة المحاولة · Try again
          </button>
          <button className="btn min-h-11" onClick={() => location.reload()}>
            إعادة تحميل الصفحة · Reload
          </button>
          <button className="btn min-h-11" onClick={clearBench}>
            إفراغ الطاولة · Clear the bench
          </button>
        </div>
      </div>
    </main>
  );
}
