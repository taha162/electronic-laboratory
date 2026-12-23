/**
 * The account as the interface sees it: who is signed in, what the server last said, and what is
 * being asked just now. Nothing of it is stored in the browser.
 */
import { create } from "zustand";
import * as api from "@/cloud/api";
import { CloudError, whyOf } from "@/cloud/api";
import { readSaveFile, SAVE_VERSION, useBench, type SavedExperiment } from "@/store/bench";
import type { Mine, Result } from "./tasks";
import { flush } from "../task/outbox";
import { W, type Word } from "./words";

export type Role = "student" | "instructor" | "admin";
export interface Me {
  id: string;
  email: string;
  name: string;
  number: string;
  role: Role;
  /** the day the account goes, if that was asked for */
  leaves: string | null;
}
export interface Kept {
  id: string;
  name: string;
  experiment_id: string | null;
  updated_at: string;
}
export interface Course {
  id: string;
  title: string;
  term: string;
  closed_at: string | null;
  role: "student" | "instructor";
  grp: string;
}
export interface Member {
  user_id: string;
  name: string;
  student_no: string;
  email: string;
  role: "student" | "instructor";
  grp: string;
}
export interface Found {
  id: string;
  name: string;
  email: string;
  role: Role;
}
export interface Change {
  at: string;
  actor: string | null;
  subject: string | null;
  old_role: string | null;
  new_role: string | null;
  reason: string;
}
export type Tab = "work" | "courses" | "me" | "roles";
export type Door = "in" | "up" | "code" | "forgot" | "reset";
/** the class itself; its assignments; the overview */
export type View = "class" | "tasks" | "overview";
type Said = { ok: boolean; k: Word; v?: Record<string, string | number> };

interface CloudState {
  who: "asking" | "out" | "in" | "away";
  me: Me | null;
  door: Door;
  mail: string;
  stay: boolean;
  tab: Tab;
  /** a course code from a link, until it is used */
  link: string;
  saves: Kept[] | null;
  /** ids the saves of this device have, or would have, in the account */
  ids: Record<string, string>;
  courses: Course[] | null;
  course: string | null;
  /** the page of a course its instructors are on */
  view: View;
  code: { code: string; open: boolean } | null;
  people: Member[] | null;
  /** a student's assignments of the open course, and the hand-in that is looked at */
  mine: Mine | null;
  result: Result | null;
  staff: Found[] | null;
  log: Change[] | null;
  /** what is being done; its button waits */
  busy: string | null;
  said: Said | null;
}
const NOBODY = { me: null, saves: null, ids: {}, courses: null, course: null, code: null, people: null, mine: null, result: null, staff: null, log: null, busy: null };
export const useCloud = create<CloudState>()(() => ({ who: "asking", door: "in", mail: "", stay: false, tab: "work", link: "", view: "class", said: null, ...NOBODY }));
const get = useCloud.getState;
const set = useCloud.setState;

/** answers for somebody who has since signed out, or for a page since left, are dropped */
let turn = 0;
const tell = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("elab-account");

const word = (why: string): Word => (`e_${why}` in W ? (`e_${why}` as Word) : "e_broken");
export const say = (k: Word, v?: Said["v"], ok = true) => set({ said: { ok, k, v } });
/** something the person asked for: one at a time, and its end is always said */
export async function act(busy: string, f: (still: () => boolean) => Promise<void>): Promise<boolean> {
  if (get().busy) return false;
  const mine = turn;
  set({ busy, said: null });
  try {
    await f(() => mine === turn);
    return true;
  } catch (e) {
    if (mine === turn) say(word(whyOf(e)), undefined, false);
    return false;
  } finally {
    if (mine === turn) set({ busy: null });
  }
}
/** a list for the page that is open */
export async function load(f: () => Promise<Partial<CloudState>>) {
  const mine = turn;
  try {
    const x = await f();
    if (mine === turn) set(x);
  } catch (e) {
    if (mine === turn) say(word(whyOf(e)), undefined, false);
  }
}
export const need = (r: { ok: boolean; why?: string }) => {
  if (!r.ok) throw new CloudError(r.why ?? "broken");
};

