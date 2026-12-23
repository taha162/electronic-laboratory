/** Who may do what, asked by calling the API directly. Needs the local backend: see docs/BACKEND.md. */
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { call, person, sql, uuid, type Person } from "./lib";

let admin: Person, teacher: Person, other: Person, ali: Person, sara: Person;
let course: string, code: string;
const no = (a: { status: number; body: any }, what: string) => assert.ok(a.status === 403 || a.status === 401 || a.status === 404, `${what}: ${a.status} ${JSON.stringify(a.body)}`);
const yes = (a: { status: number; body: any }, what: string) => (assert.ok(a.status < 300, `${what}: ${a.status} ${JSON.stringify(a.body)}`), a.body);

before(async () => {
  [admin, teacher, other, ali, sara] = await Promise.all([person("Admin", "admin"), person("Teacher", "instructor"), person("Other", "instructor"), person("Ali"), person("Sara")]);
  course = uuid();
  yes(await teacher.rpc("create_course", { p_id: course, p_title: "Electronics I", p_term: "2026" }), "course");
  code = yes(await teacher.get(`course_codes?course_id=eq.${course}`), "code")[0].code;
});

test("the catalogue: every table has row-level security, no function is open to visitors", () => {
  assert.equal(sql("select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public','private') and c.relkind in ('r','p') and not c.relrowsecurity"), "0");
  assert.equal(sql("select string_agg(p.oid::regprocedure::text, ', ') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','private') and has_function_privilege('anon', p.oid, 'execute')"), "");
  // a function that runs with the owner's rights looks names up nowhere but where it says
  assert.equal(sql("select string_agg(p.proname, ', ') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','private') and p.prosecdef and not coalesce(p.proconfig::text like '%search_path=%', false)"), "");
  const inner = sql("select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'execute')");
  assert.equal(inner, "course_of,hears,in_course,is_admin,marks,sees,session_role,teaches", "only the predicates of the policies");
  // writing goes through the functions, apart from one's own name and one's own saves
  const writes = sql("select string_agg(distinct table_name || ':' || privilege_type, ',' order by table_name || ':' || privilege_type) from information_schema.role_table_grants where grantee in ('anon','authenticated') and table_schema in ('public','private') and privilege_type <> 'SELECT'");
  assert.equal(writes, "saves:DELETE");
  assert.equal(sql("select string_agg(table_name || '.' || column_name, ',' order by column_name) from information_schema.column_privileges where grantee in ('anon','authenticated') and table_schema = 'public' and privilege_type = 'UPDATE'"), "profiles.name,profiles.student_no");
});

test("a visitor without an account reads and does nothing", async () => {
  for (const t of ["profiles", "user_roles", "role_log", "courses", "course_codes", "course_members", "saves", "lab_sessions", "session_members", "session_invites", "assignments", "assignment_drafts", "assignment_versions", "assignment_keys", "assignment_log", "submissions", "grades", "grade_log", "bench_state", "bench_ops", "bench_comments"]) no(await call("GET", `/rest/v1/${t}`), t);
  for (const f of ["list_staff", "export_my_data"]) no(await call("POST", `/rest/v1/rpc/${f}`, { body: {} }), f);
  no(await call("POST", "/rest/v1/rpc/join_course", { body: { p_code: code } }), "join");
});

test("nobody makes themselves an instructor", async () => {
  const sly = await person("Sly", "student", { role: "admin", app_role: "admin", is_admin: true });
  assert.deepEqual(yes(await sly.get("user_roles"), "own role"), [{ user_id: sly.id, role: "student" }], "what a sign-up says about itself counts for nothing");
  no(await sly.call("PATCH", `user_roles?user_id=eq.${sly.id}`, { role: "admin" }), "patch");
  no(await sly.call("POST", "user_roles", { user_id: sly.id, role: "admin" }), "insert");
  no(await sly.call("DELETE", `user_roles?user_id=eq.${sly.id}`), "delete");
  no(await sly.rpc("set_role", { p_user: sly.id, p_role: "admin" }), "set_role");
  no(await teacher.rpc("set_role", { p_user: sly.id, p_role: "instructor" }), "an instructor makes no instructors");
  no(await sly.rpc("create_course", { p_id: uuid(), p_title: "Mine" }), "create_course");
  for (const f of ["make_first_admin", "purge", "log_role"]) assert.equal((await sly.rpc(f, {})).status, 404, `${f} is not part of the API`);
  // the account's own fields cannot be used to climb either
  await call("PUT", "/auth/v1/user", { token: sly.token, body: { data: { role: "admin" } } });
  no(await sly.rpc("list_staff"), "after changing the account's data");
});

