-- V2 Stage 6: an assignment may be worked on by a group at one shared bench.
--
-- The circuit is common; readings, answers, attempts and marks stay each student's own. Who was in the
-- group and how much each of them changed is written down here when a hand-in arrives, from the
-- database's own list of members and changes, never from what a page says.

alter table public.lab_sessions
  add column assignment_id uuid references public.assignments on delete set null,
  -- the version of its requirements the group works by
  add column assignment_n int,
  -- what a designed circuit is meant to do (src/design/record.ts): it stays as it was when the bench was made, so everybody checks against the same goal
  add column design jsonb check (design is null or (jsonb_typeof(design) = 'object' and pg_column_size(design) <= 20000));
create index on public.lab_sessions (assignment_id) where assignment_id is not null;
-- no reference: a hand-in never changes, also when the shared bench is deleted
alter table public.submissions
  add column session_id uuid,
  -- [{id, role, changes}] at that moment
  add column people jsonb;

-- ───────────────────────────── rules in one place

/** how many may work together; 1 = everybody alone */
create function private.group_max(a uuid, v int) returns int language sql stable security definer set search_path = '' as $$
  select coalesce((select least((spec ->> 'group')::int, private.keep('session_people')) from public.assignment_versions where assignment_id = a and n = v), 1)
$$;
create function private.student_of(a uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assignments x join public.course_members m on m.course_id = x.course_id where x.id = a and x.status <> 'draft' and m.user_id = auth.uid() and m.role = 'student')
$$;
/** the group the caller is in already for this assignment: one person, one group */
create function private.group_bench(a uuid, except_ uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select s.id from public.lab_sessions s join public.session_members m on m.session_id = s.id
    where s.assignment_id = a and s.ended_at is null and m.user_id = auth.uid() and s.id is distinct from except_ order by s.created_at limit 1
$$;
/** two requests of one person at once must not put them into two groups: the second waits for the first */
create function private.one_group(a uuid) returns void language sql volatile security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended(auth.uid()::text || a::text, 0))
$$;
/** the bench a hand-in belongs to, whatever the page says: the last one for this assignment where the caller is, or was and changed something */
create function private.group_of(a uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select s.id from public.lab_sessions s where s.assignment_id = a and (
      exists (select 1 from public.session_members m where m.session_id = s.id and m.user_id = auth.uid())
      or exists (select 1 from public.bench_ops o where o.session_id = s.id and o.actor = auth.uid() and o.kind <> 'start'))
    order by s.active_at desc limit 1
$$;
/** members, and those who changed something and left */
create function private.group_people(p_session uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_agg(jsonb_build_object('id', p.id, 'role', m.role, 'changes', (select count(*) from public.bench_ops o where o.session_id = p_session and o.actor = p.id and o.kind <> 'start')) order by m.role nulls last, m.joined_at)
    from (select user_id as id from public.session_members where session_id = p_session union select actor from public.bench_ops where session_id = p_session and actor is not null) p
    left join public.session_members m on m.session_id = p_session and m.user_id = p.id
$$;
create or replace function private.spec_ok(spec jsonb, key jsonb) returns void language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(spec) is distinct from 'object' or jsonb_typeof(spec -> 'tasks') is distinct from 'array' or jsonb_typeof(key) is distinct from 'object'
     or char_length(coalesce(spec ->> 'title', '')) > 160
     or (spec ? 'group' and (jsonb_typeof(spec -> 'group') <> 'number' or (spec ->> 'group')::numeric not in (1, 2, 3, 4, 5, 6))) or jsonb_array_length(spec -> 'tasks') > 30
     or exists (select 1 from jsonb_array_elements(spec -> 'tasks') t where jsonb_typeof(t -> 'id') is distinct from 'string' or jsonb_typeof(t -> 'points') is distinct from 'number' or (t ->> 'points')::numeric not between 0 and 1000)
     or (select count(distinct t ->> 'id') from jsonb_array_elements(spec -> 'tasks') t) <> jsonb_array_length(spec -> 'tasks') then
    perform private.invalid('bad_assignment');
  end if;
  if octet_length(spec::text) + octet_length(key::text) > private.keep('spec_bytes') then perform private.invalid('big'); end if;
end $$;

-- ───────────────────────────── the shared bench

drop function public.create_bench(uuid, text, uuid, text, uuid, jsonb);
/** a shared bench that begins with this circuit; the same id again changes nothing. With an assignment it is the bench of a group */
create function public.create_bench(p_id uuid, p_title text, p_course uuid, p_experiment text, p_client uuid, p_state jsonb, p_assignment uuid default null, p_design jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.assignments; other uuid;
begin
  if exists (select 1 from public.bench_ops where session_id = p_id) then
    perform private.must(private.session_role(p_id) = 'owner');
    return jsonb_build_object('ok', true);
  end if;
  if (select count(*) from public.lab_sessions where owner = auth.uid() and ended_at is null and id <> p_id) >= private.keep('sessions') then return jsonb_build_object('ok', false, 'why', 'many_benches'); end if;
  if not private.bench_op_ok(jsonb_build_object('id', p_id, 'client', p_client, 'base', 0, 'set', p_state)) then perform private.invalid('bad_change'); end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and btrim(name) <> '') then return jsonb_build_object('ok', false, 'why', 'name'); end if;
  if p_assignment is not null then
    select * into a from public.assignments where id = p_assignment;
    perform private.must(private.student_of(a.id));
    perform private.one_group(a.id);
    if a.status = 'closed' then return jsonb_build_object('ok', false, 'why', 'closed'); end if;
    if private.group_max(a.id, a.version) < 2 then return jsonb_build_object('ok', false, 'why', 'alone'); end if;
    other := private.group_bench(a.id, p_id);
    if other is not null then return jsonb_build_object('ok', false, 'why', 'in_group', 'session', other); end if;
    p_course := a.course_id;
  end if;
  perform public.create_session(p_id, p_title, p_course);
  insert into public.bench_ops (session_id, seq, id, actor, client, kind, set) values (p_id, 1, p_id, auth.uid(), p_client, 'start', p_state);
  insert into public.bench_state (session_id, k, v, seq, actor, client)
    select p_id, x ->> 0, nullif(x -> 1, 'null'), 1, auth.uid(), p_client from jsonb_array_elements(p_state) x on conflict do nothing;
  update public.lab_sessions set seq = 1, experiment = p_experiment, design = p_design, assignment_id = a.id, assignment_n = case when a.id is not null then a.version end where id = p_id;
  return jsonb_build_object('ok', true);
end $$;
create or replace function private.bench_news(s public.lab_sessions, p_seq int, p_rev int) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('seq', s.seq, 'rev', s.rev)
    || case
      when p_seq = s.seq then '{}'
      when p_seq between 1 and s.seq - 1 and s.seq - p_seq <= 200 and exists (select 1 from public.bench_ops where session_id = s.id and seq = p_seq + 1) then
        jsonb_build_object('ops', (select jsonb_agg(jsonb_build_object('seq', o.seq, 'id', o.id, 'by', o.actor, 'client', o.client, 'kind', o.kind, 'set', o.set) order by o.seq) from public.bench_ops o where o.session_id = s.id and o.seq > p_seq))
      else jsonb_build_object('state', coalesce((select jsonb_agg(jsonb_build_array(b.k, b.v, b.seq, b.actor, b.client) order by b.seq, b.k) from public.bench_state b where b.session_id = s.id and b.v is not null), '[]'))
    end
    || case when p_rev = s.rev then '{}' else jsonb_build_object(
      'title', s.title, 'course', s.course_id, 'experiment', s.experiment, 'assignment', s.assignment_id, 'assignment_n', s.assignment_n, 'design', s.design, 'topic', s.topic, 'ended_at', s.ended_at, 'role', private.session_role(s.id),
      'people', (select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', p.name, 'role', m.role) order by m.role, m.joined_at) from public.session_members m join public.profiles p on p.id = m.user_id where m.session_id = s.id),
      -- names of those who left stay with what they did, as long as their account exists
      'names', (select jsonb_object_agg(p.id, p.name) from public.profiles p where p.id in (select actor from public.bench_ops where session_id = s.id union select author from public.bench_comments where session_id = s.id)),
      'comments', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'by', c.author, 'at', c.at, 'about', c.about, 'body', c.body, 'reading', c.reading, 'done_at', c.done_at, 'done_by', c.done_by) order by c.at) from public.bench_comments c where c.session_id = s.id), '[]')
    ) end
