/**
 * Both values are public by design: the publishable key only grants what the
 * row level security policies allow. Never put the secret key or the database
 * password here, since NEXT_PUBLIC_ values are built into the browser code.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** Null until Supabase is set up. The site then works for guests only, without My List. */
export const supabaseConfig = url && key ? { url, key } : null;
