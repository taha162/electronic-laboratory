"use client";
import { useRef, useState } from "react";
import { currentSave, readSaveFile, savedAs, saveFileText, useBench, worthKeeping, type SavedExperiment } from "@/store/bench";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { getModule } from "@/lab/modules";
import { saveFile } from "./download";
import { keepStorage } from "./offline";
import { Icon } from "./icons";
import { HuntBusy } from "./HuntBusy";
import { Panel } from "./Panel";
import { useT } from "./i18n";
import { useW } from "./lab/words";

type Kept = Omit<SavedExperiment, "id" | "name" | "date">;

/** what opening a save brings back, in words */
function useContents() {
  const { w } = useW();
  return (s: Kept) => {
    const values = Object.values(s.results).reduce((n, t) => n + t.reduce((m, r) => m + (r?.filter((v) => v?.trim()).length ?? 0), 0), 0);
    const k = s.work;
    const guesses = Object.values(k?.predictions ?? {}).filter((p) => p.v.trim()).length,
      waves = Object.keys(k?.waves ?? {}).length,
      burnt = (s.snapshot.damaged?.length ?? 0) + (s.snapshot.fuses?.length ?? 0);
    const wrote = !!k && (Object.values(k.answers).some((a) => a.trim()) || !!k.discussion.trim() || !!k.conclusion.trim());
    return [
      w("v_wires", { n: s.snapshot.wires.length }),
      s.snapshot.customParts.length > 0 && w("v_parts", { n: s.snapshot.customParts.length }),
      w("v_knobs"),
      values > 0 && w("v_values", { n: values }),
      guesses > 0 && w("v_predictions", { n: guesses }),
      waves > 0 && w("v_waves", { n: waves }),
      wrote && w("v_written"),
      burnt > 0 && w("v_damage", { n: burnt }),
      s.snapshot.labMode === "real" && w("v_real"),
    ]
      .filter(Boolean)
      .join(" · ");
  };
}

export function SavesPanel() {
  const { t } = useT();
  const by = useBench((s) => s.stash?.by);
  if (by === "tour" || by === "review")
    return (
      <Panel title={t("saves")} onClose={() => useBench.getState().setPanel("none")}>
        <p className="text-[.84375rem] leading-relaxed">{t(by === "tour" ? "tourSaves" : "reviewBusy")}</p>
      </Panel>
    );
  if (by === "shared")
    return (
      <Panel title={t("saves")} onClose={() => useBench.getState().setPanel("none")}>
        <p className="text-[.84375rem] leading-relaxed">{t("sharedSaves")}</p>
        <button className="btn btn-primary mt-3 min-h-11" onClick={() => useBench.getState().setPanel("share")}>
          {t("share")}
        </button>
      </Panel>
    );
  return by === "hunt" ? <HuntBusy title={t("saves")} /> : <Saves />;
}