$$;
create or replace function public.join_session(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i public.session_invites; s public.lab_sessions;
begin
  perform private.must(auth.uid() is not null);
  if private.too_many_tries() then return jsonb_build_object('ok', false, 'why', 'wait'); end if;
  select * into i from public.session_invites where hash = sha256(convert_to(coalesce(p_token, ''), 'utf8'));
  if i.id is null then
    insert into private.tries (user_id) values (auth.uid());
    return jsonb_build_object('ok', false, 'why', 'unknown');
  end if;
  -- held until the end of the transaction: the number of people stays right
  select * into s from public.lab_sessions where id = i.session_id for update;
  -- who is in already stays what they are: an old link gives nobody a role back
  if private.session_role(s.id) is not null then return jsonb_build_object('ok', true, 'session', s.id, 'role', private.session_role(s.id)); end if;
  if i.revoked_at is not null then return jsonb_build_object('ok', false, 'why', 'revoked'); end if;
  if i.expires_at <= now() then return jsonb_build_object('ok', false, 'why', 'expired'); end if;
  if s.ended_at is not null then return jsonb_build_object('ok', false, 'why', 'ended'); end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and btrim(name) <> '') then return jsonb_build_object('ok', false, 'why', 'name'); end if;
  if s.assignment_id is not null then
    if not private.student_of(s.assignment_id) then return jsonb_build_object('ok', false, 'why', 'course'); end if;
    perform private.one_group(s.assignment_id);
    if private.group_bench(s.assignment_id, s.id) is not null then return jsonb_build_object('ok', false, 'why', 'in_group'); end if;
    if (select count(*) from public.session_members where session_id = s.id) >= private.group_max(s.assignment_id, s.assignment_n) then return jsonb_build_object('ok', false, 'why', 'full'); end if;
  end if;
  if (select count(*) from public.session_members where session_id = s.id) >= private.keep('session_people') then return jsonb_build_object('ok', false, 'why', 'full'); end if;
  insert into public.session_members (session_id, user_id, role) values (s.id, auth.uid(), i.role);
  update public.session_invites set uses = uses + 1 where id = i.id;
  return jsonb_build_object('ok', true, 'session', s.id, 'role', i.role);
