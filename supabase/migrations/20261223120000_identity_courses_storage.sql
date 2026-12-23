-- V2 Stage 3: who somebody is, what they may do, courses, saved work, shared sessions (their members
-- and invitations), export, deletion and retention.
--
-- How access works here:
--   * Every table has row-level security, and the API roles get only the grants written in this file.
--   * Reading goes through policies. Whatever needs a rule beyond "my own row" is written by a function
--     that checks the caller itself, so calling the API directly meets the same rule as the interface.
--   * Functions of the schema "private" are not reachable through the API.
--   * A refusal says "not_allowed" (HTTP 403) and does not tell whether the thing exists.

create extension if not exists pg_cron;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
-- policies call the predicates below as the user who asks
grant usage on schema private to authenticated;
alter default privileges in schema private revoke execute on functions from public;

create type public.app_role as enum ('student', 'instructor', 'admin');
create type public.course_role as enum ('student', 'instructor');
create type public.session_role as enum ('owner', 'editor', 'viewer');

-- ───────────────────────────── people

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default '' check (char_length(name) <= 80),
  student_no text not null default '' check (char_length(student_no) <= 30),
  created_at timestamptz not null default now(),
  -- the person asked for deletion; carried out by private.purge() after the days of private.keep()
  delete_requested_at timestamptz
);
comment on table public.profiles is 'All that is known of a person besides the e-mail of the account.';

create table public.user_roles (
  user_id uuid primary key references auth.users on delete cascade,
  role public.app_role not null default 'student'
);

create table public.role_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  -- null: changed on the server itself, or an account since deleted
  actor uuid references auth.users on delete set null,
  subject uuid references auth.users on delete set null,
  scope text not null check (scope in ('app', 'course', 'session')),
  scope_id uuid,
  old_role text,
  new_role text,
  reason text not null default '' check (char_length(reason) <= 300)
);
create index on public.role_log (subject);

-- ───────────────────────────── courses

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  term text not null default '' check (char_length(term) <= 40),
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  -- finished: nobody joins any more, and the time of retention runs
  closed_at timestamptz
);
create table public.course_codes (
  course_id uuid primary key references public.courses on delete cascade,
  code text not null unique,
  open boolean not null default true
);
create table public.course_members (
  course_id uuid not null references public.courses on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role public.course_role not null default 'student',
  grp text not null default '' check (char_length(grp) <= 40),
  joined_at timestamptz not null default now(),
  primary key (course_id, user_id)
);
create index on public.course_members (user_id);

-- ───────────────────────────── saved work

create table public.saves (
  id uuid primary key,
  owner uuid not null references auth.users on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  experiment_id text check (char_length(experiment_id) <= 40),
  -- the number in "mosul-elab/N"
  format int not null check (format between 1 and 1000),
  data jsonb not null check (jsonb_typeof(data) = 'object' and jsonb_typeof(data -> 'snapshot') = 'object'),
  bytes int not null,
  -- counts the changes: a device that does not know the newest one cannot overwrite it
  revision int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.saves (owner, updated_at desc);

-- ───────────────────────────── shared sessions: members and invitations (the bench itself: Stage 5)

create table public.lab_sessions (
  id uuid primary key,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  owner uuid not null references auth.users on delete cascade,
  course_id uuid references public.courses on delete set null,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create index on public.lab_sessions (owner);
create table public.session_members (
  session_id uuid not null references public.lab_sessions on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role public.session_role not null default 'viewer',
  joined_at timestamptz not null default now(),
  primary key (session_id, user_id)
);
create index on public.session_members (user_id);
create table public.session_invites (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.lab_sessions on delete cascade,
  -- only the hash is kept: whoever reads the database cannot join with it
  hash bytea not null unique,
  role public.session_role not null default 'viewer' check (role <> 'owner'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  revoked_at timestamptz,
  uses int not null default 0
);
create index on public.session_invites (session_id);

-- wrong codes and invitations, to slow down guessing
create table private.tries (
  user_id uuid not null references auth.users on delete cascade,
  at timestamptz not null default now()
);
create index on private.tries (user_id, at);

-- ───────────────────────────── rules in one place

/** limits and times: change them here, nowhere else */
create function private.keep(what text) returns int language sql immutable set search_path = '' as $$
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
  end
$$;

create function private.app_role() returns public.app_role language sql stable security definer set search_path = '' as $$
  select role from public.user_roles where user_id = auth.uid()
$$;
create function private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.app_role() = 'admin', false)
$$;
create function private.is_staff() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.app_role() in ('instructor', 'admin'), false)
$$;
create function private.in_course(c uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.course_members where course_id = c and user_id = auth.uid())
$$;
/** an instructor of this course who still is an instructor at all */
create function private.teaches(c uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_staff() and exists (select 1 from public.course_members where course_id = c and user_id = auth.uid() and role = 'instructor')
$$;
/** the caller's role in a shared session; null = not a member */
create function private.session_role(s uuid) returns public.session_role language sql stable security definer set search_path = '' as $$
  select role from public.session_members where session_id = s and user_id = auth.uid()
$$;

create function private.refuse() returns void language plpgsql set search_path = '' as $$
begin raise exception 'not_allowed' using errcode = '42501'; end $$;
create function private.invalid(why text) returns void language plpgsql set search_path = '' as $$
begin raise exception '%', why using errcode = 'P0001'; end $$;
create function private.must(ok boolean) returns void language plpgsql set search_path = '' as $$
begin if ok is not true then perform private.refuse(); end if; end $$;

create function private.log_role(p_subject uuid, p_scope text, p_id uuid, p_old text, p_new text, p_reason text default '') returns void
language sql security definer set search_path = '' as $$
  insert into public.role_log (actor, subject, scope, scope_id, old_role, new_role, reason)
  values (auth.uid(), p_subject, p_scope, p_id, p_old, p_new, left(coalesce(p_reason, ''), 300))
$$;

create function private.too_many_tries() returns boolean language sql stable security definer set search_path = '' as $$
  select count(*) >= private.keep('tries') from private.tries where user_id = auth.uid() and at > now() - interval '10 minutes'
$$;

/** eight characters without those that are mistaken for each other */
create function private.new_code() returns text language plpgsql volatile set search_path = '' as $$
declare
  a constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  b bytea := sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'utf8'));
  r text := '';