test("an administrator names instructors; every change is logged; nobody changes themselves", async () => {
  const p = await person("Newcomer");
  no(await teacher.rpc("find_person", { p_email: p.email }), "only the administrator looks people up");
  assert.equal(yes(await admin.rpc("find_person", { p_email: p.email.toUpperCase() }), "find")[0].id, p.id);
  yes(await admin.rpc("set_role", { p_user: p.id, p_role: "instructor", p_reason: "teaches from October" }), "set");
  yes(await p.rpc("create_course", { p_id: uuid(), p_title: "New" }), "works at once, without signing in again");
  yes(await admin.rpc("set_role", { p_user: p.id, p_role: "student" }), "back");
  no(await p.rpc("create_course", { p_id: uuid(), p_title: "Again" }), "gone at once");
  const log = yes(await p.get("role_log?scope=eq.app&order=id"), "own log");
  assert.deepEqual(log.map((x: any) => [x.actor, x.old_role, x.new_role, x.reason]), [[admin.id, "student", "instructor", "teaches from October"], [admin.id, "instructor", "student", ""]]);
  assert.equal(yes(await ali.get("role_log"), "others see nothing").length, 0);
  no(await ali.rpc("read_role_log"), "log");
  no(await admin.rpc("set_role", { p_user: admin.id, p_role: "student" }), "the administrator stays one until another changes it");
  assert.ok(yes(await admin.rpc("read_role_log"), "log").length >= 2);
});

test("an instructor who is one no longer loses the courses' data at once", async () => {
  const p = await person("Former", "instructor");
  const c = uuid();
  yes(await p.rpc("create_course", { p_id: c, p_title: "Old" }), "course");
  yes(await p.rpc("course_people", { p_course: c }), "people");
  yes(await admin.rpc("set_role", { p_user: p.id, p_role: "student" }), "demoted");
  no(await p.rpc("course_people", { p_course: c }), "people");
  assert.equal(yes(await p.get(`course_codes?course_id=eq.${c}`), "code").length, 0);
});

test("a course: joining by its code, and only its instructors see the people", async () => {
  const wrong = yes(await ali.rpc("join_course", { p_code: "AAAA-AAAA" }), "wrong code");
  assert.deepEqual(wrong, { ok: false, why: "unknown" });
  assert.equal(yes(await ali.get(`courses?id=eq.${course}`), "before joining").length, 0);
  const typed = `${code.slice(0, 4).toLowerCase()} - ${code.slice(4)}`;
  assert.equal(yes(await ali.rpc("join_course", { p_code: typed, p_grp: " A1 " }), "join").course, course);
  assert.equal(yes(await ali.rpc("join_course", { p_code: code, p_grp: "B" }), "twice").ok, true);
  yes(await sara.rpc("join_course", { p_code: code }), "join");
  assert.deepEqual(yes(await ali.get("course_members"), "a student sees only their own row").map((m: any) => [m.user_id, m.role, m.grp]), [[ali.id, "student", "A1"]]);
  assert.equal(yes(await ali.get("course_codes"), "not the code").length, 0);
  no(await ali.rpc("course_people", { p_course: course }), "not the people");
  no(await other.rpc("course_people", { p_course: course }), "an instructor of another course neither");
  assert.equal(yes(await other.get(`course_members?course_id=eq.${course}`), "other").length, 0);
  const people = yes(await teacher.rpc("course_people", { p_course: course }), "people");
  assert.deepEqual(people.map((x: any) => [x.name, x.role, x.grp]), [["Teacher", "instructor", ""], ["Sara", "student", ""], ["Ali", "student", "A1"]]);
  assert.equal(yes(await teacher.get("profiles"), "an instructor reads profiles only through the course").length, 1);
});

test("changing an identifier in a request reaches nobody else's data", async () => {
  no(await ali.call("POST", "course_members", { course_id: course, user_id: ali.id, role: "instructor" }), "insert as instructor");
  no(await ali.call("PATCH", `course_members?user_id=eq.${ali.id}`, { role: "instructor" }), "promote");
  no(await ali.rpc("set_group", { p_course: course, p_user: sara.id, p_grp: "X" }), "another student's group");
  yes(await ali.rpc("set_group", { p_course: course, p_user: ali.id, p_grp: "A2" }), "one's own group");
  no(await ali.rpc("leave_course", { p_course: course, p_user: sara.id }), "remove another");
  no(await ali.rpc("add_instructor", { p_course: course, p_email: ali.email }), "instructor of the course");
  for (const [f, a] of Object.entries({ set_course: { p_title: "x", p_term: "" }, close_course: { p_closed: true }, delete_course: { p_title: "Electronics I" }, set_course_code: { p_open: false } })) {
    no(await ali.rpc(f, { p_course: course, ...a }), `${f} by a student`);
    no(await other.rpc(f, { p_course: course, ...a }), `${f} by a stranger`);
    // the answer for a course that does not exist is the same: nothing is given away
    no(await other.rpc(f, { p_course: uuid(), ...a }), `${f} of no course`);
  }
  const mine = await ali.call("PATCH", `profiles?id=eq.${sara.id}`, { name: "Hacked" });
  assert.ok(mine.status === 200 && mine.body.length === 0, "no row of somebody else is changed");
  no(await ali.call("PATCH", `profiles?id=eq.${ali.id}`, { delete_requested_at: null }), "fields without a grant");
  yes(await ali.call("PATCH", `profiles?id=eq.${ali.id}`, { name: "علي", student_no: "2026-17" }), "one's own name");
  assert.equal((await ali.call("PATCH", `profiles?id=eq.${ali.id}`, { name: "x".repeat(81) })).status, 400, "limits hold in the database");
});