function leave(who: "out" | "away", said: Said | null = null) {
  turn++;
  set({ ...NOBODY, who, door: "in", tab: "work", said });
}
api.whenOut(() => get().who === "in" && leave("out", { ok: false, k: "e_out" }));

async function enter(s: api.Login) {
  const mine = turn;
  const [p, r] = await Promise.all([api.read<{ name: string; student_no: string }[]>("profiles?select=name,student_no"), api.read<{ role: Role }[]>("user_roles?select=role")]);
  const leaves = await leavingDay();
  if (mine !== turn) return;
  turn++;
  const me: Me = { id: s.id, email: s.email, name: p[0]?.name ?? "", number: p[0]?.student_no ?? "", role: r[0]?.role ?? "student", leaves };
  set({ ...NOBODY, who: "in", me, said: null, tab: !me.name ? "me" : get().link || get().course ? "courses" : "work", course: get().course });
  void flush();
}
const WEEK = 7 * 864e5;
const leavingDay = async () => {
  const d = (await api.read<{ delete_requested_at: string | null }[]>("profiles?select=delete_requested_at"))[0]?.delete_requested_at;
  return d ? new Date(Date.parse(d) + WEEK).toISOString() : null;
};

/** who is signed in, from the cookie; asked when the panel opens */
export async function start() {
  const h = /^#join=([A-Za-z0-9-]{1,20})$/.exec(location.hash);
  if (h) {
    history.replaceState(null, "", location.pathname + location.search);
    set({ link: h[1], ...(get().who === "in" ? { tab: "courses", course: null } : {}) });
  }
  if (get().who === "in") return;
  set({ who: "asking", said: null });
  const mine = ++turn;
  try {
    await enter(await api.renew());
  } catch (e) {
    if (mine === turn) leave(whyOf(e) === "out" ? "out" : "away");
  }
}
if (tell)
  tell.onmessage = (m) => {
    // another tab of the lab signed out or in
    if (m.data === "out" && get().who === "in") api.drop(), leave("out");
    if (m.data === "in" && get().who === "out") void start();
  };

// ───────────── doors
export const goto = (door: Door) => set({ door, said: null });
export const signIn = (mail: string, pass: string) =>
  act("door", async () => {
    set({ mail });
    try {
      await enter(await api.signIn(mail, pass, get().stay));
      tell?.postMessage("in");
    } catch (e) {
      // the account waits for its code
      if (whyOf(e) !== "email_not_confirmed") throw e;
      await api.sendAgain(mail);
      set({ door: "code" });
    }
  });
export const signUp = (mail: string, pass: string, name: string) =>
  act("door", async () => {
    await api.signUp(mail, pass, name);
    set({ mail, door: "code" });
  });
export const confirm = (code: string) =>
  act("door", async () => {
    await enter(await api.confirm(get().mail, code, get().stay));
    tell?.postMessage("in");
  });
export const sendAgain = () => act("again", async () => (await api.sendAgain(get().mail), say("sentAgain")));
export const forgot = (mail: string) =>
  act("door", async () => {
    await api.forgot(mail);
    set({ mail, door: "reset" });
  });
export const setPassword = (code: string, pass: string) =>
  act("door", async () => {
    await enter(await api.newPassword(get().mail, code, pass, get().stay));
    tell?.postMessage("in");
  });
export const signOut = () =>
  act("out", async () => {
    await api.signOut();
    tell?.postMessage("out");
    leave("out");
  });

