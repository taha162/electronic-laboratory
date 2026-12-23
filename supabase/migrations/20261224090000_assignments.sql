-- V2 Stage 4: assignments, their published versions, hand-ins, marks and the log of what changed.
--
-- Three things hold everywhere in this file:
--   * What was published and what was handed in never changes: a later edit makes a new version.
--   * Marks found by rules come only from the lab's server, which solves the circuit again. It shows a
--     key that is made here and kept in the server's settings; nobody signed in to the lab has it.
--   * Times are the database's own. What a device says about its clock is kept apart and called so.

create type public.assignment_status as enum ('draft', 'published', 'closed');
-- when a student sees what the rules found: at once, or with everything else when it is released
create type public.results_when as enum ('now', 'released');

create table public.assignments (
  id uuid primary key,
  course_id uuid not null references public.courses on delete cascade,
  status public.assignment_status not null default 'draft',
  title text not null default '' check (char_length(title) <= 160),
  -- the newest published version; 0 = never published
  version int not null default 0,
  due_at timestamptz,
  attempts int check (attempts between 1 and 50),
  results public.results_when not null default 'released',
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  published_at timestamptz
);
create index on public.assignments (course_id);

-- what the instructors of the course are still writing
create table public.assignment_drafts (
  assignment_id uuid primary key references public.assignments on delete cascade,
  spec jsonb not null check (jsonb_typeof(spec) = 'object'),
  -- reference circuits and notes for marking
  key jsonb not null default '{}' check (jsonb_typeof(key) = 'object'),
  revision int not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users on delete set null
);
create table public.assignment_versions (
  assignment_id uuid not null references public.assignments on delete cascade,
  n int not null,
  spec jsonb not null,
  points numeric not null,
  published_at timestamptz not null default now(),
  published_by uuid references auth.users on delete set null,
  primary key (assignment_id, n)
);
-- never shown to a student, so it is not a column of the table above
create table public.assignment_keys (
  assignment_id uuid not null,
  n int not null,
  key jsonb not null,
  primary key (assignment_id, n),
  foreign key (assignment_id, n) references public.assignment_versions on delete cascade
);
create table public.assignment_log (
  id bigint generated always as identity primary key,
  assignment_id uuid not null references public.assignments on delete cascade,
  at timestamptz not null default now(),
  actor uuid references auth.users on delete set null,
  what text not null check (what in ('published', 'due', 'attempts', 'results', 'closed', 'reopened', 'released')),
  old text,
  new text
);
create index on public.assignment_log (assignment_id);

create table public.submissions (
  id uuid primary key,
  assignment_id uuid not null,
  n int not null,
  user_id uuid not null references auth.users on delete cascade,
  attempt int not null,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  bytes int not null,
  sent_at timestamptz not null default now(),
  -- the deadline that stood when it arrived
  due_at timestamptz,
  -- what the device says about when the student pressed "hand in"; information only
  device_at timestamptz,
  foreign key (assignment_id, n) references public.assignment_versions on delete cascade,
  unique (assignment_id, user_id, attempt)
);
create index on public.submissions (user_id);

create table public.grades (
  submission_id uuid primary key references public.submissions on delete cascade,
  -- written by the lab's server: solver, circuit, marks with their reasons, what was not allowed
  auto jsonb,
  auto_at timestamptz,
  -- by a person: points by task, words by task, and for the whole
  manual jsonb not null default '{}',
  comments jsonb not null default '{}',
  feedback text not null default '' check (char_length(feedback) <= 8000),
  -- something was not allowed, and the instructor counts the marks all the same
  accepted boolean not null default false,
  -- null while something is still to be decided
  final numeric,
  released_at timestamptz,
  revision int not null default 0,
  updated_at timestamptz not null default now()
);
create table public.grade_log (
  id bigint generated always as identity primary key,
  submission_id uuid not null references public.submissions on delete cascade,
  at timestamptz not null default now(),
  -- null: the lab's server
  actor uuid references auth.users on delete set null,
  what text not null check (what in ('auto', 'points', 'accepted', 'feedback', 'released', 'withdrawn')),
  task text,
  old text,
  new text,
  reason text not null default '' check (char_length(reason) <= 500)
);
create index on public.grade_log (submission_id);