test("a second instructor, the last instructor, removing somebody", async () => {
  const a = await teacher.rpc("add_instructor", { p_course: course, p_email: sara.email });
  const b = await teacher.rpc("add_instructor", { p_course: course, p_email: "nobody@example.test" });
  assert.deepEqual([a.status, a.body.message, b.status, b.body.message], [400, "no_instructor", 400, "no_instructor"], "a student and an unknown address give the same answer");
  assert.equal((await teacher.rpc("leave_course", { p_course: course })).body.message, "last_instructor");
  yes(await teacher.rpc("add_instructor", { p_course: course, p_email: other.email }), "add");
  yes(await other.rpc("course_people", { p_course: course }), "sees the course now");
  yes(await other.rpc("leave_course", { p_course: course }), "leaves");
  const p = await person("Removed");
  yes(await p.rpc("join_course", { p_code: code }), "join");
  yes(await teacher.rpc("leave_course", { p_course: course, p_user: p.id }), "remove");
  assert.equal(yes(await p.get("courses"), "sees it no more").length, 0);
  assert.equal(yes(await p.rpc("join_course", { p_code: code }), "old code").why, "unknown", "the old code no longer opens the course");
  code = yes(await teacher.get(`course_codes?course_id=eq.${course}`), "code")[0].code;
});

test("a closed code, a finished course, and deleting it", async () => {
  const c = uuid();
  yes(await teacher.rpc("create_course", { p_id: c, p_title: "Short" }), "create");
  yes(await teacher.rpc("create_course", { p_id: c, p_title: "Short" }), "the same request again");
  assert.equal(sql(`select count(*) from course_members where course_id = '${c}'`), "1");
  no(await other.rpc("create_course", { p_id: c, p_title: "Take over" }), "the id of somebody else's course");
  const k = yes(await teacher.rpc("set_course_code", { p_course: c, p_open: false }), "close the code");
  assert.equal(yes(await sara.rpc("join_course", { p_code: k }), "join").why, "closed");
  const k2 = yes(await teacher.rpc("set_course_code", { p_course: c, p_open: true, p_renew: true }), "renew");
  assert.notEqual(k, k2);
  yes(await sara.rpc("join_course", { p_code: k2 }), "join");
  assert.equal((await teacher.rpc("delete_course", { p_course: c, p_title: "Short" })).body.message, "not_closed");
  yes(await teacher.rpc("close_course", { p_course: c, p_closed: true }), "finish");
  assert.equal(yes(await ali.rpc("join_course", { p_code: k2 }), "join").why, "closed");
  assert.equal((await teacher.rpc("delete_course", { p_course: c, p_title: "Shor" })).body.message, "title");
  yes(await teacher.rpc("delete_course", { p_course: c, p_title: "Short" }), "delete");
  assert.equal(sql(`select (select count(*) from courses where id = '${c}') + (select count(*) from course_members where course_id = '${c}') + (select count(*) from course_codes where course_id = '${c}')`), "0");
});

test("guessing codes is slowed down, and a right code does not help then", async () => {
  const p = await person("Guesser");
  for (let k = 0; k < 10; k++) assert.equal(yes(await p.rpc("join_course", { p_code: `BBBBBBB${"ABCDEFGHJK"[k]}` }), "guess").why, "unknown");
  assert.equal(yes(await p.rpc("join_course", { p_code: code }), "right code").why, "wait");
  assert.equal(yes(await p.rpc("join_session", { p_token: "x" }), "invitations count with them").why, "wait");
  sql(`update private.tries set at = at - interval '11 minutes' where user_id = '${p.id}'`);
  assert.equal(yes(await p.rpc("join_course", { p_code: code }), "later").ok, true);
});