begin
  for i in 0..7 loop
    r := r || substr(a, 1 + ((get_byte(b, 2 * i) * 256 + get_byte(b, 2 * i + 1)) % 31), 1);
  end loop;
  return r;
end $$;

-- a new account is a student, whatever it says about itself
create function private.on_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name) values (new.id, left(btrim(coalesce(new.raw_user_meta_data ->> 'name', '')), 80));
  insert into public.user_roles (user_id) values (new.id);
  return new;
end $$;
create trigger elab_new_user after insert on auth.users for each row execute function private.on_new_user();

-- ───────────────────────────── the first administrator (run on the server, see docs/BACKEND.md)

create function private.make_first_admin(p_email text) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  perform pg_advisory_xact_lock(hashtext('elab.roles'));
  if exists (select 1 from public.user_roles where role = 'admin') then
    return 'There is an administrator already; further ones are named in the lab.';
  end if;
  select id into u from auth.users where lower(email) = lower(btrim(p_email)) and email_confirmed_at is not null;
  if u is null then return 'No account with this confirmed e-mail. Create it in the lab first.'; end if;
  update public.user_roles set role = 'admin' where user_id = u;
  perform private.log_role(u, 'app', null, 'student', 'admin', 'first administrator, set on the server');
  return 'Done.';
end $$;

-- ───────────────────────────── functions of the API

create function public.find_person(p_email text) returns table (id uuid, name text, email text, role public.app_role)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.must(private.is_admin());
  return query select u.id, p.name, u.email::text, r.role
    from auth.users u join public.profiles p on p.id = u.id join public.user_roles r on r.user_id = u.id
    where lower(u.email) = lower(btrim(p_email));
end $$;

create function public.list_staff() returns table (id uuid, name text, email text, role public.app_role)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.must(private.is_admin());
  return query select u.id, p.name, u.email::text, r.role
    from public.user_roles r join auth.users u on u.id = r.user_id join public.profiles p on p.id = u.id
    where r.role <> 'student' order by r.role desc, p.name;
end $$;