create table private.grader (
  one boolean primary key default true check (one),
  hash bytea not null,
  made_at timestamptz not null default now()
);

create function private.frozen() returns trigger language plpgsql set search_path = '' as $$
begin
  -- the account of who published it may go; nothing else may change
  if tg_table_name = 'assignment_versions' and to_jsonb(new) - 'published_by' = to_jsonb(old) - 'published_by' then return new; end if;
  raise exception 'frozen' using errcode = 'P0001';
end $$;
create trigger frozen before update on public.assignment_versions for each row execute function private.frozen();
create trigger frozen before update on public.assignment_keys for each row execute function private.frozen();
create trigger frozen before update on public.submissions for each row execute function private.frozen();

-- ───────────────────────────── rules in one place

create or replace function private.keep(what text) returns int language sql immutable set search_path = '' as $$
  select case what
    when 'deletion_days' then 7      -- between the request and the deletion of an account
    when 'course_months' then 12     -- after a course was finished
    when 'session_days' then 90      -- after a shared session was ended
    when 'saves' then 100            -- saved experiments of one person
    when 'save_bytes' then 524288    -- one of them
    when 'saves_bytes' then 8388608  -- all of them
    when 'course_people' then 300
    when 'session_people' then 6
    when 'tries' then 10             -- wrong codes within ten minutes
    when 'assignments' then 100      -- of one course
    when 'spec_bytes' then 1048576   -- one assignment with its circuits
    when 'work_bytes' then 1048576   -- one hand-in
    when 'attempts' then 50          -- of one student, where the instructor set no limit
  end
$$;

create function private.course_of(a uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select course_id from public.assignments where id = a
$$;
/** the course of an assignment a student may see: a member, and it is published */
create function private.sees(a uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assignments x where x.id = a and ((x.status <> 'draft' and private.in_course(x.course_id)) or private.teaches(x.course_id)))
$$;
create function private.marks(s uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select private.teaches(a.course_id) from public.submissions x join public.assignments a on a.id = x.assignment_id where x.id = s), false)
$$;
/** an extension helps those who were late; a deadline moved forward harms nobody who was in time */
create function private.late(sent timestamptz, then_due timestamptz, now_due timestamptz) returns boolean language sql immutable set search_path = '' as $$
  select then_due is not null and now_due is not null and sent > greatest(then_due, now_due)
$$;
create function private.points_of(spec jsonb) returns numeric language sql immutable set search_path = '' as $$
  select coalesce(sum((t ->> 'points')::numeric), 0) from jsonb_array_elements(spec -> 'tasks') t
$$;
/** the points of a hand-in: a person's word goes before the rules; null while a task waits for a person */
create function private.final_of(spec jsonb, g public.grades) returns numeric language sql immutable set search_path = '' as $$
  select case when bool_or(p is null) then null else sum(p) end from (
    select coalesce(
      (g.manual ->> (t ->> 'id'))::numeric,
      case
        when t ->> 'kind' in ('answer', 'review') or g.auto is null then null
        when jsonb_array_length(g.auto -> 'breaches') > 0 and not g.accepted then 0
        else (select (m ->> 'points')::numeric from jsonb_array_elements(g.auto -> 'marks') m where m ->> 'id' = t ->> 'id')
      end) as p
    from jsonb_array_elements(spec -> 'tasks') t) x
$$;
create function private.note(p_assignment uuid, p_what text, p_old text, p_new text) returns void language sql security definer set search_path = '' as $$
  insert into public.assignment_log (assignment_id, actor, what, old, new) values (p_assignment, auth.uid(), p_what, p_old, p_new)
$$;
create function private.spec_ok(spec jsonb, key jsonb) returns void language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(spec) is distinct from 'object' or jsonb_typeof(spec -> 'tasks') is distinct from 'array' or jsonb_typeof(key) is distinct from 'object'
     or char_length(coalesce(spec ->> 'title', '')) > 160 or jsonb_array_length(spec -> 'tasks') > 30
     or exists (select 1 from jsonb_array_elements(spec -> 'tasks') t where jsonb_typeof(t -> 'id') is distinct from 'string' or jsonb_typeof(t -> 'points') is distinct from 'number' or (t ->> 'points')::numeric not between 0 and 1000)
     or (select count(distinct t ->> 'id') from jsonb_array_elements(spec -> 'tasks') t) <> jsonb_array_length(spec -> 'tasks') then
    perform private.invalid('bad_assignment');
  end if;
  if octet_length(spec::text) + octet_length(key::text) > private.keep('spec_bytes') then perform private.invalid('big'); end if;
