-- V2 Stage 5: the shared bench. Who is a member, and the invitations, stand in the first migration.
--
--   * The server keeps the ordered list of changes. A change is a few keys of the bench with their new
--     values, an id made on the device, and the number of the last change its author had seen.
--   * A change is taken whole or not at all. It is refused when somebody else changed one of its keys
--     since then, or the board under it. Changes to different keys merge.
--   * What travels over the live connection is only "there is something new". The content is always
--     fetched, and membership is checked at every fetch.

alter table public.lab_sessions
  add column experiment text check (experiment ~ '^[a-z0-9]{1,20}$'),
  -- number of the last change
  add column seq int not null default 0,
  -- number of the last change of anything else: people, title, comments
  add column rev int not null default 1,
  add column active_at timestamptz not null default now(),
  -- name of the live channel; renewed when somebody leaves, so that they hear nothing more
  add column topic uuid not null unique default gen_random_uuid();

/** the bench as it is, key by key; a removed thing keeps its row with v = null, so that a late change to it is noticed */
create table public.bench_state (
  session_id uuid not null references public.lab_sessions on delete cascade,
  k text not null,
  v jsonb,
  seq int not null,
  actor uuid references auth.users on delete set null,
  -- one open page of one person: its own earlier changes are no conflict for it
  client uuid not null,
  primary key (session_id, k)
);
/** every change, in order: the history of the circuit and the log of who did what */
create table public.bench_ops (
  session_id uuid not null references public.lab_sessions on delete cascade,
  seq int not null,
  id uuid not null,
  actor uuid references auth.users on delete set null,
  client uuid not null,
  at timestamptz not null default now(),
  kind text not null default 'edit' check (kind in ('start', 'edit', 'undo')),
  set jsonb not null,
  primary key (session_id, seq),
  unique (session_id, id)
);
create index on public.bench_ops (actor);
create table public.bench_comments (
  id uuid primary key,
  session_id uuid not null references public.lab_sessions on delete cascade,
  author uuid references auth.users on delete set null,
  at timestamptz not null default now(),
  -- the thing it is about, as a key of the bench or the name of a part of the board; null = the whole
  about text check (about ~ '^[A-Za-z0-9_.:/-]{1,90}$'),
  body text not null check (char_length(body) between 1 and 2000),
  -- a reading as its author's page showed it, with the version of the circuit it belongs to
  reading jsonb check (octet_length(reading::text) <= 400),
  done_at timestamptz,
  done_by uuid references auth.users on delete set null
);
create index on public.bench_comments (session_id, at);
create index on public.bench_comments (author);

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
    when 'idle_days' then 365        -- a shared bench nobody touched is ended
    when 'sessions' then 50          -- shared benches of one owner that are not ended
    when 'bench_keys' then 3000      -- things on one shared bench, removed ones included
    when 'bench_ops' then 3000       -- changes that stay in the log
    when 'comments' then 500         -- of one shared bench
  end
$$;

-- ───────────────────────────── helpers

/** a key the lab knows, and a value of its kind: the meaning is checked by the pages that draw it */
create function private.bench_pair_ok(k text, v jsonb) returns boolean language sql immutable set search_path = '' as $$
  select k ~ '^(module|power|mode|dmm|dmm2|(wire|part|lead|knob|scope|damaged|fuse)/[A-Za-z0-9_.:-]{1,64})$'
    and octet_length(v::text) <= 4096
    and case
      when jsonb_typeof(v) = 'null' then k !~ '^(module|power|mode|dmm|dmm2|knob/.*|scope/.*)$'
      when k ~ '^(wire|part)/' then jsonb_typeof(v) = 'object'
      when k ~ '^(module|mode|dmm|dmm2|lead/.*)$' then jsonb_typeof(v) = 'string'
      when k ~ '^knob/' then jsonb_typeof(v) = 'number'
      when k ~ '^(power|damaged/.*|fuse/.*)$' then jsonb_typeof(v) = 'boolean'
      else jsonb_typeof(v) in ('number', 'string', 'boolean')
    end