end $$;

-- ───────────────────────────── handing in and marking

/** the id comes from the device: sent again after a lost answer it is still one hand-in */
create or replace function public.submit_work(p_id uuid, p_assignment uuid, p_n int, p_data jsonb, p_device_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); a public.assignments; s public.submissions; k int; size int := octet_length(p_data::text);
begin
  perform private.must(me is not null);
  -- one person's hand-ins one after the other, so that the number of attempts holds
  perform pg_advisory_xact_lock(hashtextextended(me::text, 2));
  select * into s from public.submissions where id = p_id;
  select * into a from public.assignments where id = coalesce(s.assignment_id, p_assignment) for share;
  if s.id is not null then
    perform private.must(s.user_id = me);
    return jsonb_build_object('ok', true, 'id', s.id, 'attempt', s.attempt, 'sent_at', s.sent_at, 'late', private.late(s.sent_at, s.due_at, a.due_at), 'left', a.attempts - (select count(*) from public.submissions where assignment_id = a.id and user_id = me));
  end if;
  perform private.must(a.id is not null and a.status <> 'draft' and exists (select 1 from public.course_members where course_id = a.course_id and user_id = me and role = 'student'));
  if a.status = 'closed' or exists (select 1 from public.courses where id = a.course_id and closed_at is not null) then return jsonb_build_object('ok', false, 'why', 'closed'); end if;
  if not exists (select 1 from public.assignment_versions where assignment_id = a.id and n = p_n) then return jsonb_build_object('ok', false, 'why', 'version'); end if;
  if jsonb_typeof(p_data) is distinct from 'object' or jsonb_typeof(p_data -> 'save' -> 'snapshot') is distinct from 'object' then perform private.invalid('bad_work'); end if;
  if size > private.keep('work_bytes') then return jsonb_build_object('ok', false, 'why', 'big'); end if;
  select count(*) into k from public.submissions where assignment_id = a.id and user_id = me;
  if k >= coalesce(a.attempts, private.keep('attempts')) then return jsonb_build_object('ok', false, 'why', 'attempts'); end if;
  insert into public.submissions (id, assignment_id, n, user_id, attempt, data, bytes, due_at, device_at, session_id, people) values (p_id, a.id, p_n, me, k + 1, p_data, size, a.due_at, p_device_at, private.group_of(a.id), private.group_people(private.group_of(a.id))) returning * into s;
  insert into public.grades (submission_id) values (s.id);
  return jsonb_build_object('ok', true, 'id', s.id, 'attempt', s.attempt, 'sent_at', s.sent_at, 'late', private.late(s.sent_at, s.due_at, a.due_at), 'left', a.attempts - s.attempt);
