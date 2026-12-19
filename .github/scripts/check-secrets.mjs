/**
 * Looks for sensitive data in commits. Rule: "Never push sensitive data" in
 * .ai/rules/github.md. Run by the hooks in .githooks/ and by CI.
 *
 *   check-secrets.mjs staged                  what is about to be committed
 *   check-secrets.mjs pre-push <remote>       commits about to be pushed (refs on stdin)
 *   check-secrets.mjs commits <base> <head>   every commit in a range
 *
 * Each commit is checked on its own, so a secret that a later commit removes is
 * still caught. Findings never print the matched text: CI logs are public.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const FORBIDDEN_FILES = [
  [/(^|\/)\.env(?!\.example$)(\.[^/]*)?$/, "environment file"],
  [/(^|\/)\.claude\/settings\.local\.json$/, "local Claude settings"],
  [/^(PLAN|TODO|PROGRESS)\.md$/, "local planning file"],
  [/\.(pem|key|p12|pfx|jks|keystore)$/i, "key or certificate file"],
  [/(^|\/)id_(rsa|dsa|ecdsa|ed25519)$/, "SSH private key"],
];

const PERSONAL_EMAIL = "personal email address";

// Copyright notices in the bundled skills name their authors and must stay as
// published. Only the email rule is skipped there; keys are still caught.
const THIRD_PARTY_LICENSE = /^\.claude\/skills\/.+\/(OFL\.txt|LICENSE[^/]*|NOTICE[^/]*)$/;

const FORBIDDEN_TEXT = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY/, "private key"],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, "GitHub token"],
  [/\bgithub_pat_[A-Za-z0-9_]{30,}/, "GitHub token"],
  [/\b(AKIA|ASIA)[0-9A-Z]{16}\b/, "AWS key"],
  [/\bAIza[0-9A-Za-z_-]{35}/, "Google API key"],
  [/\bsk-[A-Za-z0-9_-]{20,}/, "API secret key"],
  [/\b[sr]k_live_[0-9A-Za-z]{16,}/, "Stripe live key"],
  [/\bxox[abprs]-[0-9A-Za-z-]{10,}/, "Slack token"],
  [/\bnpm_[A-Za-z0-9]{36}\b/, "npm token"],
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@"'`]+:[^\s@/"'`$]{4,}@[^\s"'`]+/i, "password in a URL"],
  [
    /(api[_-]?key|secret|token|passwd|password)["']?\s*[:=]\s*["'`][A-Za-z0-9_\-+/=.]{16,}["'`]/i,
    "hard-coded credential",
  ],
  [
    /[A-Za-z0-9._%+-]+@(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|proton|protonmail)\.[a-z]{2,}/i,
    PERSONAL_EMAIL,
  ],
];

// GitHub itself commits as noreply@github.com when merging on the website.
const PRIVATE_EMAIL = /(@users\.noreply\.github\.com|^noreply@github\.com)$/i;
const NO_COMMIT = /^0+$/;

const git = (...args) =>
  execFileSync("git", ["-c", "core.quotepath=false", ...args], {
    encoding: "utf8",
    maxBuffer: 512 * 1024 * 1024,
  });
const lines = (text) => text.split("\n").filter(Boolean);

const problems = new Set();

function checkFiles(where, files) {
  for (const file of files) {
    for (const [pattern, label] of FORBIDDEN_FILES) {
      if (pattern.test(file)) problems.add(`${where}: ${file} (${label})`);
    }
  }
}

function checkPatch(where, patch) {
  let file = "";
  let line = 0;
  let inHunk = false;
  for (const text of patch.split("\n")) {
    if (text.startsWith("diff --git ")) {
      inHunk = false;
    } else if (!inHunk && text.startsWith("+++ ")) {
      file = text.slice(4).replace(/^b\//, "").trim();
    } else if (text.startsWith("@@ ")) {
      inHunk = true;
      line = Number(/\+(\d+)/.exec(text)?.[1] ?? 0);
    } else if (inHunk && text.startsWith("+")) {
      for (const [pattern, label] of FORBIDDEN_TEXT) {
        if (label === PERSONAL_EMAIL && THIRD_PARTY_LICENSE.test(file)) continue;
        if (pattern.test(text.slice(1))) {
          problems.add(`${where}: ${file}:${line} (${label})`);
        }
      }
      line += 1;
    }
  }
}

function checkEmail(where, role, email) {
  if (!PRIVATE_EMAIL.test(email)) {
    problems.add(`${where}: the ${role} email is not a GitHub private address`);
  }
}

function checkStaged() {
  for (const role of ["author", "committer"]) {
    const ident = git("var", `GIT_${role.toUpperCase()}_IDENT`);
    checkEmail("this commit", role, /<([^>]*)>/.exec(ident)?.[1] ?? "");
  }
  checkFiles(
    "staged",
    git("diff", "--cached", "--name-only", "--diff-filter=d", "-z").split("\0").filter(Boolean),
  );
  checkPatch("staged", git("diff", "--cached", "-U0", "--no-color", "--no-ext-diff"));
}

function checkCommits(commits) {
  for (const commit of commits) {
    const where = commit.slice(0, 7);
    const [author, committer, ...message] = git(
      "show", "-s", "--format=%ae%n%ce%n%B", commit,
    ).split("\n");
    checkEmail(where, "author", author);
    checkEmail(where, "committer", committer);
    message.forEach((text) => {
      for (const [pattern, label] of FORBIDDEN_TEXT) {
        if (pattern.test(text)) problems.add(`${where}: commit message (${label})`);
      }
    });

    const tree = ["diff-tree", "--root", "-r", "-m", "--no-commit-id"];
    checkFiles(
      where,
      git(...tree, "--name-only", "--diff-filter=d", "-z", commit).split("\0").filter(Boolean),
    );
    checkPatch(where, git(...tree, "-p", "-U0", "--no-color", "--no-ext-diff", commit));
  }
  return commits.length;
}

/** Commits in head but not in base. An all-zero base means a new branch. */
function commitsBetween(base, head) {
  return lines(git("rev-list", ...(NO_COMMIT.test(base) ? [head] : [`${base}..${head}`])));
}

const [mode, ...args] = process.argv.slice(2);
let checked = "staged changes";

if (mode === "staged") {
  checkStaged();
} else if (mode === "pre-push") {
  const commits = new Set();
  for (const ref of lines(readFileSync(0, "utf8"))) {
    const head = ref.split(" ")[1];
    if (NO_COMMIT.test(head)) continue; // deleting a remote branch
    for (const commit of lines(git("rev-list", head, "--not", `--remotes=${args[0]}`))) {
      commits.add(commit);
    }
  }
  checked = `${checkCommits([...commits])} commit(s)`;
} else if (mode === "commits" && args.length === 2) {
  checked = `${checkCommits(commitsBetween(args[0], args[1]))} commit(s)`;
} else {
  console.error("Usage: check-secrets.mjs staged | pre-push <remote> | commits <base> <head>");
  process.exit(2);
}

if (problems.size > 0) {
  console.error(`Sensitive data check failed (${checked}):\n`);
  for (const problem of problems) console.error(`  ${problem}`);
  console.error(
    "\nRemove the data instead of bypassing this check. Rule: .ai/rules/github.md" +
      "\nFor an email problem, use the private address from https://github.com/settings/emails:" +
      '\n  git config user.email "<id>+<username>@users.noreply.github.com"',
  );
  process.exit(1);
}
console.log(`Sensitive data check passed (${checked}).`);
