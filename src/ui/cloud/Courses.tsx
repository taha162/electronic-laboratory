"use client";
/** Courses: joining, one's own place in them, and for instructors their code and their people. */
import { useEffect, useState } from "react";
import { Icon } from "../icons";
import { part } from "../part";
import { MyAssignments, MyResult } from "./Assignments";
import { addTeacher, closeCourse, createCourse, deleteCourse, join, leaveCourse, loadCourse, loadCourses, openCourse, ownGroup, removeMember, rename, setCode, setGroup, useCloud, type Course, type Member } from "./store";
import { Check, Go, isMail, Loading, sending, Sure, Text, useW } from "./parts";

// only an instructor's browser fetches this
const Studio = part(() => import("../studio/Studio").then((m) => m.Studio));
const card = "rounded-xl border border-[var(--color-edge)] bg-card p-3";

function Join() {
  const { w } = useW();
  const link = useCloud((s) => s.link);
  const [code, setCodeText] = useState(link);
  const [grp, setGrp] = useState("");
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (link) setCodeText(link);
  }, [link]);
  const bad = code.replace(/[\s-]/g, "").length !== 8;
  return (
    <form
      noValidate
      data-form="join"
      onSubmit={sending(() => {
        setTried(true);
        if (!bad) void join(code, grp).then((ok) => ok && (setCodeText(""), setGrp(""), setTried(false)));
        return !bad;
      })}
    >
      <h3 className="sec">{w("joinTitle")}</h3>
      <Text label={w("joinCode")} ltr autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={14} value={code} onChange={setCodeText} fault={tried && bad && w("f_join")} />
      <Text label={w("group")} hint={w("groupHint")} maxLength={40} value={grp} onChange={setGrp} />
      <Go on="join" primary wide>
        {w("join")}
      </Go>
    </form>
  );
}

function NewCourse() {
  const { w } = useW();
  const [id] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState("");
  const [term, setTerm] = useState("");
  const [tried, setTried] = useState(false);
  return (
    <form
      noValidate
      data-form="course"
      onSubmit={sending(() => {
        setTried(true);
        if (title.trim()) void createCourse(id, title.trim(), term.trim());
        return !!title.trim();
      })}
    >
      <h3 className="sec">{w("newCourse")}</h3>
      <Text label={w("courseTitle")} maxLength={120} value={title} onChange={setTitle} fault={tried && !title.trim() && w("f_title")} />
      <Text label={w("term")} hint={w("optional")} maxLength={40} value={term} onChange={setTerm} />
      <Go on="create" primary wide>
        {w("create")}
      </Go>
    </form>
  );
}

function CodeCard({ c }: { c: Course }) {
  const { w } = useW();
  const code = useCloud((s) => s.code);
  const [copied, setCopied] = useState<boolean | null>(null);
  if (!code) return <Loading />;
  const shown = `${code.code.slice(0, 4)}-${code.code.slice(4)}`;
  return (
    <section className={card} data-code={code.code}>
      <h4 className="text-[.78125rem] font-semibold">{w("joinCode")}</h4>
      <p dir="ltr" className={`my-1 text-center font-mono text-[1.625rem] font-semibold tracking-[0.12em] ${code.open ? "" : "text-[var(--color-mute)] line-through"}`}>
        {shown}
      </p>
      <Check label={w("codeOpen")} on={code.open} set={(v) => void setCode(c.id, v, false)} />
      <div className="mt-1 flex flex-wrap gap-2">
        <button
          className="btn min-h-11"
          disabled={!code.open}
          onClick={() =>
            Promise.resolve()
              .then(() => navigator.clipboard.writeText(`${location.origin}/#join=${shown}`))
              .then(() => setCopied(true), () => setCopied(false))
          }
        >
          {w("copyLink")}
        </button>
        <Go on="code" onClick={() => void setCode(c.id, code.open, true)}>
          {w("renew")}
        </Go>
      </div>
      <p role="status" className="mt-1 text-[.75rem]">
        {copied !== null && w(copied ? "copied" : "copyFail")}
      </p>
    </section>
  );
}