$$;
create function private.bench_op_ok(op jsonb) returns boolean language plpgsql immutable set search_path = '' as $$
declare x jsonb;
begin
  if jsonb_typeof(op) is distinct from 'object' or jsonb_typeof(op -> 'set') is distinct from 'array' or jsonb_typeof(op -> 'base') is distinct from 'number'
     or coalesce(op ->> 'id', '') !~ '^[0-9a-f-]{36}$' or coalesce(op ->> 'client', '') !~ '^[0-9a-f-]{36}$'
     or jsonb_array_length(op -> 'set') not between 1 and 1000 or octet_length(op::text) > 262144 then return false; end if;
  for x in select value from jsonb_array_elements(op -> 'set') loop
    if jsonb_typeof(x) <> 'array' or jsonb_array_length(x) <> 2 or jsonb_typeof(x -> 0) <> 'string' or not private.bench_pair_ok(x ->> 0, x -> 1) then return false; end if;
  end loop;
  return true;
end $$;
/** tells the open pages that there is something new, not what */
create function private.bench_ring(s public.lab_sessions) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(jsonb_build_object('seq', s.seq, 'rev', s.rev), 'new', 'bench:' || s.topic, true);
exception when others then
  -- the pages also ask by themselves; a change is never lost because nobody could be told
  null;
end $$;
/** people, title or comments changed */
create function private.bench_touch(p_session uuid, p_topic boolean default false) returns void language plpgsql security definer set search_path = '' as $$
declare s public.lab_sessions; old public.lab_sessions;
begin
  select * into old from public.lab_sessions where id = p_session for update;
  if not found then return; end if;
  update public.lab_sessions set rev = rev + 1, topic = case when p_topic then gen_random_uuid() else topic end where id = p_session returning * into s;
  -- on the channel they are still listening to
  s.topic := old.topic;
  perform private.bench_ring(s);
end $$;
create function private.on_session_member() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.bench_touch(coalesce(new.session_id, old.session_id), tg_op = 'DELETE');
  return null;
end $$;
create trigger ring after insert or update or delete on public.session_members for each row execute function private.on_session_member();
/** the caller may listen to this channel and show that they are there */
create function private.hears(p_topic text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.lab_sessions s join public.session_members m on m.session_id = s.id
    where p_topic = 'bench:' || s.topic and s.ended_at is null and m.user_id = auth.uid())
$$;

-- ───────────────────────────── making, reading, changing

/** a shared bench that begins with this circuit; the same id again changes nothing */
create function public.create_bench(p_id uuid, p_title text, p_course uuid, p_experiment text, p_client uuid, p_state jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.bench_ops where session_id = p_id) then
    perform private.must(private.session_role(p_id) = 'owner');
    return jsonb_build_object('ok', true);
  end if;
  if (select count(*) from public.lab_sessions where owner = auth.uid() and ended_at is null and id <> p_id) >= private.keep('sessions') then return jsonb_build_object('ok', false, 'why', 'many_benches'); end if;
  if not private.bench_op_ok(jsonb_build_object('id', p_id, 'client', p_client, 'base', 0, 'set', p_state)) then perform private.invalid('bad_change'); end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and btrim(name) <> '') then return jsonb_build_object('ok', false, 'why', 'name'); end if;
  perform public.create_session(p_id, p_title, p_course);
  insert into public.bench_ops (session_id, seq, id, actor, client, kind, set) values (p_id, 1, p_id, auth.uid(), p_client, 'start', p_state);
  insert into public.bench_state (session_id, k, v, seq, actor, client)
    select p_id, x ->> 0, nullif(x -> 1, 'null'), 1, auth.uid(), p_client from jsonb_array_elements(p_state) x on conflict do nothing;
  update public.lab_sessions set seq = 1, experiment = p_experiment where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

