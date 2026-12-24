"use client";
/** The shared bench: making one, joining one, its people, comments and history. */
import { useEffect, useRef, useState } from "react";
import { circuitVersion } from "@/lab/circuitVersion";
import { instrumentReadings } from "@/lab/readings";
import { useSim } from "@/lab/simController";
import { useBench } from "@/store/bench";
import { Go, Loading, sending, Sure, Text } from "../cloud/parts";
import { start, useCloud } from "../cloud/store";
import { Icon } from "../icons";
import { Panel } from "../Panel";
import { aboutName, sum } from "./names";
import { card, Face, LinkSign, stateOf, useShareWords } from "./parts";
import {
  close, comment, copy, end, erase, invite, isMe, join, leave, loadInvites, loadList, loadLog, makeBench, mayEdit, nameOf, openRow, removePerson, rename, revoke, sawTalk, say, setRole, settle, takeLink, tokenIn, unsay, unseen, useShare,
  type Comment, type Info, type Page, type Role,
} from "./store";
import { Question } from "./ShareBar";
import type { Word } from "./words";

const mute = "text-[.78125rem] leading-relaxed text-[var(--color-mute)]";
const toAccount = () => useBench.setState({ panel: "account" });

/** no bench is open: join, make, or go on with one */
function Outside() {
  const { w, time } = useShareWords();
  const me = useCloud((s) => s.me!);
  const token = useShare((s) => s.token),
    list = useShare((s) => s.list);
  const [title, setTitle] = useState("");
  const [here, setHere] = useState(true);
  const [link, setLink] = useState("");
  const [tried, setTried] = useState("");
  useEffect(() => void loadList(), []);
  if (!me.name)
    return (
      <>
        <p className="text-[.84375rem] leading-relaxed">{w("needName")}</p>
        <button className="btn btn-primary mt-3 min-h-11" onClick={() => (useCloud.setState({ tab: "me" }), toAccount())}>
          {w("toAccount")}
        </button>
      </>
    );
  if (token)
    return (
      <div data-invited className={card}>
        <p className="text-[.875rem] font-semibold">{w("invited")}</p>
        <p className={`mt-1 ${mute}`}>{w("invitedNote")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Go on="join" primary onClick={() => void join(token)}>
            {w("join")}
          </Go>
          <button className="btn min-h-11" onClick={() => useShare.setState({ token: null })}>
            {w("notNow")}
          </button>
        </div>
      </div>
    );
  return (
    <>
      <p className={mute}>{w("intro")}</p>
      <h3 className="sec">{w("make")}</h3>
      <form
        noValidate
        data-form="make"
        onSubmit={sending(() => {
          setTried("make");
          if (title.trim()) void makeBench(title, here);
          return !!title.trim();
        })}
      >
        <Text label={w("name")} maxLength={120} autoComplete="off" placeholder={w("nameEg")} value={title} onChange={setTitle} fault={tried === "make" && !title.trim() && w("f_title")} />
        <fieldset className="mt-3">
          <legend className="text-[.8125rem] font-medium">{w("start")}</legend>
          {[true, false].map((x) => (
            <label key={String(x)} className="tap flex min-h-11 cursor-pointer items-center gap-2 text-[.8125rem]">
              <input type="radio" name="from" className="h-5 w-5" checked={here === x} onChange={() => setHere(x)} />
              {w(x ? "fromHere" : "fromEmpty")}
            </label>
          ))}
        </fieldset>
        <Go on="make" primary>
          {w("create")}
        </Go>
      </form>
      <h3 className="sec">{w("paste")}</h3>
      <form
        noValidate
        data-form="link"
        onSubmit={sending(() => {
          setTried("link");
          const x = tokenIn(link);
          if (x) void join(x);
          return !!x;
        })}
      >
        <Text label={w("link")} ltr autoComplete="off" value={link} onChange={setLink} fault={tried === "link" && !tokenIn(link) && w("f_link")} />
        <div className="mt-2">
          <Go on="join">{w("join")}</Go>
        </div>
      </form>
      <h3 className="sec">{w("mine")}</h3>
      {!list ? <Loading /> : !list.length && <p className="text-[.8125rem]">{w("none")}</p>}
      <ul className="flex flex-col gap-2">
        {list?.map((x) => (
          <li key={x.id} data-bench-row={x.id} className={card}>
            <div className="break-words text-[.84375rem] font-medium">
              <bdi>{x.title}</bdi>
              {x.owner === me.id && <span className="font-normal text-[var(--color-mute)]"> · {w("owned")}</span>}
            </div>
            <div className="text-[.75rem] text-[var(--color-mute)]">{x.ended_at ? w("endedOn", { d: time(x.ended_at) }) : w("last", { d: time(x.active_at) })}</div>
            <div className="mt-2 flex flex-wrap items-start gap-2">
              <Go on={`open:${x.id}`} aria-label={`${w("open")}: ${x.title}`} onClick={() => void openRow(x.id)}>
                {w("open")}
              </Go>
              {x.owner === me.id && x.ended_at && <Erase row={x} />}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
function Erase({ row }: { row: { id: string; title: string } }) {
  const { w } = useShareWords();
  return <Sure open={<button className="btn min-h-11 text-bad-ink">{w("erase")}</button>} text={w("eraseSure", { n: row.title })} yes={w("yesErase")} on={`erase:${row.id}`} go={() => void erase(row)} />;
}

function People({ now }: { now: Info }) {
  const { w, time } = useShareWords();
  const here = useShare((s) => s.here),
    invites = useShare((s) => s.invites),
    fresh = useShare((s) => s.fresh),
    link = useShare((s) => s.link);
  const owner = now.role === "owner" && link !== "gone";
  const open = !now.ended_at;
  const [role, setR] = useState<Role>("viewer");
  const [hours, setHours] = useState(24);
  const [title, setTitle] = useState(now.title);
  const [copied, setCopied] = useState(false);
  const task = useBench((s) => s.task);
  useEffect(() => void (owner && open && loadInvites()), [owner, open, now.rev]);
  useEffect(() => setTitle(now.title), [now.title]);
  return (
    <>
      {task && now.assignment === task.id && (
        <div className={`${card} mb-3 text-[.8125rem] leading-relaxed`} data-group-of={task.id}>
          {w("g_of", { n: task.spec.title, m: task.spec.group })}
          <div className="mt-2">
            <button className="btn btn-primary min-h-11" data-to-task onClick={() => useBench.setState({ panel: "task" })}>
              {w("g_task")}
            </button>
          </div>
        </div>
      )}
      <p className={mute}>{w("room", { n: now.people.length, m: task?.spec.group ?? 6 })}</p>
      <ul className="mt-1 divide-y divide-[var(--color-edge)]">
        {now.people.map((p) => {
          const on = isMe(p.id) ? link === "live" || link === "asking" : here.includes(p.id);
          return (
            <li key={p.id} data-person={p.name} data-on-line={on} className="flex flex-wrap items-center gap-2 py-2">
              <Face id={p.id} here={on} />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[.84375rem] font-medium">
                  <bdi>{p.name}</bdi>
                  {isMe(p.id) && <span className="font-normal text-[var(--color-mute)]"> ({w("you")})</span>}
                </span>
                <span className="block text-[.75rem] text-[var(--color-mute)]">
                  {w(`r_${p.role}`)} · {w(on ? "present" : "absent")}
                </span>
              </span>
              {owner && open && !isMe(p.id) && (
                <>
                  <select aria-label={w("roleOf", { n: p.name })} className="min-h-11" value={p.role} onChange={(e) => void setRole(p, e.target.value as Role)}>
                    {(["editor", "viewer"] as const).map((r) => (
                      <option key={r} value={r}>
                        {w(`r_${r}`)}
                      </option>
                    ))}
                  </select>
                  <Sure open={<button className="btn min-h-11">{w("remove")}</button>} text={w("removeSure", { n: p.name })} yes={w("yesRemove")} on={`out:${p.id}`} go={() => void removePerson(p)} />
                </>
              )}
            </li>
          );
        })}
      </ul>
      <dl className="mt-1 text-[.75rem] leading-relaxed text-[var(--color-mute)]">
        {(["owner", "editor", "viewer"] as const).map((r) => (
          <div key={r}>
            <dt className="inline font-semibold">{w(`r_${r}`)}:</dt> <dd className="inline">{w(`d_${r}`)}</dd>
          </div>
        ))}
      </dl>
      {owner && open && (
        <>
          <h3 className="sec">{w("invite")}</h3>
          <p className={mute}>{w("inviteNote")}</p>
          <form
            data-form="invite"
            className="mt-2 flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setCopied(false);
              void invite(role, hours);
            }}
          >
            <label className="text-[.8125rem] font-medium">
              {w("joinsAs")}
              <select className="mt-1 block min-h-11" value={role} onChange={(e) => setR(e.target.value as Role)}>
                <option value="viewer">{w("r_viewer")}</option>
                <option value="editor">{w("r_editor")}</option>
              </select>
            </label>
            <label className="text-[.8125rem] font-medium">
              {w("valid")}
              <select className="mt-1 block min-h-11" value={hours} onChange={(e) => setHours(+e.target.value)}>
                {[1, 24, 72, 168].map((h) => (
                  <option key={h} value={h}>
                    {w(`h${h}` as Word)}
                  </option>
                ))}
              </select>
            </label>
            <Go on="invite" primary>
              {w("makeLink")}
            </Go>
          </form>
          {fresh && (
            <div className={`${card} mt-3`} data-fresh-link>
              <label className="block text-[.8125rem] font-medium">
                {w("linkReady", { r: w(`r_${fresh.role}`), d: time(fresh.until) })}
                <input readOnly dir="ltr" className="mt-1 min-h-11 w-full !text-[.8125rem]" value={fresh.url} onFocus={(e) => e.target.select()} />
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                <button className="btn btn-primary min-h-11" data-copy onClick={() => void navigator.clipboard?.writeText(fresh.url).then(() => setCopied(true), () => {})}>
                  <Icon name={copied ? "check" : "note"} size={15} /> <span role="status">{w(copied ? "copyDone" : "copy")}</span>
                </button>
                {typeof navigator.share === "function" && (
                  <button className="btn min-h-11" onClick={() => void navigator.share({ title: now.title, url: fresh.url }).catch(() => {})}>
                    {w("send")}
                  </button>
                )}
              </div>
            </div>
          )}
          {!!invites?.length && (
            <>
              <h3 className="sec">{w("openInvites")}</h3>
              <ul className="flex flex-col gap-1.5">
                {invites.map((i) => (
                  <li key={i.id} data-invite={i.role} className="flex items-center justify-between gap-2 text-[.8125rem]">
                    <span>{w("inviteRow", { r: w(`r_${i.role}`), d: time(i.expires_at), n: i.uses })}</span>
                    <Go on={`revoke:${i.id}`} onClick={() => void revoke(i.id)}>
                      {w("revoke")}
                    </Go>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {link !== "gone" && (
        <>
          <h3 className="sec">{w("manage")}</h3>
          {owner && open && (
            <form
              data-form="rename"
              className="mb-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (title.trim()) void rename(title.trim());
              }}
            >
              <Text label={w("name")} maxLength={120} value={title} onChange={setTitle} />
              <div className="mt-2">
                <Go on="rename" disabled={!title.trim() || title.trim() === now.title}>
                  {w("rename")}
                </Go>
              </div>
            </form>
          )}
          <div className="flex flex-wrap items-start gap-2">
            {owner ? (
              <>
                {open && <Sure open={<button className="btn min-h-11">{w("end")}</button>} text={w("endSure", { n: now.title })} yes={w("yesEnd")} on="end" go={() => void end()} />}
                <Erase row={now} />
              </>
            ) : (
              <Sure open={<button className="btn min-h-11">{w("leave")}</button>} text={w("leaveSure", { n: now.title })} yes={w("yesLeave")} on="leave" go={() => void leave()} />
            )}
          </div>
        </>
      )}
    </>
  );
}

const valueAt = (k: string) => (k.startsWith("part/") ? useBench.getState().customParts.find((p) => p.id === k.slice(5)) : undefined);

function One({ c, now }: { c: Comment; now: Info }) {
  const { lang, w, time } = useShareWords();
  const version = useBench((s) => circuitVersion(s));
  const mod = useBench((s) => s.moduleId);
  const may = !now.ended_at;
  const mine = isMe(c.by);
  return (
    <li data-comment-id={c.id} className={card}>
      <div className="flex items-center gap-2 text-[.78125rem]">
        <Face id={c.by} size={24} />
        <b className="min-w-0 truncate">
          <bdi>{nameOf(c.by, now)}</bdi>
        </b>
        <span className="whitespace-nowrap text-[var(--color-mute)]">{time(c.at)}</span>
      </div>
      {c.about && (
        <p className="mt-1 text-[.78125rem] text-[var(--color-mute)]">
          {w("about")} <span className="font-medium text-[var(--color-ink)]">{aboutName(c.about, mod, lang, valueAt)}</span>
        </p>
      )}
      <p className="mt-1 whitespace-pre-wrap break-words text-[.84375rem] leading-relaxed" dir="auto">
        {c.body}
      </p>
      {c.reading && (
        <p data-reading-fits={c.reading.v === version} className="mt-1 rounded-lg bg-[var(--color-wash)] px-2.5 py-1.5 text-[.78125rem]">
          <bdi className="font-mono font-semibold">{c.reading.text}</bdi>
          <span className={`block text-[.75rem] ${c.reading.v === version ? "text-ok-ink" : "text-warn-ink"}`}>{w(c.reading.v === version ? "fitsNow" : "fitsNot")}</span>
        </p>
      )}
      {c.done_at && <p className="mt-1 text-[.75rem] text-[var(--color-mute)]">{w("settledBy", { n: nameOf(c.done_by, now) })}</p>}
      {may && (
        <div className="mt-1.5 flex flex-wrap gap-2">
          {(mayEdit(now) || mine) && (
            <Go on={`done:${c.id}`} onClick={() => void settle(c, !c.done_at)}>
              {w(c.done_at ? "unsettle" : "settle")}
            </Go>
          )}
          {(mine || now.role === "owner") && (
            <Go on={`unsay:${c.id}`} onClick={() => void unsay(c)}>
              {w("unsay")}
            </Go>
          )}
        </div>
      )}
    </li>
  );
}
function Talk({ now }: { now: Info }) {
  const { lang, w } = useShareWords();
  const about = useShare((s) => s.about);
  const mod = useBench((s) => s.moduleId);
  const [body, setBody] = useState("");
  const [pick, setPick] = useState("");
  useSim((s) => s.version);
  useBench((s) => circuitVersion(s));
  useEffect(() => sawTalk(), [now.comments.length]);
  const { ready, list } = instrumentReadings();
  const chosen = list.find((x) => x.name === pick);
  const [open, done] = [now.comments.filter((c) => !c.done_at), now.comments.filter((c) => c.done_at)];
  return (
    <>
      <p className={mute}>{w("talkNote")}</p>
      {!now.ended_at && (
        <form
          data-form="comment"
          className={`${card} mt-2`}
          onSubmit={(e) => {
            e.preventDefault();
            if (!body.trim() || (chosen && !ready)) return;
            void comment(body.trim(), about, chosen ? { text: `${chosen.name}: ${chosen.text} ${chosen.unit}`, v: circuitVersion(useBench.getState()) } : null).then((ok) => ok && (setBody(""), setPick("")));
          }}
        >
          <p className="flex min-h-9 items-center gap-1 text-[.8125rem]" data-about={about ?? ""}>
            <span className="min-w-0 flex-1">
              {w("write")} {w("about")} <b>{about ? aboutName(about, mod, lang, valueAt) : w("whole")}</b>
            </span>
            {about && (
              <button type="button" className="btn btn-ghost icon-btn" aria-label={w("whole")} onClick={() => useShare.setState({ about: null })}>
                <Icon name="close" size={15} />
              </button>
            )}
          </p>
          {!about && <p className="mb-1.5 text-[.75rem] text-[var(--color-mute)]">{w("pick")}</p>}
          <textarea aria-label={w("write")} dir="auto" rows={2} maxLength={2000} className="w-full !min-h-0 !text-[.875rem]" value={body} onChange={(e) => setBody(e.target.value)} />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {list.length > 0 && (
              <select aria-label={w("withReading")} className="min-h-11 min-w-0 flex-1" value={chosen ? pick : ""} onChange={(e) => setPick(e.target.value)}>
                <option value="">{w("withReading")}</option>
                {list.map((x) => (
                  <option key={x.name} value={x.name}>
                    {`${x.name}: ${x.text} ${x.unit}`}
                  </option>
                ))}
              </select>
            )}
            <Go on="comment" primary disabled={!body.trim() || (!!chosen && !ready)}>
              {w("sendIt")}
            </Go>
          </div>
          {chosen && !ready && (
            <p role="status" className="mt-1 text-[.75rem] text-warn-ink">
              {w("waitReading")}
            </p>
          )}
        </form>
      )}
      {!now.comments.length && <p className="mt-3 text-[.8125rem]">{w("noTalk")}</p>}
      <ul className="mt-3 flex flex-col gap-2">
        {[...open].reverse().map((c) => (
          <One key={c.id} c={c} now={now} />
        ))}
      </ul>
      {done.length > 0 && (
        <details className="fold mt-2">
          <summary className="text-[.8125rem]">{w("settledOnes", { n: done.length })}</summary>
          <ul className="flex flex-col gap-2 pb-3">
            {[...done].reverse().map((c) => (
              <One key={c.id} c={c} now={now} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function Log({ now }: { now: Info }) {
  const { lang, w, time } = useShareWords();
  const log = useShare((s) => s.log);
  const mod = useBench((s) => s.moduleId);
  useEffect(() => void loadLog(), []);
  if (!log) return <Loading />;
  // a part that was removed is called what it was before
  const before = (i: number) => (k: string) => {
    for (let j = i + 1; j < log.length; j++) for (const [q, v] of log[j].set) if (q === k && v !== null) return v;
    return undefined;
  };
  // the board each change was made on, going back from the one that stands there now
  let on = mod;
  const boards = log.map((o, i) => {
    const mine = on;
    if (o.set.some(([k]) => k === "module")) on = (before(i)("module") as string) ?? on;
    return mine;
  });
  return (
    <>
      <p className={mute}>{w("logNote")}</p>
      <ol data-log className="mt-2 flex flex-col gap-1.5">
        {log.map((o, i) => (
          <li key={o.seq} data-seq={o.seq} data-kind={o.kind} className="flex gap-2 rounded-lg bg-[var(--color-wash)] px-2.5 py-1.5 text-[.8125rem] leading-relaxed">
            <Face id={o.actor} size={24} />
            <span className="min-w-0 flex-1 break-words">
              <b>
                <bdi>{nameOf(o.actor, now)}</bdi>
              </b>{" "}
              {o.kind === "start" ? w("began") : `${o.kind === "undo" ? `${w("took")}: ` : ""}${sum(o.set, boards[i], lang, before(i))}`}
              <span className="block text-[.75rem] text-[var(--color-mute)]">
                {time(o.at)} · {w("version", { n: o.seq })}
              </span>
            </span>
          </li>
        ))}
      </ol>
      {log.length >= 60 && log[log.length - 1].seq > 1 && (
        <button className="btn mt-2 min-h-11" onClick={() => void loadLog(true)}>
          {w("older")}
        </button>
      )}
    </>
  );
}

function Inside({ now }: { now: Info }) {
  const { w } = useShareWords();
  const page = useShare((s) => s.page),
    link = useShare((s) => s.link),
    unsent = useShare((s) => s.unsent);
  const why = ({ asking: "h_asking", away: "h_away", out: "h_out", gone: "h_gone" } as Partial<Record<typeof link, Word>>)[link] ?? (now.ended_at ? "h_ended" : null);
  return (
    <>
      <div className={`${card} mb-3`}>
        <p className="flex flex-wrap items-center gap-x-2 text-[.8125rem]" data-state={stateOf(link, now).k}>
          <LinkSign />
          <span data-unsent={unsent} className={unsent ? "text-warn-ink" : "text-[var(--color-mute)]"}>
            {link !== "gone" && !now.ended_at && w(unsent ? "unsent" : "allSent", { n: unsent })}
          </span>
        </p>
        {why && <p className="mt-1 text-[.78125rem] leading-relaxed">{w(why)}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          {link === "out" && (
            <button className="btn btn-primary min-h-11" onClick={toAccount}>
              {w("toAccount")}
            </button>
          )}
          <button className="btn min-h-11" data-back onClick={close}>
            {w("back")}
          </button>
          <button
            className="btn min-h-11"
            data-copy-bench
            onClick={() => {
              const n = w("copyName", { n: now.title }).replace(/[\u2068\u2069]/g, "");
              if (copy(n)) say("copied", { n });
            }}
          >
            {w("copyIt")}
          </button>
        </div>
      </div>
      {page === "people" ? <People now={now} /> : page === "talk" ? <Talk now={now} /> : <Log now={now} />}
    </>
  );
}

const PAGES: Page[] = ["people", "talk", "log"];
export function SharePanel() {
  const { w, lang } = useShareWords();
  const who = useCloud((s) => s.who);
  const now = useShare((s) => s.now),
    page = useShare((s) => s.page),
    said = useShare((s) => s.said),
    news = useShare(unseen);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    takeLink();
    void start();
    addEventListener("hashchange", takeLink);
    return () => (removeEventListener("hashchange", takeLink), useShare.setState({ said: null, about: null }));
  }, []);
  const move = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: lang === "ar" ? -1 : 1, ArrowLeft: lang === "ar" ? 1 : -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const to = PAGES[(PAGES.indexOf(page) + step + PAGES.length) % PAGES.length];
    useShare.setState({ page: to, said: null });
    bar.current?.querySelector<HTMLElement>(`#sh-${to}`)?.focus();
  };
  return (
    <Panel
      title={now ? now.title : w("title")}
      onClose={() => useBench.getState().setPanel("none")}
      scrollKey={`${now?.id}.${page}`}
      bar={
        now && (
          <div ref={bar} role="tablist" aria-label={w("pages")} className="flex gap-1 border-b border-[var(--color-edge)] px-3 py-1.5" onKeyDown={move}>
            {PAGES.map((x) => (
              <button key={x} id={`sh-${x}`} role="tab" aria-selected={page === x} aria-controls="sh-page" tabIndex={page === x ? 0 : -1} data-on={page === x} className="btn btn-ghost min-h-11 flex-1 justify-center !px-1.5" onClick={() => useShare.setState({ page: x, said: null })}>
                {w(`p_${x}`)}
                {x === "talk" && news > 0 && <span className="ms-1 rounded-full bg-danger px-1.5 text-[.6875rem] font-bold text-white">{news}</span>}
              </button>
            ))}
          </div>
        )
      }
    >
      <div data-share-panel={now ? "bench" : who}>
        <div role={said && !said.ok ? "alert" : "status"}>
          {said && (
            <p data-said={said.k} className={`mb-2 rounded-lg p-2.5 text-[.8125rem] leading-relaxed ${said.ok ? "bg-[var(--color-ok)]/10 text-ok-ink" : "bg-[var(--color-bad)]/10 text-bad-ink"}`}>
              {w(said.k, said.v)}
            </p>
          )}
        </div>
        {now && <div className="mb-3 empty:hidden"><Question /></div>}
        {now ? (
          <div id="sh-page" role="tabpanel" aria-labelledby={`sh-${page}`}>
            <Inside now={now} />
          </div>
        ) : who === "asking" ? (
          <Loading />
        ) : who === "in" ? (
          <Outside />
        ) : who === "out" ? (
          <>
            <p className={mute}>{w("intro")}</p>
            <p className="mt-2 text-[.84375rem] leading-relaxed">{w("needIn")}</p>
            <button className="btn btn-primary mt-3 min-h-11" data-to-account onClick={toAccount}>
              {w("toAccount")}
            </button>
          </>
        ) : (
          <>
            <p className="text-[.84375rem] leading-relaxed">{w("e_away")}</p>
            <button className="btn btn-primary mt-3 min-h-11" onClick={() => void start()}>
              {w("retry")}
            </button>
          </>
        )}
      </div>
    </Panel>
  );
}
