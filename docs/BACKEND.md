# The backend: accounts, courses, saved work, assignments, shared benches

The lab needs no backend. Without the two public variables below there is no account button and nothing leaves the device. With them the button *Account* appears; the bench works the same, also while the backend is down.

It is a [Supabase](https://supabase.com) project: a PostgreSQL database with sign-in and an API in front of it. The whole of it is in `supabase/migrations`; nothing is clicked together by hand except the settings listed here.

## Setting it up (once, by the owner)

Do these in order. **Never write a password, a secret key or a connection string into a chat, an issue or a file of the repository.** The lab does not need Supabase's secret key; the only secret it uses is the key of step 9.

1. **Project.** Create an account at supabase.com and a new project on the free plan. Region: *Central EU (Frankfurt)* is the nearest one usually offered for Iraq. Keep the database password in a password manager.
2. **Database.** Dashboard → SQL Editor → New query. Paste the whole of [`supabase/migrations/20261223120000_identity_courses_storage.sql`](../supabase/migrations/20261223120000_identity_courses_storage.sql) and press Run. Then the same with [`20261224090000_assignments.sql`](../supabase/migrations/20261224090000_assignments.sql). Then [`20261225090000_shared_bench.sql`](../supabase/migrations/20261225090000_shared_bench.sql), and last [`20261226090000_groups.sql`](../supabase/migrations/20261226090000_groups.sql). Files are run once each, in the order of their names. On a computer the same is `npx supabase login`, `npx supabase link`, `npx supabase db push`; use one way or the other, not both.
3. **Mail.** Authentication → Emails → SMTP settings. The built-in sender delivers only to members of the project and only a few mails an hour, so students would get no code. Enter an SMTP service there (for example Brevo; its free plan is enough for a course) with a sender address you own.
4. **Mail texts.** Authentication → Emails → Templates. For *Confirm signup* and *Reset password* set the subject to `{{ .Token }} – مختبر الدوائر الإلكترونية · Electronics Lab` and paste [`confirmation.html`](../supabase/templates/confirmation.html) and [`recovery.html`](../supabase/templates/recovery.html). The lab asks for the six digits; the default texts send a link and do not work here.
5. **Sign-in settings.** Authentication → Sign In / Providers → Email: *Confirm email* on, minimum password length 8, OTP length 6, OTP expiry 3600 s.
6. **Limits.** Authentication → Rate limits. A class sits behind one network address, so the defaults for one address are too low: sign-ups and sign-ins 100 per 5 minutes, token verifications 100 per 5 minutes, token refreshes 300 per 5 minutes, mails 100 per hour (not more than the SMTP service allows).
7. **Site URL.** Authentication → URL Configuration: `https://eleclab.vercel.app`.
8. **Variables.** Dashboard → Settings → API Keys. In Vercel → Project → Settings → Environment Variables, for Production and Preview:

   | Name | Value | Secret |
   | --- | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | the project URL, `https://….supabase.co` | no |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the *publishable* key, `sb_publishable_…` | no |

   They are read when the lab is built: redeploy afterwards. Never enter the `sb_secret_…` key under a name that begins with `NEXT_PUBLIC_`.
9. **Key of the marking service.** Marks by rules are calculated on the lab's server, not in the student's browser, and only the holder of this key may write them. In the SQL editor run `select private.new_grader_key();`. It prints the key once; the database keeps only a fingerprint. Enter it in Vercel as `LAB_GRADER_KEY`, type *Sensitive*, for Production and Preview, and redeploy. Running the command again makes a new key and the old one is worth nothing, which is also what to do if it was ever seen by somebody else. Without the key assignments work, but every task waits for the instructor.
10. **First administrator.** Create your account in the lab and confirm it with the code. Then in the SQL editor: `select private.make_first_admin('your address');` It works once. Further administrators and all instructors are named in the lab under *Account → Roles*; everybody else is a student.

**Check:** sign up with a second address, sign in on another device, keep an experiment, open it there. Sign in as administrator, name an instructor, create a course, join it with the code. Publish an assignment with one measurement, hand it in as the student: the instructor finds it already marked by rules. Create a shared bench, open its invitation on the other device, change a resistor: the other device shows it, and the page of the shared bench says *connected*. For an assignment that allows groups, open the bench of the group from the assignment, invite the second student, hand in from both: the instructor sees with whom each was at the bench. If it says *connected, a little slower*, look at Dashboard → Realtime → Settings: the service must be on; *Allow public access* may be off, the lab uses private channels only.

### Limits of the free plan

As reported by several sites in 2026 and **not confirmed on Supabase's own page from here** (look at [supabase.com/pricing](https://supabase.com/pricing)): 500 MB database, 5 GB traffic a month, 50,000 active people a month, 200 connections and 2 million messages for live collaboration, two projects, no automatic backups, and **a project that nobody uses for seven days is paused** until the owner starts it again in the dashboard. During holidays the account page then says that the server does not answer. 60 students with 100 kept experiments of 20 kB each would need about 120 MB.

## What is stored, and for how long

| What | Who sees it | How long |
| --- | --- | --- |
| Name, e-mail, student number (optional) | the person; instructors of their courses; administrators by searching the exact address | until the account is deleted |
| Scrambled password, times and network address of sign-ins | the sign-in service only | until the account is deleted; logs as long as Supabase keeps them |
| Role, and who changed it, when and why | the person: the role; administrators: all | the log stays; a deleted person's name disappears from it |
| Courses, groups | members: the course and their own place; instructors: everybody in it | 12 months after the course is finished, or until an instructor deletes it |
| Experiments kept in the account | the owner only | until deleted by the owner or with the account |
| Assignments, their published versions, reference circuits and notes | instructors of the course; students see what was published, never the reference circuit or the notes | with the course |
| What was handed in: circuit, settings, tables, readings, answers, aids used, time; if it was made at a shared bench, the ids of its people, their roles and how many changes each made | the student (of the group only its size); instructors of the course | with the course, or with the student's account |
| Marks, comments, and who changed which mark when and why | instructors of the course; the student sees marks and comments once they are shown | as the hand-in |
| Shared benches: circuit, every change with name and time, comments; invitations | their members, who see names but no addresses | until the owner deletes them; 90 days after their end; one nobody touched for a year is ended. With the owner's account. Changes and comments on benches of others stay without the name |

An account is deleted seven days after its owner asks for it and can be kept until then. `private.purge()` does all of this every night (`pg_cron`, 01:17 UTC). The numbers stand in one place, `private.keep`. *Download my data* gives a person everything these rows hold about them.

## Who may do what

Every table refuses everything that no policy allows. Changes that involve more than one's own row go through functions that check the caller again. The interface hides what is not allowed, but that is convenience: `tests/cloud` calls the API directly, as somebody would who does not use the interface.

- A new account is a student. Nobody can change their own role; the last administrator cannot be removed.
- An instructor may create courses, and sees and changes only courses they teach. The right ends with the role, also on a page left open.
- A course code has eight characters and can be closed or renewed. Ten wrong ones in ten minutes stop the guessing. Removing somebody renews it.
- An invitation to a shared bench is a random link valid for 24 hours unless the owner chose otherwise; only a fingerprint of it is stored.
- A shared bench has an owner, editors and viewers, six people at most. Every change, comment and look at it is checked against the list of members. The live channel carries only the number of the newest change; what it is has to be fetched. When somebody leaves or is removed the channel gets a new name.
- Drafts, reference circuits, notes and marks that were not shown yet are never sent to a student's browser. Nothing published or handed in can be changed by anybody; a later edit makes a new version.
- Marks by rules come only from the lab's server, which has the key of step 9 and calculates every value again from the circuit that was handed in. A number, a mark or a time that the browser sends counts for nothing. Points given by an instructor are checked against the task and written into a log with name, time and, once the student has seen the mark, a reason.

**Groups.** An assignment may allow up to six students to work at one shared bench. Only students of the course can join it, each is in one group for one assignment, and working alone stays possible. The circuit is common. Readings and answers stay on each student's own device until that student hands in; attempts and marks are each student's own. Who was at the bench and how many changes each made is written down by the database when a hand-in arrives, from its own list; a page has no say in it.

**Marks and deadlines.** The server's clock decides: late is what it receives after the deadline, also if the student pressed the button before without a connection (the time of the device is shown beside it). An extension helps those who were late; an earlier deadline makes nobody late who was in time. Late work is accepted and marked as late until the instructor closes the assignment. Of several attempts the best finished mark counts. A result carries the version of the solver (`src/sim/version.ts`); after a correction of the solver an instructor can have a hand-in marked again, which is logged.

**What cannot be known.** Which aids were used, and how readings were found, is told by the student's browser. The page says so to the instructor. The circuit and its values are calculated again; honesty is not. That students helped one another outside the bench of a group, or copied a circuit from a shared bench that was not made for the assignment, is not seen either; nor is a group whose bench its owner deleted before the hand-in.

**Signing in.** The password goes from the browser to Supabase and never through the lab's server. The long-lived half of the sign-in is exchanged at once by `/api/session` and stands only in a cookie that scripts cannot read, bound to the lab's address, sent only by the lab's own pages. The page holds a token of one hour, in memory. *Stay signed in* keeps the cookie for 30 days, otherwise it ends with the browser. A new password signs out all other devices; their one-hour tokens run out by themselves.

**Repeated requests** do no harm: courses and kept experiments carry an id made on the device, and the same id again changes nothing or the same row.

## Backup and restore

The free plan makes no backups. Make one before every migration and at least once a month while a course runs, on a computer with Node and PostgreSQL 17 tools:

```bash
export SUPABASE_DB_URL='…'                 # Dashboard → Connect → Session pooler; only in this terminal
npm run backup -- save    copy-2026-12-23.sql
npm run backup -- restore copy-2026-12-23.sql   # only into an empty project, after the migrations
```

The file holds personal data and scrambled passwords. Keep it encrypted, not in the repository, and delete copies after 30 days: a person's request for deletion does not reach them. Accounts deleted since the copy come back with it and have to be deleted again.

A restore goes into a **new** project: steps 1 to 7 above, `restore`, then step 8 with the new address. People keep their passwords and sign in again. The whole way is tested on the local copy by `npm run test:cloud:restore`: every row of every table is compared, then people sign in.

## Working on it locally

Needs Docker. Nothing here touches a real project; the tests refuse any address that is not this computer.

```bash
npx supabase start                 # database, sign-in, a mailbox at http://127.0.0.1:54324
npx supabase db reset --local      # empty, and built anew from the migrations
npm run test:cloud                 # permissions, limits, marking, forged hand-ins, groups, 60 at once: by calling the API
npm run test:cloud:browser         # accounts, courses, roles, assignments, shared benches, and all four parts as one piece of work, in Chromium (builds into .next-cloud)
npm run test:cloud:restore         # backup and restore; empties the local database
cp .env.example .env.local         # then the publishable key that `npx supabase status` shows, and npm run dev
```

A migration that has been run on the real project is never edited; a change is a new file.