function Person({ c, m }: { c: Course; m: Member }) {
  const { w } = useW();
  const me = useCloud((s) => s.me!.id);
  const [open, setOpen] = useState(false);
  const [grp, setGrp] = useState(m.grp);
  const name = m.name || m.email;
  return (
    <li className="mb-1 rounded-xl bg-card px-3 py-2" data-member={m.user_id}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="break-words text-[.84375rem] font-medium">
            <bdi>{name}</bdi>
            {m.role === "instructor" && <span className="ms-1.5 rounded border border-[var(--color-edge)] px-1.5 text-[.6875rem] font-normal">{w("asTeacher")}</span>}
          </div>
          <div className="break-all text-[.75rem] text-[var(--color-mute)]">
            <bdi dir="ltr">{m.email}</bdi>
            {m.student_no && (
              <>
                {" · "}
                <bdi dir="ltr">{m.student_no}</bdi>
              </>
            )}
          </div>
        </div>
        <button className="btn btn-ghost icon-btn shrink-0" aria-expanded={open} aria-label={w("changeOf", { n: name })} onClick={() => setOpen(!open)}>
          <Icon name={open ? "up" : "down"} size={16} />
        </button>
      </div>
      {open && (
        <div className="mt-1 rounded-lg bg-[var(--color-wash)] p-2.5">
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void setGroup(c.id, m.user_id, grp);
            }}
          >
            <div className="min-w-0 flex-1 [&>div]:!mt-0">
              <Text label={w("group")} maxLength={40} value={grp} onChange={setGrp} />
            </div>
            <Go on="group">{w("save")}</Go>
          </form>
          {m.user_id !== me && (
            <div className="mt-2">
              <Sure open={<button className="btn min-h-11 text-bad-ink">{w("remove")}</button>} text={w("removeSure", { n: name })} yes={w("yesRemove")} on="remove" go={() => void removeMember(c.id, m.user_id)} />
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function People({ c }: { c: Course }) {
  const { w } = useW();
  const people = useCloud((s) => s.people);
  const [mail, setMail] = useState("");
  const [tried, setTried] = useState(false);
  if (!people) return null;
  const students = people.filter((m) => m.role === "student");
  const groups = [...new Set(students.map((m) => m.grp))].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b, undefined, { numeric: true })));
  return (
    <>
      <h3 className="sec">{w("people")}</h3>
      <ul>
        {people.filter((m) => m.role === "instructor").map((m) => (
          <Person key={m.user_id} c={c} m={m} />
        ))}
      </ul>
      <p className="mb-1 mt-3 text-[.78125rem] font-semibold" data-students={students.length}>
        {students.length ? w("students", { n: students.length }) : <span className="font-normal text-[var(--color-mute)]">{w("noStudents")}</span>}
      </p>
      {/* one list, so that somebody put into another group keeps their open row */}
      <ul>
        {groups.flatMap((g) => {
          const of = students.filter((m) => m.grp === g);
          return [
            <li key={`g:${g}`} className="mt-2 pb-1 text-[.75rem] text-[var(--color-mute)]">
              {g ? (
                <>
                  {w("group")} <bdi>{g}</bdi>
                </>
              ) : (
                w("noGroup")
              )}{" "}
              ({of.length})
            </li>,
            ...of.map((m) => <Person key={m.user_id} c={c} m={m} />),
          ];
        })}
      </ul>
      <form
        noValidate
        data-form="teacher"
        onSubmit={sending(() => {
          setTried(true);
          if (isMail(mail)) void addTeacher(c.id, mail.trim()).then((ok) => ok && (setMail(""), setTried(false)));
          return isMail(mail);
        })}
      >
        <h3 className="sec">{w("addTeacher")}</h3>
        <Text label={w("mail")} hint={w("addTeacherHint")} type="email" ltr autoComplete="off" value={mail} onChange={setMail} fault={tried && !isMail(mail) && w("f_mail")} />
        <div className="mt-2">
          <Go on="teacher">{w("add")}</Go>
        </div>
      </form>
    </>
  );
}

function EndOfCourse({ c }: { c: Course }) {
  const { w, day } = useW();
  const [typed, setTyped] = useState("");
  const gone = c.closed_at ? new Date(new Date(c.closed_at).setFullYear(new Date(c.closed_at).getFullYear() + 1)).toISOString() : "";
  return (
    <>
      <h3 className="sec">{w(c.closed_at ? "finished" : "finish")}</h3>
      <p className="text-[.8125rem] leading-relaxed">{c.closed_at ? w("finishedOn", { d: day(c.closed_at), e: day(gone) }) : w("finishNote")}</p>
      <div className="mt-2">
        <Go on="close" onClick={() => void closeCourse(c.id, !c.closed_at)}>
          {w(c.closed_at ? "reopen" : "finish")}
        </Go>
      </div>
      {c.closed_at && (
        <form
          className="mt-3 border-t border-[var(--color-edge)] pt-1"
          data-form="delete"
          onSubmit={(e) => {
            e.preventDefault();
            void deleteCourse(c.id, typed);
          }}
        >
          <Text label={w("deleteType", { n: `\u2068${c.title}\u2069` })} autoComplete="off" value={typed} onChange={setTyped} />
          <div className="mt-2">
            <Go on="delete" danger disabled={typed.trim() !== c.title}>
              {w("delete")}
            </Go>
          </div>
        </form>
      )}
    </>
  );
}

function OneCourse({ c }: { c: Course }) {
  const { w } = useW();
  const [title, setTitle] = useState(c.title);
  const [term, setTerm] = useState(c.term);
  const [grp, setGrp] = useState(c.grp);
  const teaches = c.role === "instructor";
  const view = useCloud((s) => s.view);
  useEffect(() => {
    if (teaches) void loadCourse(c.id);
  }, [c.id, teaches]);
  return (
    <div data-course={c.id}>
      <button className="btn btn-ghost min-h-11" onClick={() => openCourse(null)}>
        <Icon name="prev" size={16} className="rtl:-scale-x-100" /> {w("back")}
      </button>
      <h3 className="mt-1 break-words text-[1rem] font-semibold">
        <bdi>{c.title}</bdi>
      </h3>
      <p className="mb-3 text-[.78125rem] text-[var(--color-mute)]">{[c.term, w(teaches ? "asTeacher" : "asStudent"), c.closed_at && w("finished")].filter(Boolean).join(" · ")}</p>
      {teaches && (
        <nav aria-label={w("views")} className="mb-3 flex gap-1 rounded-xl bg-[var(--color-wash)] p-1">
          {(["class", "tasks", "overview"] as const).map((v) => (
            <button key={v} data-view={v} data-on={view === v} aria-current={view === v ? "page" : undefined} className="btn min-h-11 flex-1 justify-center !px-1.5" onClick={() => useCloud.setState({ view: v, said: null })}>
              {w(`v_${v}`)}
            </button>
          ))}
        </nav>
      )}
      {teaches && view !== "class" ? (
        <Studio />
      ) : teaches ? (
        <>
          {!c.closed_at && <CodeCard c={c} />}
          <People c={c} />
          <form
            onSubmit={sending(() => {
              if (title.trim()) void rename(c.id, title.trim(), term.trim());
              return !!title.trim();
            })}
          >
            <h3 className="sec">{w("courseTitle")}</h3>
            <Text label={w("courseTitle")} maxLength={120} value={title} onChange={setTitle} fault={!title.trim() && w("f_title")} />
            <Text label={w("term")} maxLength={40} value={term} onChange={setTerm} />
            <div className="mt-2">
              <Go on="rename">{w("save")}</Go>
            </div>
          </form>
          <EndOfCourse c={c} />
        </>
      ) : (
        <>
          <MyAssignments course={c.id} />
          <h3 className="sec">{w("myPlace")}</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ownGroup(c.id, grp);
            }}
          >
            <Text label={w("group")} maxLength={40} value={grp} onChange={setGrp} />
            <div className="mt-2">
              <Go on="group">{w("save")}</Go>
            </div>
          </form>
          <div className="mt-5">
            <Sure open={<button className="btn min-h-11 text-bad-ink">{w("leave")}</button>} text={w("leaveSure", { n: c.title })} yes={w("yesLeave")} on="leave" go={() => void leaveCourse(c.id)} />
          </div>
        </>
      )}
    </div>
  );
}