/** what a page does not have yet: the changes after p_seq, or the whole bench if that is shorter */
create function private.bench_news(s public.lab_sessions, p_seq int, p_rev int) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('seq', s.seq, 'rev', s.rev)
    || case
      when p_seq = s.seq then '{}'
      when p_seq between 1 and s.seq - 1 and s.seq - p_seq <= 200 and exists (select 1 from public.bench_ops where session_id = s.id and seq = p_seq + 1) then
        jsonb_build_object('ops', (select jsonb_agg(jsonb_build_object('seq', o.seq, 'id', o.id, 'by', o.actor, 'client', o.client, 'kind', o.kind, 'set', o.set) order by o.seq) from public.bench_ops o where o.session_id = s.id and o.seq > p_seq))
      else jsonb_build_object('state', coalesce((select jsonb_agg(jsonb_build_array(b.k, b.v, b.seq, b.actor, b.client) order by b.seq, b.k) from public.bench_state b where b.session_id = s.id and b.v is not null), '[]'))
    end
    || case when p_rev = s.rev then '{}' else jsonb_build_object(
      'title', s.title, 'course', s.course_id, 'experiment', s.experiment, 'topic', s.topic, 'ended_at', s.ended_at, 'role', private.session_role(s.id),
      'people', (select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', p.name, 'role', m.role) order by m.role, m.joined_at) from public.session_members m join public.profiles p on p.id = m.user_id where m.session_id = s.id),
      -- names of those who left stay with what they did, as long as their account exists
      'names', (select jsonb_object_agg(p.id, p.name) from public.profiles p where p.id in (select actor from public.bench_ops where session_id = s.id union select author from public.bench_comments where session_id = s.id)),
      'comments', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'by', c.author, 'at', c.at, 'about', c.about, 'body', c.body, 'reading', c.reading, 'done_at', c.done_at, 'done_by', c.done_by) order by c.at) from public.bench_comments c where c.session_id = s.id), '[]')
    ) end
