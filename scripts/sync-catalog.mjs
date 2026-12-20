/**
 * Brings the anime catalog up to date: npm run sync -- [task ...]
 *
 * Needs `NEXT_PUBLIC_SUPABASE_URL` (or `SUPABASE_URL`) and `SUPABASE_SECRET_KEY`.
 * The secret key can do anything in the database. Give it to this job only, as a
 * GitHub secret or in the terminal. Never put it in a file of this project.
 */
import "./load-ts.mjs";

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY first. See README.md.");
  process.exit(2);
}

const { createStore } = await import("@/lib/catalog/store");
const { runSync } = await import("@/lib/catalog/sync");
const { TASKS } = await import("@/lib/catalog/tasks");

const only = process.argv.slice(2);
const names = TASKS.map(({ name }) => name);
const unknown = only.filter((name) => !names.includes(name));
if (unknown.length > 0) {
  console.error(`Unknown: ${unknown.join(", ")}. The tasks are ${names.join(", ")}.`);
  process.exit(2);
}

let reports;
try {
  reports = await runSync({
    store: createStore({ url, key }),
    budgetMs: (Number(process.env.SYNC_BUDGET_MINUTES) || 8) * 60_000,
    only: only.length > 0 ? only : undefined,
  });
} catch (error) {
  console.error(`The sync couldn't go on: ${error.message}`);
  process.exit(1);
}

// One provider that is down is expected now and then. GitHub shows these lines on
// the run, and only a run where nothing worked counts as failed.
for (const { task, error, failuresInARow } of reports.filter(({ ok }) => !ok)) {
  const level = failuresInARow >= 5 ? "error" : "warning";
  console.log(`::${level}::${task} failed, ${failuresInARow} in a row: ${error}`);
}
process.exit(reports.length > 0 && reports.every(({ ok }) => !ok) ? 1 : 0);