export function Courses() {
  const { w } = useW();
  const courses = useCloud((s) => s.courses),
    open = useCloud((s) => s.course),
    role = useCloud((s) => s.me!.role),
    result = useCloud((s) => !!s.result);
  useEffect(() => void loadCourses(), []);
  if (!courses) return <Loading />;
  if (result) return <MyResult />;
  const c = courses.find((x) => x.id === open);
  if (c) return <OneCourse key={c.id} c={c} />;
  return (
    <>
      {courses.length === 0 && role === "student" && <p className="mt-2 text-[.8125rem] leading-relaxed">{w("noCourses")}</p>}
      <ul className="mt-2 flex flex-col gap-2">
        {courses.map((x) => (
          <li key={x.id}>
            <button data-open-course={x.id} className="btn min-h-14 w-full justify-between gap-2 border border-[var(--color-edge)] !bg-card text-start" onClick={() => openCourse(x.id)}>
              <span className="min-w-0">
                <span className="block break-words text-[.84375rem] font-semibold">
                  <bdi>{x.title}</bdi>
                </span>
                <span className="block text-[.75rem] font-normal text-[var(--color-mute)]">{[x.term, w(x.role === "instructor" ? "asTeacher" : "asStudent"), x.grp, x.closed_at && w("finished")].filter(Boolean).join(" · ")}</span>
              </span>
              <Icon name="next" size={16} className="shrink-0 rtl:-scale-x-100" />
            </button>
          </li>
        ))}
      </ul>
      {role !== "student" && <NewCourse />}
      <Join />
    </>
  );
}
