/**
 * Checks commit messages and pull request titles against .ai/rules/github.md.
 *
 *   check-conventions.mjs commits <base> <head>
 *   check-conventions.mjs title "<title>"
 *   check-conventions.mjs suggest-title <branch> [<base> <head>]
 *
 * The allowed types are read from the "Types" list in that file, so the rule
 * and the check can't drift apart.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const RULES = new URL("../../.ai/rules/github.md", import.meta.url);
const BRANCH_TYPES = { feature: "feat", hotfix: "fix" };
const TRAILER = /^(co-authored-by|signed-off-by|reviewed-by|refs|closes|fixes)(:| #)/i;

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

function readTypes() {
  const all = readFileSync(RULES, "utf8").split(/\r?\n/);
  const start = all.indexOf("- Types:");
  const types = [];
  for (const line of start < 0 ? [] : all.slice(start + 1)) {
    const type = /^ {2}- `([a-z]+)`: /.exec(line)?.[1];
    if (!type) break;
    types.push(type);
  }
  if (types.length === 0) throw new Error("No commit types found in .ai/rules/github.md");
  return types;
}

const types = readTypes();
const FORMAT = new RegExp(`^(${types.join("|")})(\\([a-z0-9-]+\\))?!?: \\S.*$`);

function subjectProblem(subject) {
  if (/[A-Z]/.test(subject)) return "has capital letters";
  if (!FORMAT.test(subject)) {
    return `is not "<type>(<scope>): <description>" with one of: ${types.join(", ")}`;
  }
  return null;
}

function commitMessages(base, head) {
  const range = /^0+$/.test(base) ? head : `${base}..${head}`;
  return git("log", "--no-merges", "--reverse", "--format=%h%x00%s%x00%b%x01", range)
    .split("\x01")
    .map((entry) => entry.trimStart().split("\0"))
    .filter(([hash]) => hash)
    .map(([hash, subject, body]) => ({ hash, subject, body }));
}

function checkCommits(base, head) {
  const commits = commitMessages(base, head);
  const problems = [];
  for (const { hash, subject, body } of commits) {
    const problem = subjectProblem(subject);
    if (problem) problems.push(`${hash} "${subject}" ${problem}`);
    const details = body.split("\n").filter((line) => line.trim() && !TRAILER.test(line));
    if (details.length === 0) problems.push(`${hash} "${subject}" has no body`);
  }
  return { problems, checked: `${commits.length} commit message(s)` };
}

/** The only commit's subject, or a title made from the branch name. */
function suggestTitle(branch, base, head) {
  if (base && head) {
    const commits = commitMessages(base, head);
    if (commits.length === 1 && !subjectProblem(commits[0].subject)) return commits[0].subject;
  }
  const [, prefix, rest] = /^([a-z]+)\/(?:\d+-)?(.+)$/.exec(branch.toLowerCase()) ?? [];
  const type = BRANCH_TYPES[prefix] ?? prefix;
  const title = `${type}: ${(rest ?? "").replace(/[-_/]+/g, " ").trim()}`;
  return rest && !subjectProblem(title) ? title : null;
}

function finish({ problems, checked }) {
  if (problems.length > 0) {
    console.error("Convention check failed. Rule: .ai/rules/github.md\n");
    for (const problem of problems) console.error(`  ${problem}`);
    process.exit(1);
  }
  console.log(`Convention check passed (${checked}).`);
}

const [mode, ...args] = process.argv.slice(2);
if (mode === "commits" && args.length === 2) {
  finish(checkCommits(args[0], args[1]));
} else if (mode === "title" && args.length === 1) {
  const problem = subjectProblem(args[0]);
  finish({ problems: problem ? [`"${args[0]}" ${problem}`] : [], checked: "title" });
} else if (mode === "suggest-title" && args.length >= 1) {
  const title = suggestTitle(...args);
  if (!title) {
    console.error(`Can't make a title from the branch name "${args[0]}".`);
    process.exit(1);
  }
  console.log(title);
} else {
  console.error(
    'Usage: check-conventions.mjs commits <base> <head> | title "<title>" | suggest-title <branch> [<base> <head>]',
  );
  process.exit(2);
}
