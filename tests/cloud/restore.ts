/** the two halves of tests/cloud/restore.sh: a state is made and written down; later it must be there again */
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { API, KEY, PASSWORD, asPerson, person, sql, uuid } from "./lib";

const [half, file] = process.argv.slice(2);
const TABLES = sql("select string_agg(tablename, ' ' order by tablename) from pg_tables where schemaname = 'public'").split(" ");
/** a fingerprint of every table */
const prints = () => Object.fromEntries([...TABLES.map((t) => `public.${t}`), "auth.users", "auth.identities"].map((t) => [t, sql(`select count(*) || ' ' || coalesce(md5(string_agg(x::text, '|' order by x::text)), '') from ${t} x`)]));

async function main() {
  if (half === "before") {
    const [prof, ali] = [await person("Prof", "instructor"), await person("Ali")];
    sql(`update profiles set name = 'علي' where id = '${ali.id}'`);
    const course = uuid(),
      save = uuid();
    await prof.rpc("create_course", { p_id: course, p_title: "إلكترونيات", p_term: "2026" });
    const code = sql(`select code from course_codes where course_id = '${course}'`);
    await ali.rpc("join_course", { p_code: code, p_grp: "A1" });
    await ali.rpc("put_save", { p_id: save, p_name: "دائرة", p_experiment: null, p_format: 3, p_data: { id: "x", text: "a\tb\\n\"c\" 'd' Ω" }, p_base: 0 });
    // an assignment, handed in, marked and released; edited since, so that there are two versions
    const task = uuid(),
      work = uuid();
    const spec = { title: "مقسّم الجهد", tasks: [{ id: "a", kind: "answer", text: "لماذا؟", points: 10 }] };
    const ok = (r: { status: number; body: any }) => assert.ok(r.status < 300 && r.body?.ok !== false, JSON.stringify(r));
    ok(await prof.rpc("put_draft", { p_id: task, p_course: course, p_spec: spec, p_key: { wiring: {}, notes: { a: "سري" } }, p_base: 0 }));
    ok(await prof.rpc("publish_assignment", { p_id: task, p_base: 1, p_due: "2030-01-01T00:00:00Z", p_attempts: 2, p_results: "released" }));
    ok(await ali.rpc("submit_work", { p_id: work, p_assignment: task, p_n: 1, p_data: { save: { snapshot: {} }, answers: { a: "لأن\n8 V" } } }));
    ok(await prof.rpc("set_marks", { p_submission: work, p_manual: { a: 7.5 }, p_comments: { a: "جيد" }, p_feedback: "", p_accepted: false, p_reason: "", p_base: 0 }));
    ok(await prof.rpc("release_marks", { p_assignment: task }));
    ok(await prof.rpc("put_draft", { p_id: task, p_course: course, p_spec: { ...spec, title: "2" }, p_key: {}, p_base: 1 }));
    ok(await prof.rpc("publish_assignment", { p_id: task, p_base: 2, p_due: null, p_attempts: 2, p_results: "released" }));
    writeFileSync(file, JSON.stringify({ prof: prof.email, ali: ali.email, course, save, code, work, result: (await ali.rpc("my_result", { p_submission: work })).body, prints: prints(), data: (await ali.get(`saves?select=*&id=eq.${save}`)).body }));
    return console.log("made: an instructor, a student, a course, saved work, a marked hand-in");
  }
  const s = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual(prints(), s.prints);
  console.log("PASS every row of every table is as it was");
  const signIn = async (email: string) => {
    const b = await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email, password: PASSWORD }) })).json();
    assert.ok(b.access_token, JSON.stringify(b));
    return asPerson({ id: b.user.id, email, name: "", token: b.access_token, refresh: b.refresh_token });
  };
  const [prof, ali] = [await signIn(s.prof), await signIn(s.ali)];
  assert.deepEqual((await ali.get(`saves?select=*&id=eq.${s.save}`)).body, s.data);
  assert.deepEqual((await prof.get(`saves?select=id&id=eq.${s.save}`)).body, []);
  assert.deepEqual((await ali.rpc("my_result", { p_submission: s.work })).body, s.result);
  assert.equal(s.result.final, 7.5);
  assert.equal((await ali.get("assignment_keys")).body.length, 0);
  assert.throws(() => sql("update submissions set data = '{}'"), /frozen/);
  assert.equal((await prof.rpc("course_people", { p_course: s.course })).body.length, 2);
  assert.equal((await ali.rpc("course_people", { p_course: s.course })).status, 403);
  console.log("PASS people sign in with their passwords, see their own and nothing more");
  const neu = await person("New");
  assert.equal((await neu.rpc("join_course", { p_code: s.code, p_grp: "" })).body.ok, true);
  await prof.rpc("set_group", { p_course: s.course, p_user: neu.id, p_grp: "B" });
  sql(`select private.make_first_admin('${s.prof}')`);
  console.log("PASS new accounts, joining and the log of roles go on after it");
}
void main().catch((e) => (console.error("FAIL", e), process.exit(1)));
