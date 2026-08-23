/**
 * Optional cloud-sync configuration.
 *
 * Leave both blank to run Tsundoku fully local-first (no accounts, no
 * backend, nothing that can ever go down or "pause"). Fill these in only
 * after running supabase/schema.sql against your own free Supabase
 * project, and the app will offer an optional "sync across devices"
 * sign-in without ever requiring it.
 *
 * SUPABASE_ANON_KEY is meant to be public — it ships in the browser
 * bundle by design. Row Level Security (defined in schema.sql) is what
 * actually protects user data, not keeping this key secret.
 */
export const SUPABASE_URL = "https://lgrasmenflrjrbqnphwh.supabase.co";
export const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxncmFzbWVuZmxyanJicW5waHdoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODcyOTI3MTIsImV4cCI6MjEwMjg2ODcxMn0.nGrPmkT2rLHwsiziFH33IOJ6nZxlVR2kxHyr3tEnNWc";

export const CLOUD_SYNC_ENABLED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