$$;
create function public.bench_pull(p_session uuid, p_seq int, p_rev int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.lab_sessions;
begin
  perform private.must(private.session_role(p_session) is not null);
  select * into s from public.lab_sessions where id = p_session;
  return private.bench_news(s, p_seq, p_rev);
end $$;

/** changes in the order they were made; the answer says of each whether it was taken, and brings what is new */
create function public.bench_push(p_session uuid, p_seq int, p_rev int, p_ops jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.lab_sessions; op jsonb; res jsonb := '[]'; bad jsonb; n int; base int; was int; board boolean; swap boolean;
begin
  perform private.must(private.session_role(p_session) in ('owner', 'editor'));
  if jsonb_typeof(p_ops) is distinct from 'array' or jsonb_array_length(p_ops) not between 1 and 50 then perform private.invalid('bad_change'); end if;
  -- one after the other, whoever sends them; asked again now that nobody else can change it
  select * into s from public.lab_sessions where id = p_session for update;
  perform private.must(private.session_role(p_session) in ('owner', 'editor'));
  if s.ended_at is not null then return private.bench_news(s, p_seq, p_rev) || jsonb_build_object('ended', true, 'results', '[]'::jsonb); end if;
  was := s.seq;
  for op in select value from jsonb_array_elements(p_ops) loop
    if not private.bench_op_ok(op) then
      res := res || jsonb_build_object('id', op -> 'id', 'ok', false, 'why', 'bad_change');
      continue;
    end if;
    -- the answer to it was lost on the way: it is not done twice
    select seq into n from public.bench_ops where session_id = s.id and id = (op ->> 'id')::uuid;
    if found then
      res := res || jsonb_build_object('id', op -> 'id', 'ok', true, 'seq', n);
      continue;
    end if;
    base := (op ->> 'base')::int;
    -- cords, legs and leads in sockets of the board stand and fall with the board
    select bool_or(x ->> 0 = 'module'), bool_or(x ->> 0 ~ '^(wire|part|lead)/' and (x -> 1)::text ~ '"m:') into swap, board from jsonb_array_elements(op -> 'set') x;
    select jsonb_agg(jsonb_build_object('k', b.k, 'v', b.v, 'by', b.actor)) into bad
      from public.bench_state b left join lateral (select x -> 1 as v from jsonb_array_elements(op -> 'set') x where x ->> 0 = b.k limit 1) c on true
      where b.session_id = s.id and b.seq > base and b.client <> (op ->> 'client')::uuid
        and ((c.v is not null and nullif(c.v, 'null') is distinct from b.v) or (board and b.k = 'module') or (swap and c.v is null and b.v is not null and b.k ~ '^(wire|part|lead)/' and b.v::text ~ '"m:'));
    if bad is not null then
      res := res || jsonb_build_object('id', op -> 'id', 'ok', false, 'why', 'conflict', 'keys', bad);
      continue;
    end if;
    if (select count(*) from public.bench_state where session_id = s.id) + jsonb_array_length(op -> 'set') > private.keep('bench_keys') then
      -- things removed long ago need no trace any more; nobody's page is that far behind
      delete from public.bench_state where session_id = s.id and v is null and seq < s.seq - 500;
      if (select count(*) from public.bench_state where session_id = s.id) + jsonb_array_length(op -> 'set') > private.keep('bench_keys') then
        res := res || jsonb_build_object('id', op -> 'id', 'ok', false, 'why', 'full_bench');
        continue;
      end if;
    end if;
    s.seq := s.seq + 1;
    insert into public.bench_ops (session_id, seq, id, actor, client, kind, set)
      values (s.id, s.seq, (op ->> 'id')::uuid, auth.uid(), (op ->> 'client')::uuid, case when op ->> 'kind' = 'undo' then 'undo' else 'edit' end, op -> 'set');
    insert into public.bench_state (session_id, k, v, seq, actor, client)
      select distinct on (x.value ->> 0) s.id, x.value ->> 0, nullif(x.value -> 1, 'null'), s.seq, auth.uid(), (op ->> 'client')::uuid from jsonb_array_elements(op -> 'set') with ordinality x(value, i) order by x.value ->> 0, i desc
      on conflict (session_id, k) do update set v = excluded.v, seq = excluded.seq, actor = excluded.actor, client = excluded.client;
    res := res || jsonb_build_object('id', op -> 'id', 'ok', true, 'seq', s.seq);
  end loop;
  if s.seq > was then
    update public.lab_sessions set seq = s.seq, active_at = now() where id = s.id;
    if s.seq / 100 > was / 100 then delete from public.bench_ops where session_id = s.id and seq <= s.seq - private.keep('bench_ops'); end if;
    perform private.bench_ring(s);
  end if;
  return private.bench_news(s, p_seq, p_rev) || jsonb_build_object('results', res);
end $$;

-- ───────────────────────────── title, comments, end

create function public.set_bench(p_session uuid, p_title text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.must(private.session_role(p_session) = 'owner');
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 120 then perform private.invalid('title'); end if;
  update public.lab_sessions set title = btrim(p_title) where id = p_session;
  perform private.bench_touch(p_session);
end $$;
/** every member may comment, also who only watches: a comment changes nothing on the bench */
create function public.bench_say(p_session uuid, p_id uuid, p_about text, p_body text, p_reading jsonb default null) returns void language plpgsql security definer set search_path = '' as $$
declare s public.lab_sessions;
begin
  perform private.must(private.session_role(p_session) is not null);
  select * into s from public.lab_sessions where id = p_session for update;
  if s.ended_at is not null then perform private.invalid('ended'); end if;
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 2000 or octet_length(p_reading::text) > 400 or p_about !~ '^[A-Za-z0-9_.:/-]{1,90}$' then perform private.invalid('bad_comment'); end if;
  if (select count(*) from public.bench_comments where session_id = p_session) >= private.keep('comments') then perform private.invalid('many_comments'); end if;
  insert into public.bench_comments (id, session_id, author, about, body, reading) values (p_id, p_session, auth.uid(), p_about, btrim(p_body), p_reading) on conflict (id) do nothing;
  if found then
    update public.lab_sessions set active_at = now() where id = p_session;
    perform private.bench_touch(p_session);
  end if;
end $$;
create function public.bench_done(p_comment uuid, p_yes boolean default true) returns void language plpgsql security definer set search_path = '' as $$
declare c public.bench_comments;
begin
  select * into c from public.bench_comments where id = p_comment;
  perform private.must(private.session_role(c.session_id) in ('owner', 'editor') or (private.session_role(c.session_id) is not null and c.author = auth.uid()));
  update public.bench_comments set done_at = case when p_yes then coalesce(done_at, now()) end, done_by = case when p_yes then coalesce(done_by, auth.uid()) end where id = c.id;
  perform private.bench_touch(c.session_id);
end $$;
create function public.bench_unsay(p_comment uuid) returns void language plpgsql security definer set search_path = '' as $$
declare c public.bench_comments;
begin
  select * into c from public.bench_comments where id = p_comment;
  perform private.must(private.session_role(c.session_id) = 'owner' or (private.session_role(c.session_id) is not null and c.author = auth.uid()));
  delete from public.bench_comments where id = c.id;
  perform private.bench_touch(c.session_id);
end $$;
create or replace function public.end_session(p_session uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.must(private.session_role(p_session) = 'owner');
  update public.lab_sessions set ended_at = coalesce(ended_at, now()) where id = p_session;
  update public.session_invites set revoked_at = now() where session_id = p_session and revoked_at is null;
  perform private.bench_touch(p_session);
end $$;
/** at once and for everybody; the title is typed as a check */
create function public.delete_session(p_session uuid, p_title text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.must(private.session_role(p_session) = 'owner');
  if not exists (select 1 from public.lab_sessions where id = p_session and title = btrim(p_title)) then perform private.invalid('title'); end if;
  delete from public.lab_sessions where id = p_session;
end $$;

-- ───────────────────────────── one's own data, retention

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
    'sessions', coalesce((select jsonb_agg(jsonb_build_object('title', s.title, 'role', m.role, 'joined_at', m.joined_at, 'ended_at', s.ended_at,
      'bench', case when m.role = 'owner' then (select jsonb_object_agg(b.k, b.v) from public.bench_state b where b.session_id = s.id and b.v is not null) end,
      'my_changes', (select coalesce(jsonb_agg(jsonb_build_object('at', o.at, 'set', o.set) order by o.seq), '[]') from public.bench_ops o where o.session_id = s.id and o.actor = me)))
      from public.session_members m join public.lab_sessions s on s.id = m.session_id where m.user_id = me), '[]'),
    'comments', coalesce((select jsonb_agg(jsonb_build_object('session', s.title, 'at', c.at, 'about', c.about, 'body', c.body, 'reading', c.reading) order by c.at) from public.bench_comments c join public.lab_sessions s on s.id = c.session_id where c.author = me), '[]'),
    'role_changes', coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'scope', l.scope, 'old', l.old_role, 'new', l.new_role, 'reason', l.reason)) from public.role_log l where subject = me), '[]')
  );