end $$;

-- ───────────────────────────── writing and publishing

/** p_base = the revision this page last saw (0 = new); two instructors do not overwrite each other */
create function public.put_draft(p_id uuid, p_course uuid, p_spec jsonb, p_key jsonb, p_base int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.assignments; d public.assignment_drafts;
begin
  perform private.must(private.teaches(p_course));
  perform private.spec_ok(p_spec, p_key);
  perform 1 from public.courses where id = p_course for update;
  select * into a from public.assignments where id = p_id;
  if a.id is null then
    if (select count(*) from public.assignments where course_id = p_course) >= private.keep('assignments') then return jsonb_build_object('ok', false, 'why', 'many'); end if;
    insert into public.assignments (id, course_id, title, created_by) values (p_id, p_course, btrim(coalesce(p_spec ->> 'title', '')), auth.uid());
    insert into public.assignment_drafts (assignment_id, spec, key, updated_by) values (p_id, p_spec, p_key, auth.uid());
    return jsonb_build_object('ok', true, 'revision', 1);
  end if;
  perform private.must(a.course_id = p_course);
  select * into d from public.assignment_drafts where assignment_id = p_id;
  if d.spec = p_spec and d.key = p_key then return jsonb_build_object('ok', true, 'revision', d.revision); end if;
  if d.revision <> p_base then return jsonb_build_object('ok', false, 'why', 'conflict', 'revision', d.revision); end if;
  update public.assignment_drafts set spec = p_spec, key = p_key, revision = revision + 1, updated_at = now(), updated_by = auth.uid() where assignment_id = p_id returning * into d;
  -- the students' list goes on showing the published title
  if a.version = 0 then update public.assignments set title = btrim(coalesce(p_spec ->> 'title', '')) where id = p_id; end if;
  return jsonb_build_object('ok', true, 'revision', d.revision);
end $$;

/** deadline, attempts, when results are shown; changes after publishing are written down */
create function private.set_terms(p_id uuid, p_due timestamptz, p_attempts int, p_results public.results_when) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.assignments;
begin
  if p_attempts is not null and p_attempts not between 1 and private.keep('attempts') then perform private.invalid('attempts'); end if;
  select * into a from public.assignments where id = p_id for update;
  if a.version > 0 then
    if a.due_at is distinct from p_due then perform private.note(p_id, 'due', a.due_at::text, p_due::text); end if;
    if a.attempts is distinct from p_attempts then perform private.note(p_id, 'attempts', a.attempts::text, p_attempts::text); end if;
    if a.results is distinct from p_results then perform private.note(p_id, 'results', a.results::text, p_results::text); end if;
  end if;
  update public.assignments set due_at = p_due, attempts = p_attempts, results = p_results where id = p_id;
end $$;
create function public.set_terms(p_id uuid, p_due timestamptz, p_attempts int, p_results public.results_when) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.must(private.teaches(private.course_of(p_id)));
  perform private.set_terms(p_id, p_due, p_attempts, p_results);
end $$;

/** the draft as it stands becomes the newest version; the same draft published twice stays one version */
create function public.publish_assignment(p_id uuid, p_base int, p_due timestamptz, p_attempts int, p_results public.results_when) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.assignments; d public.assignment_drafts;
begin
  perform private.must(private.teaches(private.course_of(p_id)));
  select * into a from public.assignments where id = p_id for update;
  if exists (select 1 from public.courses where id = a.course_id and closed_at is not null) then perform private.invalid('closed'); end if;
  select * into d from public.assignment_drafts where assignment_id = p_id;
  if d.revision <> p_base then return jsonb_build_object('ok', false, 'why', 'conflict', 'revision', d.revision); end if;
  if btrim(coalesce(d.spec ->> 'title', '')) = '' or private.points_of(d.spec) <= 0 then perform private.invalid('not_ready'); end if;
  perform private.set_terms(p_id, p_due, p_attempts, p_results);
  if a.version = 0 or not exists (select 1 from public.assignment_versions v join public.assignment_keys k using (assignment_id, n) where v.assignment_id = p_id and v.n = a.version and v.spec = d.spec and k.key = d.key) then
    a.version := a.version + 1;
    insert into public.assignment_versions (assignment_id, n, spec, points, published_by) values (p_id, a.version, d.spec, private.points_of(d.spec), auth.uid());
    insert into public.assignment_keys (assignment_id, n, key) values (p_id, a.version, d.key);
    perform private.note(p_id, 'published', nullif(a.version - 1, 0)::text, a.version::text);
  end if;
  if a.status = 'closed' then perform private.note(p_id, 'reopened', null, null); end if;
  update public.assignments set status = 'published', version = a.version, title = btrim(d.spec ->> 'title'), published_at = coalesce(published_at, now()) where id = p_id;
  return jsonb_build_object('ok', true, 'version', a.version);
end $$;

create function public.close_assignment(p_id uuid, p_closed boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.assignments;
begin
  perform private.must(private.teaches(private.course_of(p_id)));
  select * into a from public.assignments where id = p_id for update;
  if a.version = 0 then perform private.invalid('not_published'); end if;
  if (a.status = 'closed') = p_closed then return; end if;
  update public.assignments set status = case when p_closed then 'closed' else 'published' end::public.assignment_status where id = p_id;
  perform private.note(p_id, case when p_closed then 'closed' else 'reopened' end, null, null);
end $$;

/** only what was never published: hand-ins and marks go with the course, not by one key */
create function public.delete_draft(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.must(private.teaches(private.course_of(p_id)));
  delete from public.assignments where id = p_id and version = 0;
  if not found then perform private.invalid('published'); end if;
end $$;

-- ───────────────────────────── handing in

/** the id comes from the device: sent again after a lost answer it is still one hand-in */
create function public.submit_work(p_id uuid, p_assignment uuid, p_n int, p_data jsonb, p_device_at timestamptz default null) returns jsonb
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
  insert into public.submissions (id, assignment_id, n, user_id, attempt, data, bytes, due_at, device_at) values (p_id, a.id, p_n, me, k + 1, p_data, size, a.due_at, p_device_at) returning * into s;
  insert into public.grades (submission_id) values (s.id);
  return jsonb_build_object('ok', true, 'id', s.id, 'attempt', s.attempt, 'sent_at', s.sent_at, 'late', private.late(s.sent_at, s.due_at, a.due_at), 'left', a.attempts - s.attempt);
end $$;

/** everything a student sees of the assignments of a course: what is asked for, what was handed in, and as much of the marks as is shown yet */
create function public.my_work(p_course uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  perform private.must(private.in_course(p_course));
  return jsonb_build_object('now', now(), 'assignments', coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.id, 'title', a.title, 'status', a.status, 'version', a.version, 'due_at', a.due_at, 'attempts', a.attempts, 'results', a.results, 'points', v.points,
      'sent', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'n', s.n, 'attempt', s.attempt, 'sent_at', s.sent_at, 'late', private.late(s.sent_at, s.due_at, a.due_at), 'points', w.points,
          'marked', g.auto is not null, 'released_at', g.released_at) || case when g.released_at is not null then jsonb_build_object('final', g.final) else '{}' end order by s.attempt)
        from public.submissions s join public.grades g on g.submission_id = s.id join public.assignment_versions w on w.assignment_id = s.assignment_id and w.n = s.n where s.assignment_id = a.id and s.user_id = me), '[]')
    ) order by a.due_at nulls last, a.published_at)
    from public.assignments a join public.assignment_versions v on v.assignment_id = a.id and v.n = a.version where a.course_id = p_course and a.status <> 'draft'), '[]'));
