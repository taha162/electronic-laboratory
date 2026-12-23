/**
 * The backend, if there is one. Both values are public by design: they name the project, and what
 * they open is decided by the policies of the database (supabase/migrations). Without them the lab is
 * what it always was: one page that needs nobody.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
export const CLOUD = url && key ? { url, key } : null;