/** only an administrator, never for themselves; so there is always one left */
create function public.set_role(p_user uuid, p_role public.app_role, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare old public.app_role;
begin
  -- one after the other: two administrators cannot remove each other at the same moment
  perform pg_advisory_xact_lock(hashtext('elab.roles'));
  perform private.must(private.is_admin() and p_user <> auth.uid());
  select role into old from public.user_roles where user_id = p_user;
  if old is null then perform private.invalid('no_person'); end if;
  if old = p_role then return; end if;
  update public.user_roles set role = p_role where user_id = p_user;
  perform private.log_role(p_user, 'app', null, old::text, p_role::text, p_reason);
end $$;

create function public.read_role_log(p_limit int default 50) returns table (at timestamptz, actor text, subject text, scope text, old_role text, new_role text, reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.must(private.is_admin());
  return query select l.at, a.name, s.name, l.scope, l.old_role, l.new_role, l.reason
    from public.role_log l left join public.profiles a on a.id = l.actor left join public.profiles s on s.id = l.subject
    where l.scope = 'app' order by l.id desc limit least(greatest(p_limit, 1), 200);
end $$;

-- the id comes from the client: a request sent twice makes one course
create function public.create_course(p_id uuid, p_title text, p_term text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform private.must(private.is_staff());
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 120 or char_length(coalesce(p_term, '')) > 40 then perform private.invalid('title'); end if;
  insert into public.courses (id, title, term, created_by) values (p_id, btrim(p_title), btrim(coalesce(p_term, '')), auth.uid()) on conflict (id) do nothing;
  if not found then
    perform private.must(private.teaches(p_id));
    return p_id;
  end if;
  insert into public.course_codes (course_id, code) values (p_id, private.new_code());
  insert into public.course_members (course_id, user_id, role) values (p_id, auth.uid(), 'instructor');
  perform private.log_role(auth.uid(), 'course', p_id, null, 'instructor', 'created the course');
  return p_id;
end $$;

create function public.set_course(p_course uuid, p_title text, p_term text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.must(private.teaches(p_course));
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 120 or char_length(coalesce(p_term, '')) > 40 then perform private.invalid('title'); end if;
  update public.courses set title = btrim(p_title), term = btrim(coalesce(p_term, '')) where id = p_course;
end $$;

create function public.close_course(p_course uuid, p_closed boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.must(private.teaches(p_course));
  update public.courses set closed_at = case when p_closed then coalesce(closed_at, now()) end where id = p_course;
end $$;

/** the title is typed again, so that no course goes by a slip of the finger; only a finished one */
create function public.delete_course(p_course uuid, p_title text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.must(private.teaches(p_course));
  if not exists (select 1 from public.courses where id = p_course and closed_at is not null) then perform private.invalid('not_closed'); end if;
  delete from public.courses where id = p_course and title = btrim(p_title);
  if not found then perform private.invalid('title'); end if;
end $$;

create function public.set_course_code(p_course uuid, p_open boolean, p_renew boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  perform private.must(private.teaches(p_course));
  update public.course_codes set open = p_open, code = case when p_renew then private.new_code() else code end where course_id = p_course returning code into c;
  return c;
end $$;

/** answers with a status instead of an error, so that a wrong code can be counted */
create function public.join_course(p_code text, p_grp text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.courses; o boolean;
begin
  perform private.must(auth.uid() is not null);
  if private.too_many_tries() then return jsonb_build_object('ok', false, 'why', 'wait'); end if;
  select x.* into c from public.courses x join public.course_codes k on k.course_id = x.id
    where k.code = upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
  if c.id is null then
    insert into private.tries (user_id) values (auth.uid());
    return jsonb_build_object('ok', false, 'why', 'unknown');
  end if;
  if private.in_course(c.id) then return jsonb_build_object('ok', true, 'course', c.id, 'title', c.title); end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and btrim(name) <> '') then return jsonb_build_object('ok', false, 'why', 'name'); end if;
  -- the row of the code is held, so that two who take the last place come one after the other
  select k.open into o from public.course_codes k where k.course_id = c.id for update;
  if not o or c.closed_at is not null then return jsonb_build_object('ok', false, 'why', 'closed'); end if;
  if (select count(*) from public.course_members where course_id = c.id) >= private.keep('course_people') then return jsonb_build_object('ok', false, 'why', 'full'); end if;
  insert into public.course_members (course_id, user_id, grp) values (c.id, auth.uid(), left(btrim(coalesce(p_grp, '')), 40)) on conflict do nothing;
  return jsonb_build_object('ok', true, 'course', c.id, 'title', c.title);
end $$;

create function public.course_people(p_course uuid) returns table (user_id uuid, name text, student_no text, email text, role public.course_role, grp text, joined_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.must(private.teaches(p_course));
  return query select m.user_id, p.name, p.student_no, u.email::text, m.role, m.grp, m.joined_at
    from public.course_members m join public.profiles p on p.id = m.user_id join auth.users u on u.id = m.user_id
    where m.course_id = p_course order by m.role desc, m.grp, p.name;
end $$;

create function public.set_group(p_course uuid, p_user uuid, p_grp text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.must(private.teaches(p_course) or (p_user = auth.uid() and private.in_course(p_course)));
  update public.course_members set grp = left(btrim(coalesce(p_grp, '')), 40) where course_id = p_course and user_id = p_user;
end $$;

/** another instructor for the course: only somebody an administrator already made one */
create function public.add_instructor(p_course uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid; old public.course_role;
begin
  perform private.must(private.teaches(p_course));
  select x.id into u from auth.users x join public.user_roles r on r.user_id = x.id
    where lower(x.email) = lower(btrim(p_email)) and r.role in ('instructor', 'admin');
  -- the same answer whether the address is unknown or belongs to a student
  if u is null then perform private.invalid('no_instructor'); end if;
  select role into old from public.course_members where course_id = p_course and user_id = u;
  if old = 'instructor' then return; end if;
  insert into public.course_members (course_id, user_id, role) values (p_course, u, 'instructor')
    on conflict (course_id, user_id) do update set role = 'instructor';
  perform private.log_role(u, 'course', p_course, old::text, 'instructor');
end $$;

/** an instructor removes somebody, or a member leaves. The last instructor stays. */
create function public.leave_course(p_course uuid, p_user uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := coalesce(p_user, auth.uid()); old public.course_role;
begin
  perform private.must((u = auth.uid() and private.in_course(p_course)) or private.teaches(p_course));
  perform 1 from public.course_codes where course_id = p_course for update;
  select role into old from public.course_members where course_id = p_course and user_id = u;
  if old is null then return; end if;
  if old = 'instructor' and (select count(*) from public.course_members where course_id = p_course and role = 'instructor') < 2 then perform private.invalid('last_instructor'); end if;
  delete from public.course_members where course_id = p_course and user_id = u;
  -- who was removed knows the old code
  if u <> auth.uid() then update public.course_codes set code = private.new_code() where course_id = p_course; end if;
  if old = 'instructor' then perform private.log_role(u, 'course', p_course, 'instructor', null); end if;
end $$;

/**
 * Keep an experiment. p_base = the revision this device last saw (0 = new). Sending the same thing
 * twice changes nothing; an older device is told "conflict" and gets the newer revision's number.
 */
create function public.put_save(p_id uuid, p_name text, p_experiment text, p_format int, p_data jsonb, p_base int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); s public.saves; n int := octet_length(p_data::text); r int;
begin
  perform private.must(me is not null);
  if jsonb_typeof(p_data) is distinct from 'object' or jsonb_typeof(p_data -> 'snapshot') is distinct from 'object'
     or char_length(btrim(coalesce(p_name, ''))) not between 1 and 120 or char_length(coalesce(p_experiment, '')) > 40 or p_format is null or p_format not between 1 and 1000 then
    perform private.invalid('bad_save');
  end if;
  if n > private.keep('save_bytes') then return jsonb_build_object('ok', false, 'why', 'big'); end if;
  -- one person's saves one after the other, so that the limits hold
  perform pg_advisory_xact_lock(hashtextextended(me::text, 1));
  select * into s from public.saves where id = p_id;
  if s.id is not null then
    perform private.must(s.owner = me);
    if s.data = p_data and s.name = btrim(p_name) then return jsonb_build_object('ok', true, 'revision', s.revision); end if;
    if s.revision <> p_base then return jsonb_build_object('ok', false, 'why', 'conflict', 'revision', s.revision); end if;
  elsif (select count(*) from public.saves where owner = me) >= private.keep('saves') then
    return jsonb_build_object('ok', false, 'why', 'many');
  end if;
  if n + coalesce((select sum(bytes) from public.saves where owner = me and id <> p_id), 0) > private.keep('saves_bytes') then return jsonb_build_object('ok', false, 'why', 'full'); end if;
  insert into public.saves as x (id, owner, name, experiment_id, format, data, bytes)
    values (p_id, me, btrim(p_name), p_experiment, p_format, p_data, n)
    on conflict (id) do update set name = excluded.name, experiment_id = excluded.experiment_id, format = excluded.format, data = excluded.data, bytes = excluded.bytes, revision = x.revision + 1, updated_at = now()
      where x.owner = me
    returning revision into r;
  perform private.must(r is not null);
  return jsonb_build_object('ok', true, 'revision', r);
end $$;

create function public.create_session(p_id uuid, p_title text, p_course uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform private.must(auth.uid() is not null and (p_course is null or private.in_course(p_course)));
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 120 then perform private.invalid('title'); end if;
  insert into public.lab_sessions (id, title, owner, course_id) values (p_id, btrim(p_title), auth.uid(), p_course) on conflict (id) do nothing;
  if not found then
    perform private.must(private.session_role(p_id) = 'owner');
    return p_id;
  end if;
  insert into public.session_members (session_id, user_id, role) values (p_id, auth.uid(), 'owner');
  return p_id;
end $$;

/** the secret part of the link is returned once and kept nowhere */
create function public.invite_to_session(p_session uuid, p_role public.session_role default 'viewer', p_hours int default 24) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); i public.session_invites;
begin
  perform private.must(private.session_role(p_session) = 'owner');
  if p_role = 'owner' or p_hours is null or p_hours not between 1 and 168 then perform private.invalid('invite'); end if;
  if exists (select 1 from public.lab_sessions where id = p_session and ended_at is not null) then perform private.invalid('ended'); end if;
  if (select count(*) from public.session_invites where session_id = p_session and revoked_at is null and expires_at > now()) >= 10 then perform private.invalid('many'); end if;
  insert into public.session_invites (session_id, hash, role, expires_at)
    values (p_session, sha256(convert_to(t, 'utf8')), p_role, now() + make_interval(hours => p_hours)) returning * into i;
  return jsonb_build_object('id', i.id, 'token', t, 'expires_at', i.expires_at);
end $$;

create function public.revoke_invite(p_invite uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
  select session_id into s from public.session_invites where id = p_invite;
  perform private.must(private.session_role(s) = 'owner');
  update public.session_invites set revoked_at = coalesce(revoked_at, now()) where id = p_invite;
end $$;

create function public.join_session(p_token text) returns jsonb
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
  if (select count(*) from public.session_members where session_id = s.id) >= private.keep('session_people') then return jsonb_build_object('ok', false, 'why', 'full'); end if;
  insert into public.session_members (session_id, user_id, role) values (s.id, auth.uid(), i.role);
  update public.session_invites set uses = uses + 1 where id = i.id;
  return jsonb_build_object('ok', true, 'session', s.id, 'role', i.role);
end $$;

create function public.session_people(p_session uuid) returns table (user_id uuid, name text, role public.session_role, joined_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.must(private.session_role(p_session) is not null);
  return query select m.user_id, p.name, m.role, m.joined_at from public.session_members m join public.profiles p on p.id = m.user_id
    where m.session_id = p_session order by m.role, m.joined_at;
end $$;

create function public.set_session_role(p_session uuid, p_user uuid, p_role public.session_role) returns void
language plpgsql security definer set search_path = '' as $$
declare old public.session_role;
begin
  perform private.must(private.session_role(p_session) = 'owner' and p_user <> auth.uid() and p_role <> 'owner');
  select role into old from public.session_members where session_id = p_session and user_id = p_user;
  if old is null then perform private.invalid('no_person'); end if;
  if old = p_role then return; end if;
  update public.session_members set role = p_role where session_id = p_session and user_id = p_user;
  perform private.log_role(p_user, 'session', p_session, old::text, p_role::text);
end $$;

/** a member leaves, or the owner removes one. The owner ends the session instead of leaving it. */
create function public.leave_session(p_session uuid, p_user uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := coalesce(p_user, auth.uid()); mine public.session_role := private.session_role(p_session);
begin
  perform private.must((u = auth.uid() and mine <> 'owner') or (u <> auth.uid() and mine = 'owner'));
  delete from public.session_members where session_id = p_session and user_id = u;
  -- who was removed may still hold a link
  if u <> auth.uid() then update public.session_invites set revoked_at = now() where session_id = p_session and revoked_at is null; end if;
end $$;

create function public.end_session(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.must(private.session_role(p_session) = 'owner');
  update public.lab_sessions set ended_at = coalesce(ended_at, now()) where id = p_session;
  update public.session_invites set revoked_at = now() where session_id = p_session and revoked_at is null;
end $$;

-- ───────────────────────────── one's own data

create function public.export_my_data() returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
    'sessions', coalesce((select jsonb_agg(jsonb_build_object('title', s.title, 'role', m.role, 'joined_at', m.joined_at, 'ended_at', s.ended_at)) from public.session_members m join public.lab_sessions s on s.id = m.session_id where m.user_id = me), '[]'),
    'role_changes', coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'scope', l.scope, 'old', l.old_role, 'new', l.new_role, 'reason', l.reason)) from public.role_log l where subject = me), '[]')
  );
end $$;

/** ask for the account to be deleted, or take that back; answers with the day it happens */
create function public.request_deletion(p_yes boolean) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare t timestamptz;
begin
  perform private.must(auth.uid() is not null);
  perform pg_advisory_xact_lock(hashtext('elab.roles'));
  if p_yes and private.is_admin() and (select count(*) from public.user_roles r join public.profiles p on p.id = r.user_id where r.role = 'admin' and p.delete_requested_at is null) < 2 then
    perform private.invalid('last_admin');
  end if;
  update public.profiles set delete_requested_at = case when p_yes then coalesce(delete_requested_at, now()) end where id = auth.uid() returning delete_requested_at into t;
  return t + make_interval(days => private.keep('deletion_days'));
end $$;

/** carries out what is due; runs every night, may be run at any time */
create function private.purge() returns jsonb language plpgsql security definer set search_path = '' as $$
declare a int; c int; s int;
begin
  delete from auth.users where id in (select id from public.profiles where delete_requested_at < now() - make_interval(days => private.keep('deletion_days')));
  get diagnostics a = row_count;
  delete from public.courses where closed_at < now() - make_interval(months => private.keep('course_months'));
  get diagnostics c = row_count;
  delete from public.lab_sessions where ended_at < now() - make_interval(days => private.keep('session_days'));
  get diagnostics s = row_count;
  delete from public.session_invites where least(expires_at, revoked_at) < now() - interval '30 days';
  delete from private.tries where at < now() - interval '1 day';
  return jsonb_build_object('accounts', a, 'courses', c, 'sessions', s);
end $$;
select cron.schedule('elab-purge', '17 1 * * *', 'select private.purge()');

-- ───────────────────────────── access

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.role_log enable row level security;
alter table public.courses enable row level security;
alter table public.course_codes enable row level security;
alter table public.course_members enable row level security;
alter table public.saves enable row level security;
alter table public.lab_sessions enable row level security;
alter table public.session_members enable row level security;
alter table public.session_invites enable row level security;
alter table private.tries enable row level security;

-- nothing is open by default
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- what the policies need
grant execute on function private.is_admin(), private.in_course(uuid), private.teaches(uuid), private.session_role(uuid) to authenticated;

grant select on public.profiles, public.user_roles, public.role_log, public.courses, public.course_codes, public.course_members, public.saves, public.lab_sessions, public.session_members to authenticated;
grant select (id, session_id, role, created_at, expires_at, revoked_at, uses) on public.session_invites to authenticated;
grant update (name, student_no) on public.profiles to authenticated;
grant delete on public.saves to authenticated;

create policy own on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy own_change on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy own on public.user_roles for select to authenticated using (user_id = (select auth.uid()));
create policy own on public.role_log for select to authenticated using (subject = (select auth.uid()));
create policy members on public.courses for select to authenticated using (private.in_course(id));
create policy instructors on public.course_codes for select to authenticated using (private.teaches(course_id));
create policy own_or_instructor on public.course_members for select to authenticated using (user_id = (select auth.uid()) or private.teaches(course_id));
create policy own on public.saves for select to authenticated using (owner = (select auth.uid()));
create policy own_delete on public.saves for delete to authenticated using (owner = (select auth.uid()));
create policy members on public.lab_sessions for select to authenticated using (private.session_role(id) is not null);
create policy members on public.session_members for select to authenticated using (private.session_role(session_id) is not null);
create policy owner on public.session_invites for select to authenticated using (private.session_role(session_id) = 'owner');

grant execute on function
  public.find_person(text), public.list_staff(), public.set_role(uuid, public.app_role, text), public.read_role_log(int),
  public.create_course(uuid, text, text), public.set_course(uuid, text, text), public.close_course(uuid, boolean), public.delete_course(uuid, text), public.set_course_code(uuid, boolean, boolean),
  public.join_course(text, text), public.course_people(uuid), public.set_group(uuid, uuid, text), public.add_instructor(uuid, text), public.leave_course(uuid, uuid),
  public.put_save(uuid, text, text, int, jsonb, int),
  public.create_session(uuid, text, uuid), public.invite_to_session(uuid, public.session_role, int), public.revoke_invite(uuid), public.join_session(text), public.session_people(uuid), public.set_session_role(uuid, uuid, public.session_role), public.leave_session(uuid, uuid), public.end_session(uuid),
  public.export_my_data(), public.request_deletion(boolean)
to authenticated;