// ───────────── work
/** the id a save of this device has in an account: always the same, so nothing is kept twice */
async function idFor(save: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${get().me?.id}/${save}`)));
  h[6] = (h[6] & 0x0f) | 0x80;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = [...h.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
const KEPT = "saves?select=id,name,experiment_id,updated_at&order=updated_at.desc";
export const loadWork = () =>
  load(async () => {
    const [saves, ids] = await Promise.all([api.read<Kept[]>(KEPT), Promise.all(useBench.getState().saves.map(async (s) => [s.id, await idFor(s.id)] as const))]);
    return { saves, ids: Object.fromEntries(ids) };
  });
export const keep = (s: SavedExperiment, name: string) =>
  act(`keep:${s.id}`, async (still) => {
    const id = await idFor(s.id);
    need(await api.rpc("put_save", { p_id: id, p_name: name.slice(0, 120), p_experiment: s.experimentId, p_format: SAVE_VERSION, p_data: s, p_base: 0 }));
    const saves = await api.read<Kept[]>(KEPT);
    if (still()) set((x) => ({ saves, ids: { ...x.ids, [s.id]: id } }));
  });
export const fetchSave = (k: Kept, before: string) =>
  act(`open:${k.id}`, async (still) => {
    if (useBench.getState().stash) return say("busyBench", undefined, false);
    const [row] = await api.read<{ data: unknown; format: number }[]>(`saves?select=data,format&id=eq.${k.id}`);
    if (!row) throw new CloudError("denied");
    // through the same check as a file: what comes from outside is not trusted because it was ours
    const r = readSaveFile(JSON.stringify({ format: `mosul-elab/${row.format}`, saves: [row.data] }));
    if (!r.ok) throw new CloudError(r.why === "newer" ? "newer" : "json");
    if (!still()) return;
    const id = useBench.getState().takeSave(row.data);
    if (!id || !useBench.getState().loadSave(id, before)) throw new CloudError("json");
    set((x) => ({ ids: { ...x.ids, [id]: k.id } }));
    say("opened", { n: k.name });
  });
export const dropSave = (k: Kept) =>
  act(`drop:${k.id}`, async (still) => {
    await api.remove(`saves?id=eq.${k.id}`);
    if (still()) set((x) => ({ saves: x.saves?.filter((s) => s.id !== k.id) ?? null }));
  });

// ───────────── courses
async function courses(): Promise<Course[]> {
  const [c, m] = await Promise.all([api.read<Omit<Course, "role" | "grp">[]>("courses?select=id,title,term,closed_at&order=created_at.desc"), api.read<{ course_id: string; role: Course["role"]; grp: string }[]>(`course_members?select=course_id,role,grp&user_id=eq.${get().me!.id}`)]);
  return c.flatMap((x) => {
    const mine = m.find((y) => y.course_id === x.id);
    return mine ? [{ ...x, role: mine.role, grp: mine.grp }] : [];
  });
}
export const loadCourses = () => load(async () => ({ courses: await courses() }));
export const openCourse = (course: string | null) => set({ course, code: null, people: null, mine: null, result: null, said: null });
const details = async (id: string): Promise<Partial<CloudState>> => {
  const [people, code] = await Promise.all([api.rpc<Member[]>("course_people", { p_course: id }), api.read<{ code: string; open: boolean }[]>(`course_codes?select=code,open&course_id=eq.${id}`)]);
  return get().course === id ? { people, code: code[0] ?? null } : {};
};
export const loadCourse = (id: string) => load(() => details(id));
export const join = (code: string, grp: string) =>
  act("join", async (still) => {
    const r = await api.rpc<{ ok: boolean; why?: string; title: string }>("join_course", { p_code: code, p_grp: grp });
    need(r);
    const list = await courses();
    if (still()) set({ courses: list, link: "" }), say("joined", { n: r.title });
  });
/** the id is made once per filled-in form, so that a repeated request makes no second course */
export const createCourse = (id: string, title: string, term: string) =>
  act("create", async (still) => {
    await api.rpc("create_course", { p_id: id, p_title: title, p_term: term });
    const list = await courses();
    if (still()) set({ courses: list, course: id, code: null, people: null });
  });
/** a change of the open course, then what the server has now */
const alter = (busy: string, id: string, f: () => Promise<unknown>, done?: Word) =>
  act(busy, async (still) => {
    await f();
    const [list, d] = await Promise.all([courses(), details(id)]);
    if (still()) set({ courses: list, ...d }), done && say(done);
  });
export const setCode = (id: string, open: boolean, renew: boolean) => alter("code", id, () => api.rpc("set_course_code", { p_course: id, p_open: open, p_renew: renew }), renew ? "renewed" : undefined);
export const rename = (id: string, title: string, term: string) => alter("rename", id, () => api.rpc("set_course", { p_course: id, p_title: title, p_term: term }), "saved");
export const setGroup = (id: string, user: string, grp: string) => alter("group", id, () => api.rpc("set_group", { p_course: id, p_user: user, p_grp: grp }), "saved");
export const removeMember = (id: string, user: string) => alter("remove", id, () => api.rpc("leave_course", { p_course: id, p_user: user }), "renewed");
export const addTeacher = (id: string, mail: string) => alter("teacher", id, () => api.rpc("add_instructor", { p_course: id, p_email: mail }), "saved");
export const closeCourse = (id: string, closed: boolean) => alter("close", id, () => api.rpc("close_course", { p_course: id, p_closed: closed }));
const gone = (busy: string, f: () => Promise<unknown>) =>
  act(busy, async (still) => {
    await f();
    const list = await courses();
    if (still()) set({ courses: list, course: null });
  });
export const leaveCourse = (id: string) => gone("leave", () => api.rpc("leave_course", { p_course: id }));
export const deleteCourse = (id: string, title: string) => gone("delete", () => api.rpc("delete_course", { p_course: id, p_title: title }));
export const ownGroup = (id: string, grp: string) =>
  act("group", async (still) => {
    await api.rpc("set_group", { p_course: id, p_user: get().me!.id, p_grp: grp });
    const list = await courses();
    if (still()) set({ courses: list }), say("saved");
  });

// ───────────── one's own data
export const saveMe = (name: string, number: string) =>
  act("me", async (still) => {
    await api.change(`profiles?id=eq.${get().me!.id}`, { name: name.trim(), student_no: number.trim() });
    if (still()) set((s) => ({ me: s.me && { ...s.me, name: name.trim(), number: number.trim() } })), say("saved");
  });
export const exportMe = (save: (b: Blob, name: string) => Promise<void>) =>
  act("export", async () => {
    const d = await api.rpc("export_my_data");
    await save(new Blob([JSON.stringify(d, null, 1)], { type: "application/json" }), `electronics-lab-account-${new Date().toISOString().slice(0, 10)}.json`);
  });
export const askDeletion = (yes: boolean) =>
  act("del", async (still) => {
    const leaves = await api.rpc<string | null>("request_deletion", { p_yes: yes });
    if (still()) set((s) => ({ me: s.me && { ...s.me, leaves } }));
  });

// ───────────── roles
const roles = async (): Promise<Partial<CloudState>> => {
  const [staff, log] = await Promise.all([api.rpc<Found[]>("list_staff"), api.rpc<Change[]>("read_role_log", { p_limit: 50 })]);
  return { staff, log };
};
export const loadRoles = () => load(roles);
export async function findPerson(mail: string): Promise<Found | null> {
  let f: Found | null = null;
  await act("find", async () => {
    f = (await api.rpc<Found[]>("find_person", { p_email: mail }))[0] ?? null;
    if (!f) say("nobody", undefined, false);
  });
  return f;
}
export const setRole = (p: Found, role: Role, reason: string, label: string) =>
  act("role", async (still) => {
    await api.rpc("set_role", { p_user: p.id, p_role: role, p_reason: reason });
    const x = await roles();
    if (still()) set(x), say("changed", { n: p.name || p.email, r: label });
  });
