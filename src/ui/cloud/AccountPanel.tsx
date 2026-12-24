"use client";
/** The account: signing in, work kept beyond this browser, courses, one's own data, roles. */
import { useEffect, useRef, useState } from "react";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { useBench } from "@/store/bench";
import { saveFile } from "../download";
import { Icon } from "../icons";
import { Panel } from "../Panel";
import { Courses } from "./Courses";
import { Doors } from "./Doors";
import { Go, isMail, Loading, sending, Sure, Text, useW } from "./parts";
import { askDeletion, dropSave, exportMe, fetchSave, findPerson, keep, loadRoles, loadWork, saveMe, setRole, signOut, start, useCloud, type Found, type Role, type Tab } from "./store";
import type { Word } from "./words";

const card = "rounded-xl border border-[var(--color-edge)] bg-card p-3";

function Work() {
  const { w, day, lang } = useW();
  const kept = useCloud((s) => s.saves),
    ids = useCloud((s) => s.ids);
  const here = useBench((s) => s.saves);
  useEffect(() => void loadWork(), [here.length]);
  if (!kept) return <Loading />;
  const there = new Set(kept.map((k) => k.id));
  const nameOf = (s: (typeof here)[number]) => s.name.trim() || (s.experimentId ? EXPERIMENT_BY_ID[s.experimentId].title[lang] : day(new Date(s.date).toISOString()));
  return (
    <>
      <p className="mt-2 text-[.78125rem] leading-relaxed text-[var(--color-mute)]">{w("workNote")}</p>
      <h3 className="sec">{w("onDevice")}</h3>
      {!here.length && <p className="text-[.8125rem]">{w("noneHere")}</p>}
      <ul className="flex flex-col gap-2">
        {here.map((s) => (
          <li key={s.id} data-local={s.id} className={`${card} flex items-center justify-between gap-2`}>
            <span className="min-w-0 break-words text-[.84375rem] font-medium">
              <bdi>{nameOf(s)}</bdi>
            </span>
            {there.has(ids[s.id]) ? (
              <span className="flex min-h-11 shrink-0 items-center gap-1 text-[.78125rem] font-medium text-ok-ink" data-kept>
                <Icon name="check" size={14} /> {w("kept")}
              </span>
            ) : (
              <Go on={`keep:${s.id}`} aria-label={`${w("keep")}: ${nameOf(s)}`} onClick={() => void keep(s, nameOf(s))}>
                {w("keep")}
              </Go>
            )}
          </li>
        ))}
      </ul>
      <h3 className="sec">{w("inAccount")}</h3>
      {kept.length ? <p className="mb-1.5 text-[.75rem] text-[var(--color-mute)]">{w("room", { n: kept.length })}</p> : <p className="text-[.8125rem]">{w("noneThere")}</p>}
      <ul className="flex flex-col gap-2">
        {kept.map((k) => (
          <li key={k.id} data-cloud={k.id} className={card}>
            <div className="break-words text-[.84375rem] font-medium">
              <bdi>{k.name}</bdi>
            </div>
            <div className="text-[.75rem] text-[var(--color-mute)]">{day(k.updated_at)}</div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Go on={`open:${k.id}`} onClick={() => void fetchSave(k, w("before", { n: k.name }))}>
                {w("open")}
              </Go>
              <Sure
                open={
                  <button className="btn icon-btn min-h-11" aria-label={`${w("drop")}: ${k.name}`} title={w("drop")}>
                    <Icon name="trash" size={16} />
                  </button>
                }
                text={w("dropSure", { n: k.name })}
                yes={w("yesDrop")}
                on={`drop:${k.id}`}
                go={() => void dropSave(k)}
              />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function Mine() {
  const { w, day } = useW();
  const me = useCloud((s) => s.me!);
  const [name, setName] = useState(me.name);
  const [number, setNumber] = useState(me.number);
  return (
    <>
      <form
        noValidate
        data-form="me"
        onSubmit={sending(() => {
          if (name.trim()) void saveMe(name, number);
          return !!name.trim();
        })}
      >
        {!me.name && <p className="mt-2 text-[.8125rem] font-medium">{w("nameFirst")}</p>}
        <Text label={w("name")} hint={w("nameHint")} autoComplete="name" maxLength={80} value={name} onChange={setName} fault={!name.trim() && !!me.name && w("f_name")} />
        <Text label={w("number")} hint={w("optional")} ltr autoComplete="off" maxLength={30} value={number} onChange={setNumber} />
        <div className="mt-2">
          <Go on="me">{w("save")}</Go>
        </div>
      </form>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[.8125rem]">
        <dt className="text-[var(--color-mute)]">{w("mail")}</dt>
        <dd className="break-all">
          <bdi dir="ltr">{me.email}</bdi>
        </dd>
        <dt className="text-[var(--color-mute)]">{w("role")}</dt>
        <dd data-role-is={me.role}>{w(`r_${me.role}`)}</dd>
      </dl>
      <p className="mt-1 text-[.75rem] text-[var(--color-mute)]">{w("roleNote")}</p>
      <div className="mt-4">
        <Go on="out" onClick={() => void signOut()}>
          {w("out")}
        </Go>
        <p className="mt-1 text-[.75rem] text-[var(--color-mute)]">{w("outNote")}</p>
      </div>
      <h3 className="sec">{w("mine")}</h3>
      <p className="text-[.8125rem] leading-relaxed">{w("mineNote")}</p>
      <div className="mt-2">
        <Go on="export" onClick={() => void exportMe(saveFile)}>
          <Icon name="download" size={16} /> {w("export")}
        </Go>
      </div>
      <h3 className="sec">{w("del")}</h3>
      {me.leaves ? (
        <div data-leaves>
          <p className="text-[.8125rem] font-medium text-bad-ink">{w("delOn", { d: day(me.leaves) })}</p>
          <div className="mt-2">
            <Go on="del" primary onClick={() => void askDeletion(false)}>
              {w("delBack")}
            </Go>
          </div>
        </div>
      ) : (
        <Sure open={<button className="btn min-h-11 text-bad-ink">{w("del")}</button>} text={w("delSure")} yes={w("yesDel")} on="del" go={() => void askDeletion(true)} />
      )}
    </>
  );
}

function Roles() {
  const { w, day, lang } = useW();
  const staff = useCloud((s) => s.staff),
    log = useCloud((s) => s.log),
    me = useCloud((s) => s.me!.id);
  const [mail, setMail] = useState("");
  const [tried, setTried] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [role, pick] = useState<Role>("instructor");
  const [reason, setReason] = useState("");
  useEffect(() => void loadRoles(), []);
  const show = (p: Found) => (setFound(p), pick(p.role), setReason(""));
  const roleName = (r: string | null) => (r ? w(`r_${r}` as Word) : "–");
  return (
    <>
      <form
        noValidate
        data-form="find"
        onSubmit={sending(() => {
          setTried(true);
          if (isMail(mail)) void findPerson(mail.trim()).then((p) => (p ? show(p) : setFound(null)));
          return isMail(mail);
        })}
      >
        <Text label={w("find")} type="email" ltr autoComplete="off" value={mail} onChange={setMail} fault={tried && !isMail(mail) && w("f_mail")} />
        <div className="mt-2">
          <Go on="find">{w("search")}</Go>
        </div>
      </form>
      {found && (
        <form
          className={`${card} mt-3`}
          data-found={found.id}
          onSubmit={(e) => {
            e.preventDefault();
            void setRole(found, role, reason.trim(), w(`r_${role}`)).then((ok) => ok && setFound(null));
          }}
        >
          <p className="break-words text-[.84375rem] font-medium">
            <bdi>{found.name || found.email}</bdi> <span className="font-normal text-[var(--color-mute)]">· {roleName(found.role)}</span>
          </p>
          {found.id === me ? (
            <p className="mt-1 text-[.78125rem]">{w("itsYou")}</p>
          ) : (
            <>
              <label className="mt-2 block text-[.8125rem] font-medium">
                {w("newRole")}
                <select className="mt-1 min-h-11 w-full" value={role} onChange={(e) => pick(e.target.value as Role)}>
                  {(["student", "instructor", "admin"] as const).map((r) => (
                    <option key={r} value={r}>
                      {w(`r_${r}`)}
                    </option>
                  ))}
                </select>
              </label>
              <Text label={w("reason")} maxLength={300} value={reason} onChange={setReason} />
              <div className="mt-2">
                <Go on="role" primary disabled={role === found.role}>
                  {w("change")}
                </Go>
              </div>
            </>
          )}
        </form>
      )}
      <h3 className="sec">{w("staff")}</h3>
      {!staff && <Loading />}
      <ul className="divide-y divide-[var(--color-edge)] rounded-xl bg-card px-3">
        {staff?.map((p) => (
          <li key={p.id}>
            <button type="button" className="btn btn-ghost min-h-12 w-full justify-between text-start" onClick={() => show(p)}>
              <bdi className="min-w-0 break-words">{p.name || p.email}</bdi>
              <span className="shrink-0 text-[.75rem] font-normal text-[var(--color-mute)]">{roleName(p.role)}</span>
            </button>
          </li>
        ))}
      </ul>
      <h3 className="sec">{w("log")}</h3>
      <ul data-log className="flex flex-col gap-1.5 text-[.78125rem] leading-relaxed">
        {log?.map((x, k) => (
          <li key={k} className="rounded-lg bg-[var(--color-wash)] px-3 py-1.5">
            <b>
              <bdi>{x.subject || w("gone")}</bdi>
            </b>
            : {roleName(x.old_role)} {lang === "ar" ? "←" : "→"} {roleName(x.new_role)}
            <span className="block text-[var(--color-mute)]">
              <bdi>{x.actor || w("server")}</bdi> · {day(x.at)}
              {x.reason && (
                <>
                  {" · "}
                  <bdi>{x.reason}</bdi>
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

const PAGES: Record<Tab, () => React.ReactNode> = { work: Work, courses: Courses, me: Mine, roles: Roles };

export function AccountPanel() {
  const { w, lang } = useW();
  const who = useCloud((s) => s.who),
    tab = useCloud((s) => s.tab),
    door = useCloud((s) => s.door),
    course = useCloud((s) => s.course),
    said = useCloud((s) => s.said),
    result = useCloud((s) => s.result?.id),
    view = useCloud((s) => s.view),
    me = useCloud((s) => s.me);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void start();
    const f = () => void start();
    addEventListener("hashchange", f);
    return () => (removeEventListener("hashchange", f), useCloud.setState({ said: null }));
  }, []);
  const tabs: Tab[] = me?.role === "admin" ? ["work", "courses", "me", "roles"] : ["work", "courses", "me"];
  const Page = PAGES[tab];
  const move = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: lang === "ar" ? -1 : 1, ArrowLeft: lang === "ar" ? 1 : -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const to = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];
    useCloud.setState({ tab: to, said: null });
    bar.current?.querySelector<HTMLElement>(`#acc-${to}`)?.focus();
  };
  return (
    <Panel
      title={w("title")}
      onClose={() => useBench.getState().setPanel("none")}
      scrollKey={`${who}.${door}.${tab}.${course}.${result}.${view}`}
      bar={
        who === "in" && (
          <div ref={bar} role="tablist" aria-label={w("tabs")} className="flex gap-1 border-b border-[var(--color-edge)] px-3 py-1.5" onKeyDown={move}>
            {tabs.map((x) => (
              <button key={x} id={`acc-${x}`} role="tab" aria-selected={tab === x} aria-controls="acc-page" tabIndex={tab === x ? 0 : -1} data-on={tab === x} className="btn btn-ghost min-h-11 flex-1 justify-center !px-1.5" onClick={() => useCloud.setState({ tab: x, course: null, result: null, said: null })}>
                {w(`t_${x}`)}
              </button>
            ))}
          </div>
        )
      }
    >
      <div data-who={who}>
        <div role={said && !said.ok ? "alert" : "status"}>
          {said && (
            <p data-said={said.k} className={`mb-2 rounded-lg p-2.5 text-[.8125rem] leading-relaxed ${said.ok ? "bg-[var(--color-ok)]/10 text-ok-ink" : "bg-[var(--color-bad)]/10 text-bad-ink"}`}>
              {w(said.k, Object.fromEntries(Object.entries(said.v ?? {}).map(([k, v]) => [k, `\u2068${v}\u2069`])))}
            </p>
          )}
        </div>
        {who === "asking" && <Loading />}
        {who === "away" && (
          <>
            <p className="text-[.84375rem] leading-relaxed">{w("away")}</p>
            <button className="btn btn-primary mt-3 min-h-11" onClick={() => void start()}>
              {w("retry")}
            </button>
          </>
        )}
        {who === "out" && <Doors key={door} />}
        {who === "in" && (
          <div id="acc-page" role="tabpanel" aria-labelledby={`acc-${tab}`}>
            <Page />
          </div>
        )}
      </div>
    </Panel>
  );
}
