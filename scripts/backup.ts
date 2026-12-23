/**
 * A copy of everything people have in the backend, and putting it back into an empty one.
 *   npm run backup -- save  copy.sql       npm run backup -- restore copy.sql
 * SUPABASE_DB_URL  the connection string of the database (Dashboard → Connect → Session pooler). It holds
 *                  the password of the database: set it in the terminal, never in a file of the repository.
 * PG_DUMP, PSQL    the programs, when the ones on the path are older than the server (version 17)
 * The copy holds names, addresses and scrambled passwords: it is written so that only you can read it.
 * Keep it encrypted, and delete old ones after 30 days.
 */
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";

const [what, file] = process.argv.slice(2);
const db = process.env.SUPABASE_DB_URL;
const stop = (x: string): never => {
  console.error(x);
  process.exit(1);
};
if (!db) stop("Set SUPABASE_DB_URL first.");
if (!file || !["save", "restore"].includes(what)) stop("npm run backup -- save|restore file.sql");

/** sign-ins that are open are not copied: everybody signs in again after a restore */
const TABLES = ["auth.users", "auth.identities", "public.*"];
const run = (tool: string, args: string[], input?: string) => {
  const [cmd, ...first] = tool.split(" ");
  try {
    return execFileSync(cmd, [...first, ...args], { encoding: "utf8", input, maxBuffer: 2 ** 30, stdio: ["pipe", "pipe", "inherit"] });
  } catch {
    // the message of the program is above; the command itself holds the password and is not printed
    return stop(`${first.at(-1) ?? cmd} failed.`);
  }
};
const psql = (args: string[], input?: string) => run(process.env.PSQL ?? "psql", ["-d", db!, "-X", "-qAt", "-v", "ON_ERROR_STOP=1", ...args], input);
const counts = () =>
  psql(["-c", "select string_agg(format('select %L, count(*) from %I.%I', schemaname||'.'||tablename, schemaname, tablename), ' union all ' order by schemaname, tablename) from pg_tables where schemaname = 'public' or (schemaname = 'auth' and tablename in ('users','identities'))"]);
const table = () => psql(["-F", " ", "-c", `${counts().trim()} order by 1`]).trim();

if (what === "save") {
  if (existsSync(file)) stop(`${file} exists already. Choose another name.`);
  const sql = run(process.env.PG_DUMP ?? "pg_dump", ["-d", db!, "--data-only", "--no-owner", "--no-privileges", ...TABLES.flatMap((t) => ["-t", t])]);
  writeFileSync(file, sql, { mode: 0o600, flag: "wx" });
  chmodSync(file, 0o600);
  console.log(`Copied into ${file} (${(sql.length / 1024).toFixed(0)} kB):\n${table()}`);
} else {
  if (psql(["-c", "select count(*) from auth.users"]).trim() !== "0") stop("This database has accounts already. A copy is put back only into an empty one, so that nothing is mixed or overwritten.");
  // some versions of the tools write a line that others do not know
  const sql = readFileSync(file, "utf8").replace(/^\\(un)?restrict .*$/gm, "");
  // whole or not at all; the triggers that make a profile for a new account stay quiet
  psql(["-1", "-c", "set session_replication_role = replica", "-f", "-"], sql);
  console.log(`Put back from ${file}:\n${table()}`);
}
