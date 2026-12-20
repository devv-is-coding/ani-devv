import type { SourceError } from "@/lib/anime/errors";

import type { CatalogStore, TaskStatus } from "./store";
import { TASKS, minutesOf, type Task, type TaskResult } from "./tasks";

/**
 * One run of the sync: does the tasks that are due, notes how each went, and
 * stops in time. Whatever is left goes on in the next run.
 */
export interface SyncOptions {
  store: CatalogStore;
  /** Stop after this long. */
  budgetMs: number;
  /** Only these tasks, whether they are due or not. */
  only?: string[];
  tasks?: readonly Task[];
  log?: (line: string) => void;
}

export interface TaskReport {
  task: string;
  ok: boolean;
  result?: TaskResult;
  error?: string;
  failuresInARow: number;
}

const MINUTE = 60_000;
const MAX_WAIT = 6 * 60 * MINUTE;
/** Enough to start something useful. */
const MIN_LEFT = 20_000;

const fresh = ({ name, provider }: Task): TaskStatus => ({
  task: name,
  provider,
  last_attempt: null,
  last_success: null,
  next_due: null,
  changed_at: null,
  updated: 0,
  added: 0,
  failed_requests: 0,
  rate_limited: 0,
  failures_in_a_row: 0,
  state: {},
  error: null,
});

/**
 * When a task that failed is tried again: after 10 minutes, then 20, then 40, but
 * never later than it would have run anyway. A provider that says how long to wait
 * is given that long.
 */
export function retryAfterMs(
  failures: number,
  usualMinutes: number,
  error?: Partial<SourceError>,
): number {
  const usual = Math.max(usualMinutes, 10) * MINUTE;
  const wait = Math.min(10 * MINUTE * 2 ** (failures - 1), usual, MAX_WAIT);
  return Math.max(wait, (error?.retryAfter ?? 0) * 1000);
}

const requests = (task: Task) => {
  const stats = task.clients.map((client) => client.stats());
  return {
    failed: stats.reduce((total, { failed }) => total + failed, 0),
    limited: stats.reduce((total, { rateLimited }) => total + rateLimited, 0),
  };
};

export async function runSync({
  store,
  budgetMs,
  only,
  tasks = TASKS,
  log = console.log,
}: SyncOptions): Promise<TaskReport[]> {
  const end = Date.now() + budgetMs;
  const timeLeft = () => end - Date.now();
  const before = new Map((await store.readSync()).map((row) => [row.task, row]));
  const reports: TaskReport[] = [];

  for (const task of tasks) {
    if (only && !only.includes(task.name)) continue;
    if (!only && task.enabled && !task.enabled()) continue;
    const last = before.get(task.name) ?? fresh(task);
    // Half a minute early is fine: runs don't start on the exact second.
    const due = only || !last.next_due || Date.parse(last.next_due) <= Date.now() + 30_000;
    if (!due) continue;
    if (timeLeft() < MIN_LEFT) {
      log(`${task.name}: no time left, goes on in the next run`);
      continue;
    }

    const minutes = minutesOf(task.name.toUpperCase(), task.minutes);
    const startedAt = Date.now();
    const start = requests(task);
    const seconds = () => Math.round((Date.now() - startedAt) / 1000);
    const row: TaskStatus = {
      ...last,
      provider: task.provider,
      last_attempt: new Date(startedAt).toISOString(),
    };

    try {
      const context = { store, now: new Date(startedAt), timeLeft };
      const result = await task.run(context, last.state ?? {});
      const { updated = 0, added = 0, removed = 0, done = true } = result;
      const changed = result.changed ?? updated + added + removed > 0;
      const finished = new Date().toISOString();
      row.last_success = finished;
      row.next_due = new Date(startedAt + (done ? minutes * MINUTE : 0)).toISOString();
      if (changed) row.changed_at = finished;
      row.updated = updated;
      row.added = added;
      row.failures_in_a_row = 0;
      row.state = result.state ?? {};
      row.error = null;
      reports.push({ task: task.name, ok: true, result, failuresInARow: 0 });
      const notes = [
        `${updated} updated, ${added} added in ${seconds()}s`,
        removed > 0 ? `${removed} deleted titles taken out` : null,
        result.note,
        done ? null : "more to do",
      ];
      log(`${task.name}: ${notes.filter(Boolean).join(", ")}`);
    } catch (error) {
      const failures = last.failures_in_a_row + 1;
      const message = (error instanceof Error ? error.message : String(error)).slice(0, 300);
      const wait = retryAfterMs(failures, minutes, error as Partial<SourceError>);
      row.next_due = new Date(Date.now() + wait).toISOString();
      row.failures_in_a_row = failures;
      row.error = message;
      reports.push({ task: task.name, ok: false, error: message, failuresInARow: failures });
      log(`${task.name}: FAILED after ${seconds()}s, ${failures} in a row: ${message}`);
    }

    const after = requests(task);
    row.failed_requests = after.failed - start.failed;
    row.rate_limited = after.limited - start.limited;
    await store.writeSync(row);
  }
  return reports;
}