end $$;

/** one hand-in of one's own with its marks, as far as they are shown */
create function public.my_result(p_submission uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.submissions; a public.assignments; g public.grades; v public.assignment_versions;
begin
  select * into s from public.submissions where id = p_submission and user_id = auth.uid();
  perform private.must(s.id is not null);
  select * into a from public.assignments where id = s.assignment_id;
  select * into g from public.grades where submission_id = s.id;
  select * into v from public.assignment_versions where assignment_id = s.assignment_id and n = s.n;
  return jsonb_build_object('id', s.id, 'assignment', a.id, 'course', a.course_id, 'n', s.n, 'spec', v.spec, 'data', s.data, 'attempt', s.attempt, 'sent_at', s.sent_at, 'late', private.late(s.sent_at, s.due_at, a.due_at), 'marked', g.auto is not null, 'released_at', g.released_at)
    || case when g.released_at is not null or a.results = 'now' then jsonb_build_object('auto', g.auto) else '{}' end
    || case when g.released_at is not null then jsonb_build_object('manual', g.manual, 'comments', g.comments, 'feedback', g.feedback, 'accepted', g.accepted, 'final', g.final) else '{}' end;
end $$;

-- ───────────────────────────── the marks found by rules: only the lab's server

/** run once on the server, see docs/BACKEND.md; run again, the old key is worth nothing */
create function private.new_grader_key() returns text language plpgsql security definer set search_path = '' as $$
declare k text := 'grader_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into private.grader (hash) values (sha256(convert_to(k, 'utf8'))) on conflict (one) do update set hash = excluded.hash, made_at = now();
  return k;
end $$;
create function private.is_grader(k text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.grader where hash = sha256(convert_to(coalesce(k, ''), 'utf8')))
$$;
/** the server asks in the name of the person whose page called it: the student for their own, once; an instructor as often as wanted */
create function public.grade_take(p_key text, p_submission uuid, p_again boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.submissions;
begin
  perform private.must(private.is_grader(p_key));
  select * into s from public.submissions where id = p_submission;
  perform private.must(private.marks(p_submission) or (s.user_id = auth.uid() and not p_again));
  if not p_again and exists (select 1 from public.grades where submission_id = s.id and auto is not null) then return jsonb_build_object('done', true); end if;
  return jsonb_build_object('spec', (select spec from public.assignment_versions where assignment_id = s.assignment_id and n = s.n), 'key', (select key from public.assignment_keys where assignment_id = s.assignment_id and n = s.n), 'data', s.data);
end $$;
create function public.grade_put(p_key text, p_submission uuid, p_result jsonb, p_again boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.submissions; g public.grades; f numeric; sp jsonb;
begin
  perform private.must(private.is_grader(p_key));
  select * into s from public.submissions where id = p_submission;
  perform private.must(private.marks(p_submission) or (s.user_id = auth.uid() and not p_again));
  if jsonb_typeof(p_result -> 'marks') is distinct from 'array' or jsonb_typeof(p_result -> 'breaches') is distinct from 'array' then perform private.invalid('bad_result'); end if;
  select * into g from public.grades where submission_id = s.id for update;
  if g.auto is not null and not p_again then return; end if;
  f := g.final;
  select spec into sp from public.assignment_versions where assignment_id = s.assignment_id and n = s.n;
  g.auto := p_result;
  g.final := private.final_of(sp, g);
  update public.grades set auto = g.auto, auto_at = now(), final = g.final, revision = revision + 1, updated_at = now() where submission_id = s.id;
  insert into public.grade_log (submission_id, actor, what, old, new) values (s.id, case when p_again then auth.uid() end, 'auto', f::text, g.final::text);
end $$;

-- ───────────────────────────── the marks given by a person

/** p_manual, p_comments: by task; a task that is left out goes back to the rules */
create function public.set_marks(p_submission uuid, p_manual jsonb, p_comments jsonb, p_feedback text, p_accepted boolean, p_reason text, p_base int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.grades; x public.grades; sp jsonb; t record; moved boolean := false;
begin
  perform private.must(private.marks(p_submission));
  select v.spec into sp from public.submissions s join public.assignment_versions v on v.assignment_id = s.assignment_id and v.n = s.n where s.id = p_submission;
  if jsonb_typeof(p_manual) is distinct from 'object' or jsonb_typeof(p_comments) is distinct from 'object' or p_accepted is null or char_length(coalesce(p_feedback, '')) > 8000 or octet_length(p_comments::text) > 60000 then perform private.invalid('bad_marks'); end if;
  for t in select e.key, e.value, (select (q ->> 'points')::numeric from jsonb_array_elements(sp -> 'tasks') q where q ->> 'id' = e.key) as top from jsonb_each(p_manual) e loop
    if t.top is null or jsonb_typeof(t.value) <> 'number' or (t.value #>> '{}')::numeric not between 0 and t.top then perform private.invalid('bad_marks'); end if;
  end loop;
  select * into g from public.grades where submission_id = p_submission for update;
  if g.revision <> p_base then return jsonb_build_object('ok', false, 'why', 'conflict', 'revision', g.revision); end if;
  x := g;
  x.manual := p_manual; x.comments := p_comments; x.feedback := coalesce(p_feedback, ''); x.accepted := p_accepted;
  x.final := private.final_of(sp, x);
  moved := x.final is distinct from g.final;
  -- the student has seen the mark: a change needs a reason they can be told
  if g.released_at is not null and moved and btrim(coalesce(p_reason, '')) = '' then return jsonb_build_object('ok', false, 'why', 'reason'); end if;
  if g.released_at is not null and x.final is null then return jsonb_build_object('ok', false, 'why', 'unfinished'); end if;
  insert into public.grade_log (submission_id, actor, what, task, old, new, reason)
    select p_submission, auth.uid(), 'points', k, g.manual ->> k, x.manual ->> k, left(coalesce(p_reason, ''), 500)
    from (select jsonb_object_keys(g.manual || x.manual) k) u where (g.manual ->> k) is distinct from (x.manual ->> k);
  if g.accepted <> x.accepted then insert into public.grade_log (submission_id, actor, what, old, new, reason) values (p_submission, auth.uid(), 'accepted', g.accepted::text, x.accepted::text, left(coalesce(p_reason, ''), 500)); end if;
  if g.released_at is not null and (g.feedback, g.comments) is distinct from (x.feedback, x.comments) then insert into public.grade_log (submission_id, actor, what, reason) values (p_submission, auth.uid(), 'feedback', left(coalesce(p_reason, ''), 500)); end if;
  update public.grades set manual = x.manual, comments = x.comments, feedback = x.feedback, accepted = x.accepted, final = x.final, revision = revision + 1, updated_at = now() where submission_id = p_submission returning revision into x.revision;
  return jsonb_build_object('ok', true, 'revision', x.revision, 'final', x.final);
end $$;

/** shows the marks to the students: of one hand-in, or of all that are finished; or takes one back */
create function public.release_marks(p_assignment uuid, p_submission uuid default null, p_yes boolean default true) returns int
language plpgsql security definer set search_path = '' as $$
declare k int;
begin
  perform private.must(private.teaches(private.course_of(p_assignment)));
  if not p_yes and p_submission is null then perform private.invalid('bad_marks'); end if;
  with done as (
    update public.grades g set released_at = case when p_yes then now() end, revision = revision + 1, updated_at = now()
      from public.submissions s where s.id = g.submission_id and s.assignment_id = p_assignment and (p_submission is null or s.id = p_submission)
        and (g.released_at is null) = p_yes and (g.final is not null or not p_yes)
      returning g.submission_id, g.final)
  , said as (insert into public.grade_log (submission_id, actor, what, new) select submission_id, auth.uid(), case when p_yes then 'released' else 'withdrawn' end, final::text from done returning 1)
  select count(*) into k from said;
  if k > 0 and p_submission is null then perform private.note(p_assignment, 'released', null, k::text); end if;
  return k;
end $$;

/** the rows the instructor's overview is worked out from: people, assignments and hand-ins, without their contents */
create function public.course_board(p_course uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.must(private.teaches(p_course));
  return jsonb_build_object('now', now(),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', p.name, 'student_no', p.student_no, 'grp', m.grp, 'joined_at', m.joined_at) order by m.grp, p.name)
      from public.course_members m join public.profiles p on p.id = m.user_id where m.course_id = p_course and m.role = 'student'), '[]'),
    'assignments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'title', case when a.version = 0 then d.spec ->> 'title' else a.title end, 'status', a.status, 'version', a.version, 'due_at', a.due_at, 'attempts', a.attempts, 'results', a.results, 'created_at', a.created_at,
        'points', v.points, 'experiment', v.spec -> 'experiment', 'changed', a.version > 0 and (v.spec <> d.spec or k.key <> d.key),
        'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', t -> 'id', 'text', left(t ->> 'text', 200), 'kind', t -> 'kind', 'points', t -> 'points') order by o) from jsonb_array_elements(v.spec -> 'tasks') with ordinality x(t, o)), '[]')) order by a.created_at)
      from public.assignments a join public.assignment_drafts d on d.assignment_id = a.id left join public.assignment_versions v on v.assignment_id = a.id and v.n = a.version left join public.assignment_keys k on k.assignment_id = a.id and k.n = a.version where a.course_id = p_course), '[]'),
    'sent', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'assignment', s.assignment_id, 'n', s.n, 'user', s.user_id, 'attempt', s.attempt, 'sent_at', s.sent_at, 'late', private.late(s.sent_at, s.due_at, a.due_at),
        'points', v.points, 'marked', g.auto is not null, 'breaches', coalesce(jsonb_array_length(g.auto -> 'breaches'), 0), 'accepted', g.accepted, 'final', g.final, 'released_at', g.released_at,
        'marks', coalesce((select jsonb_object_agg(m ->> 'id', coalesce(g.manual -> (m ->> 'id'), m -> 'points')) from jsonb_array_elements(g.auto -> 'marks') m), g.manual)) order by s.sent_at)
      from public.submissions s join public.assignments a on a.id = s.assignment_id join public.grades g on g.submission_id = s.id join public.assignment_versions v on v.assignment_id = s.assignment_id and v.n = s.n where a.course_id = p_course), '[]'));