end $$;
create or replace function public.my_work(p_course uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  perform private.must(private.in_course(p_course));
  return jsonb_build_object('now', now(), 'assignments', coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.id, 'title', a.title, 'status', a.status, 'version', a.version, 'due_at', a.due_at, 'attempts', a.attempts, 'results', a.results, 'points', v.points, 'group', private.group_max(a.id, a.version), 'bench', private.group_bench(a.id, null),
      'sent', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'n', s.n, 'attempt', s.attempt, 'sent_at', s.sent_at, 'late', private.late(s.sent_at, s.due_at, a.due_at), 'points', w.points,
          'marked', g.auto is not null, 'released_at', g.released_at) || case when g.released_at is not null then jsonb_build_object('final', g.final) else '{}' end order by s.attempt)
        from public.submissions s join public.grades g on g.submission_id = s.id join public.assignment_versions w on w.assignment_id = s.assignment_id and w.n = s.n where s.assignment_id = a.id and s.user_id = me), '[]')
    ) order by a.due_at nulls last, a.published_at)
    from public.assignments a join public.assignment_versions v on v.assignment_id = a.id and v.n = a.version where a.course_id = p_course and a.status <> 'draft'), '[]'));
end $$;
create or replace function public.my_result(p_submission uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.submissions; a public.assignments; g public.grades; v public.assignment_versions;
begin
  select * into s from public.submissions where id = p_submission and user_id = auth.uid();
  perform private.must(s.id is not null);
  select * into a from public.assignments where id = s.assignment_id;
  select * into g from public.grades where submission_id = s.id;
  select * into v from public.assignment_versions where assignment_id = s.assignment_id and n = s.n;
  return jsonb_build_object('id', s.id, 'assignment', a.id, 'course', a.course_id, 'n', s.n, 'spec', v.spec, 'data', s.data, 'attempt', s.attempt, 'sent_at', s.sent_at, 'late', private.late(s.sent_at, s.due_at, a.due_at), 'marked', g.auto is not null, 'released_at', g.released_at,
      'group', case when s.session_id is not null then coalesce(jsonb_array_length(s.people), 0) end)
    || case when g.released_at is not null or a.results = 'now' then jsonb_build_object('auto', g.auto) else '{}' end
    || case when g.released_at is not null then jsonb_build_object('manual', g.manual, 'comments', g.comments, 'feedback', g.feedback, 'accepted', g.accepted, 'final', g.final) else '{}' end;
end $$;
create or replace function public.course_board(p_course uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.must(private.teaches(p_course));
  return jsonb_build_object('now', now(),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', p.name, 'student_no', p.student_no, 'grp', m.grp, 'joined_at', m.joined_at) order by m.grp, p.name)
      from public.course_members m join public.profiles p on p.id = m.user_id where m.course_id = p_course and m.role = 'student'), '[]'),
    'assignments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'title', case when a.version = 0 then d.spec ->> 'title' else a.title end, 'status', a.status, 'version', a.version, 'due_at', a.due_at, 'attempts', a.attempts, 'results', a.results, 'created_at', a.created_at,
        'points', v.points, 'experiment', v.spec -> 'experiment', 'changed', a.version > 0 and (v.spec <> d.spec or k.key <> d.key),
        'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', t -> 'id', 'text', left(t ->> 'text', 200), 'kind', t -> 'kind', 'points', t -> 'points') order by o) from jsonb_array_elements(v.spec -> 'tasks') with ordinality x(t, o)), '[]')) order by a.created_at)
      from public.assignments a join public.assignment_drafts d on d.assignment_id = a.id left join public.assignment_versions v on v.assignment_id = a.id and v.n = a.version left join public.assignment_keys k on k.assignment_id = a.id and k.n = a.version where a.course_id = p_course), '[]'),
    'sent', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'assignment', s.assignment_id, 'n', s.n, 'user', s.user_id, 'attempt', s.attempt, 'sent_at', s.sent_at, 'late', private.late(s.sent_at, s.due_at, a.due_at), 'session', s.session_id,
        'points', v.points, 'marked', g.auto is not null, 'breaches', coalesce(jsonb_array_length(g.auto -> 'breaches'), 0), 'accepted', g.accepted, 'final', g.final, 'released_at', g.released_at,
        'marks', coalesce((select jsonb_object_agg(m ->> 'id', coalesce(g.manual -> (m ->> 'id'), m -> 'points')) from jsonb_array_elements(g.auto -> 'marks') m), g.manual)) order by s.sent_at)
      from public.submissions s join public.assignments a on a.id = s.assignment_id join public.grades g on g.submission_id = s.id join public.assignment_versions v on v.assignment_id = s.assignment_id and v.n = s.n where a.course_id = p_course), '[]'));