end $$;

create or replace function private.purge() returns jsonb language plpgsql security definer set search_path = '' as $$
declare a int; c int; s int;
begin
  delete from auth.users where id in (select id from public.profiles where delete_requested_at < now() - make_interval(days => private.keep('deletion_days')));
  get diagnostics a = row_count;
  delete from public.courses where closed_at < now() - make_interval(months => private.keep('course_months'));
  get diagnostics c = row_count;
  update public.lab_sessions set ended_at = now() where ended_at is null and active_at < now() - make_interval(days => private.keep('idle_days'));
  delete from public.lab_sessions where ended_at < now() - make_interval(days => private.keep('session_days'));
  get diagnostics s = row_count;
  delete from public.session_invites where least(expires_at, revoked_at) < now() - interval '30 days';
  delete from private.tries where at < now() - interval '1 day';
  return jsonb_build_object('accounts', a, 'courses', c, 'sessions', s);
end $$;

-- ───────────────────────────── access

alter table public.bench_state enable row level security;
alter table public.bench_ops enable row level security;
alter table public.bench_comments enable row level security;
revoke all on public.bench_state, public.bench_ops, public.bench_comments from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin(), private.in_course(uuid), private.teaches(uuid), private.session_role(uuid), private.course_of(uuid), private.sees(uuid), private.marks(uuid), private.hears(text) to authenticated;

-- the log of changes is read page by page; everything else through bench_pull
grant select on public.bench_ops to authenticated;
create policy members on public.bench_ops for select to authenticated using (private.session_role(session_id) is not null);
-- the live channel: members hear it and show that they are there; only the server says anything on it
create policy bench_hear on realtime.messages for select to authenticated using (extension in ('broadcast', 'presence') and private.hears((select realtime.topic())));
create policy bench_be_there on realtime.messages for insert to authenticated with check (extension = 'presence' and private.hears((select realtime.topic())));

revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.create_bench(uuid, text, uuid, text, uuid, jsonb), public.bench_pull(uuid, int, int), public.bench_push(uuid, int, int, jsonb), public.set_bench(uuid, text),
  public.bench_say(uuid, uuid, text, text, jsonb), public.bench_done(uuid, boolean), public.bench_unsay(uuid), public.end_session(uuid), public.delete_session(uuid, text),
  public.export_my_data()
to authenticated;
-- only create_bench makes shared benches now: one without a circuit could not be opened
revoke execute on function public.create_session(uuid, text, uuid) from authenticated;