function Saves() {
  const { t, lang } = useT();
  const { w } = useW();
  const contents = useContents();
  const s = useBench();
  const [name, setName] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [del, setDel] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const worth = worthKeeping(s);
  const same = worth ? savedAs(s) : undefined;
  const about = (x: { experimentId: string | null; snapshot: { moduleId: string } }) => {
    const e = x.experimentId ? EXPERIMENT_BY_ID[x.experimentId] : null;
    return `${e ? `${w("v_exp", { n: e.no })} · ` : ""}${getModule(x.snapshot.moduleId).code}`;
  };
  const when = (d: number) => new Date(d).toLocaleString(lang === "ar" ? "ar-IQ-u-nu-latn" : "en-GB", { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const now = currentSave(s);
  const save = () => {
    const n = name.trim() || `${about(now)} · ${when(Date.now())}`;
    const ok = s.saveExperiment(n);
    setNote({ ok, text: ok ? w("v_done", { n }) : w("v_full") });
    if (ok) setName(""), keepStorage();
  };
  const open = (x: SavedExperiment) => {
    const before = s.saves.length;
    const ok = s.loadSave(x.id, w("v_before", { n: x.name }));
    setNote({ ok, text: !ok ? w("v_bad") : w(useBench.getState().saves.length > before ? "v_loadedCopy" : "v_loaded", { n: x.name }) });
  };
  const out = (list: SavedExperiment[], tag: string) => saveFile(new Blob([saveFileText(list)], { type: "application/json" }), `electronics-lab-${tag}-${new Date().toISOString().slice(0, 10)}.json`);
  const take = async (f: File) => {
    let r: ReturnType<typeof readSaveFile>;
    try {
      r = readSaveFile(await f.text());
    } catch {
      r = { ok: false, why: "json" };
    }
    if (!r.ok) return setNote({ ok: false, text: w(`v_${r.why}`) });
    const n = s.importSaves(r.saves);
    setNote({ ok: true, text: `${w("v_imported", { n })}${r.skipped ? ` ${w("v_skipped", { n: r.skipped })}` : ""}` });
  };
  return (
    <Panel title={t("saves")} onClose={() => s.setPanel("none")}>
      <section className="rounded-xl border border-[var(--color-edge)] bg-card p-3" data-current={!worth ? "empty" : same ? "saved" : "unsaved"}>
        <h3 className="text-[.78125rem] font-semibold">
          {w("v_now")}: <bdi>{about(now)}</bdi>
        </h3>
        {worth && <p className="mt-0.5 text-[.71875rem] leading-relaxed text-[var(--color-mute)]">{contents(now)}</p>}
        <p className={`mt-1 flex items-center gap-1 text-[.75rem] font-medium ${same ? "text-ok-ink" : worth ? "text-warn-ink" : "text-[var(--color-mute)]"}`}>
          {same && <Icon name="check" size={14} />}
          {!worth ? w("v_nothing") : same ? w("v_saved", { n: same.name }) : w("v_unsaved")}
        </p>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <input type="text" className="min-w-0 flex-1" aria-label={t("saveName")} placeholder={t("saveName")} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          <button className="btn btn-primary" disabled={!worth}>
            {t("save")}
          </button>
        </form>
        <p className="mt-2 text-[.6875rem] leading-relaxed text-[var(--color-mute)]">{w("v_auto")}</p>
      </section>
      <div role="status">
        {note && <p className={`mt-2 rounded-lg p-2 text-[.75rem] ${note.ok ? "bg-[var(--color-ok)]/10 text-ok-ink" : "bg-[var(--color-bad)]/10 text-bad-ink"}`} data-note={note.ok ? "ok" : "bad"}>{note.text}</p>}
      </div>
      <h3 className="sec">
        {w("v_list")} ({s.saves.length})
      </h3>
      <div className="flex flex-col gap-2">
        {!s.saves.length && <div className="text-xs text-[var(--color-mute)]">{t("noSaves")}</div>}
        {s.saves.map((x) => (
          <div key={x.id} className="rounded-xl border border-[var(--color-edge)] bg-[var(--color-wash)] p-2.5" data-save={x.id}>
            <div className="text-sm font-medium break-words">
              <bdi>{x.name}</bdi>
            </div>
            <div className="mt-0.5 text-[.6875rem] text-[var(--color-mute)]">
              <bdi>{about(x)}</bdi> · <bdi>{when(x.date)}</bdi>
              {x.auto && ` · ${w("v_copy")}`}
            </div>
            <div className="mt-0.5 text-[.6875rem] leading-relaxed text-[var(--color-mute)]">
              {w("v_restores")}: {contents(x)}
            </div>
            {del === x.id ? (
              <div role="alertdialog" aria-label={t("del")} className="mt-2 text-[.75rem]">
                {w("v_delete", { n: x.name })}
                <div className="mt-1.5 flex gap-2">
                  <button
                    className="btn !bg-danger !text-white"
                    onClick={() => {
                      s.deleteSave(x.id);
                      setDel(null);
                    }}
                  >
                    {w("v_yes")}
                  </button>
                  <button className="btn !bg-raised" onClick={() => setDel(null)}>
                    {w("cancel")}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-2 flex gap-1.5">
                <button className="btn !bg-raised" onClick={() => open(x)}>
                  {t("load")}
                </button>
                <button className="btn icon-btn !bg-raised" aria-label={`${w("v_exportOne")}: ${x.name}`} title={w("v_exportOne")} onClick={() => out([x], "save")}>
                  <Icon name="download" size={16} />
                </button>
                <button className="btn icon-btn !bg-raised" aria-label={`${t("del")}: ${x.name}`} title={t("del")} onClick={() => setDel(x.id)}>
                  <Icon name="trash" size={16} />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn" disabled={!s.saves.length} onClick={() => out(s.saves, "saves")}>
          <Icon name="download" size={16} /> {w("v_exportAll")}
        </button>
        <button className="btn" onClick={() => file.current?.click()}>
          <Icon name="upload" size={16} /> {w("v_import")}
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label={w("v_import")}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) await take(f);
          }}
        />
      </div>
    </Panel>
  );
}