end $$;

-- ───────────────────────────── one's own data: hand-ins and marks go out with the rest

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
    'sessions', coalesce((select jsonb_agg(jsonb_build_object('title', s.title, 'role', m.role, 'joined_at', m.joined_at, 'ended_at', s.ended_at)) from public.session_members m join public.lab_sessions s on s.id = m.session_id where m.user_id = me), '[]'),
    'role_changes', coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'scope', l.scope, 'old', l.old_role, 'new', l.new_role, 'reason', l.reason)) from public.role_log l where subject = me), '[]')
  );
end $$;

-- ───────────────────────────── access

alter table public.assignments enable row level security;
alter table public.assignment_drafts enable row level security;
alter table public.assignment_versions enable row level security;
alter table public.assignment_keys enable row level security;
alter table public.assignment_log enable row level security;
alter table public.submissions enable row level security;
alter table public.grades enable row level security;
alter table public.grade_log enable row level security;
alter table private.grader enable row level security;

revoke all on public.assignments, public.assignment_drafts, public.assignment_versions, public.assignment_keys, public.assignment_log, public.submissions, public.grades, public.grade_log from public, anon, authenticated;
revoke all on private.grader from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin(), private.in_course(uuid), private.teaches(uuid), private.session_role(uuid), private.course_of(uuid), private.sees(uuid), private.marks(uuid) to authenticated;