end $$;
create or replace function public.export_my_data() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  perform private.must(me is not null);
  return jsonb_build_object(
    'format', 'mosul-elab-account/1', 'exported_at', now(),
    'email', (select email from auth.users where id = me),
    'account_created_at', (select created_at from auth.users where id = me),
    'profile', (select to_jsonb(p) - 'id' from public.profiles p where id = me),
    'role', (select role from public.user_roles where user_id = me),
    'courses', coalesce((select jsonb_agg(jsonb_build_object('title', c.title, 'term', c.term, 'role', m.role, 'group', m.grp, 'joined_at', m.joined_at)) from public.course_members m join public.courses c on c.id = m.course_id where m.user_id = me), '[]'),
    'saves', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'format', s.format, 'created_at', s.created_at, 'updated_at', s.updated_at, 'data', s.data)) from public.saves s where owner = me), '[]'),
    'submissions', coalesce((select jsonb_agg(public.my_result(s.id) || jsonb_build_object('device_at', s.device_at)) from public.submissions s where s.user_id = me), '[]'),
    'assignments', coalesce((select jsonb_agg(jsonb_build_object('title', a.title, 'status', a.status, 'created_at', a.created_at, 'draft', d.spec, 'key', d.key)) from public.assignments a join public.assignment_drafts d on d.assignment_id = a.id where a.created_by = me), '[]'),
    'sessions', coalesce((select jsonb_agg(jsonb_build_object('title', s.title, 'role', m.role, 'joined_at', m.joined_at, 'ended_at', s.ended_at, 'assignment', (select a.title from public.assignments a where a.id = s.assignment_id),
      'bench', case when m.role = 'owner' then (select jsonb_object_agg(b.k, b.v) from public.bench_state b where b.session_id = s.id and b.v is not null) end,
      'my_changes', (select coalesce(jsonb_agg(jsonb_build_object('at', o.at, 'set', o.set) order by o.seq), '[]') from public.bench_ops o where o.session_id = s.id and o.actor = me)))
      from public.session_members m join public.lab_sessions s on s.id = m.session_id where m.user_id = me), '[]'),
    'comments', coalesce((select jsonb_agg(jsonb_build_object('session', s.title, 'at', c.at, 'about', c.about, 'body', c.body, 'reading', c.reading) order by c.at) from public.bench_comments c join public.lab_sessions s on s.id = c.session_id where c.author = me), '[]'),
    'role_changes', coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'scope', l.scope, 'old', l.old_role, 'new', l.new_role, 'reason', l.reason)) from public.role_log l where subject = me), '[]')
  );
end $$;

-- ───────────────────────────── access

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin(), private.in_course(uuid), private.teaches(uuid), private.session_role(uuid), private.course_of(uuid), private.sees(uuid), private.marks(uuid), private.hears(text) to authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.create_bench(uuid, text, uuid, text, uuid, jsonb, uuid, jsonb)
to authenticated;