grant select on public.assignments, public.assignment_drafts, public.assignment_versions, public.assignment_keys, public.assignment_log, public.submissions, public.grades, public.grade_log to authenticated;
create policy seen on public.assignments for select to authenticated using ((status <> 'draft' and private.in_course(course_id)) or private.teaches(course_id));
create policy instructors on public.assignment_drafts for select to authenticated using (private.teaches(private.course_of(assignment_id)));
create policy seen on public.assignment_versions for select to authenticated using (private.sees(assignment_id));
create policy instructors on public.assignment_keys for select to authenticated using (private.teaches(private.course_of(assignment_id)));
create policy instructors on public.assignment_log for select to authenticated using (private.teaches(private.course_of(assignment_id)));
create policy own_or_instructor on public.submissions for select to authenticated using (user_id = (select auth.uid()) or private.teaches(private.course_of(assignment_id)));
create policy instructors on public.grades for select to authenticated using (private.marks(submission_id));
create policy instructors on public.grade_log for select to authenticated using (private.marks(submission_id));

revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.put_draft(uuid, uuid, jsonb, jsonb, int), public.set_terms(uuid, timestamptz, int, public.results_when), public.publish_assignment(uuid, int, timestamptz, int, public.results_when), public.close_assignment(uuid, boolean), public.delete_draft(uuid),
  public.submit_work(uuid, uuid, int, jsonb, timestamptz), public.my_work(uuid), public.my_result(uuid),
  public.grade_take(text, uuid, boolean), public.grade_put(text, uuid, jsonb, boolean),
  public.set_marks(uuid, jsonb, jsonb, text, boolean, text, int), public.release_marks(uuid, uuid, boolean), public.course_board(uuid),
  public.export_my_data()
to authenticated;
