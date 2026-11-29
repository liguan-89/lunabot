#!/usr/bin/env node
// Inventory upstream commits for a frozen range and turn them into a review
// queue. The scanner never cherry-picks: it classifies by title and touched
// paths, then writes a Markdown audit draft plus optional machine-readable
// JSON for the next manual pass. Usage:
//
//   node scripts/upstream-intake.mjs --since <sha> [--to upstream/main]
//     [--out docs/plans/upstream-intake.md] [--json /tmp/intake.json] [--fetch]

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const STRONG_P0_TITLE = [
  /\b(?:security|secret|credential|token|api key|provider key|vault|redact|leak|permission|privilege|sandbox|seccomp|bot-box|safety-floor|backup|restore|data loss|overwrite|corrupt)\b/i,
  /\b(?:crash|deadlock)\b/i,
  /\brefuse\b[^.?!]*\b(?:path|file name|key format)\b/i,
  /\bprove\b[^.?!]*\bfolder\b/i,
  /\b0600\b|\bloose modes\b/i,
];

const FIX_TITLE = /^(?:fix(?:\([^)]*\))?[:!]?\b|Fix\b|perf(?:\([^)]*\))?:\b)/;
const FEATURE_TITLE = /^(?:feat(?:\([^)]*\))?[:!]?\b|Add\b|Introduce\b|Support\b|Let\b|Enable\b)/;
const NON_PRODUCT_TITLE = /^(?:docs(?:\([^)]*\))?:|test(?:\([^)]*\))?:|chore\(release\)|chore:\s*release|Locales:|i18n(?:\([^)]*\))?:|Merge\b|train:|Train\b|Drop #\d+|Keep\b.*(?:line|cap|ratchet)|Catalog goldens)/i;

const HIGH_RISK_PATH = [
  /^server\/bot-box\//,
  /^server\/safety-floor(?:\.|\/|$)/,
  /^shared\/redact(?:\.|\/|$)/,
  /^server\/workspace-backup/,
  /^server\/backup/,
  /^server\/vault/,
  /^server\/files(?:\.|\/|$)/,
  /^server\/attachments(?:\.|\/|$)/,
  /^server\/permission/,
  /^server\/secrets?(?:\.|\/|$)/,
  /^server\/config\.ts$/,
  /^server\/outside-file-guard/,
  /^server\/zip-archive/,
  /^server\/auto-approve/,
  /^server\/container-workspace/,
  /^server\/task-workspace-retention/,
  /^server\/tool-summary/,
  /^server\/credential/,
  /^server\/provider-key/,
  /^server\/remote-teammates/,
  /^electron\/credential/,
  /^companion\/src\/proxy\.ts$/,
];

const FORK_RELEVANT_PATH = [
  /^server\/drivers\/(?:pi|openai|openai-compat)/,
  /^server\/(?:host|runtime|browser|bot-box|data|email|memory|routes|companion|phone)/,
  /^server\/(?:index|store|routines|runtime-coordinator|workspace-backup|files|attachments|safety-floor|vault|config)\.ts$/,
  /^server\/routes\//,
  /^companion\//,
  /^electron\//,
  /^shared\//,
];

const UPSTREAM_ONLY_PATH = [
  /^packages\/phone-protocol\//,
  /^server\/app-settings\//,
  /^server\/themes\//,
  /^server\/burst\//,
  /^server\/perf\//,
  /^server\/cloud-browser\//,
  /^server\/boat\.ts$/,
  /^src\/lib\/(?:e2e|relay-server)(?:\/|\.)/,
];

const NON_PRODUCT_PATH = [
  /(?:^|\/)[^/]*\.test\.[^/]+$/,
  /(?:^|\/)[^/]*\.e2e\.test\.[^/]+$/,
  /(?:^|\/)goldens(?:\/|$)/,
  /^docs\//,
  /^\.github\//,
  /^src\/locales\//,
  /^scripts\/testing\//,
  /^scripts\/ci-scope\.mjs$/,
];

export function isDeletedEnginePath(file) {
  if (!file.startsWith("server/drivers/")) return false;
  if (file.startsWith("server/drivers/acp/")) {
    return !/\/(?:quiet-status|version-probe)\.ts$/.test(file);
  }
  return /^server\/drivers\/(?:claude|codex|gemini|antigravity|cline|vibe|mistral|omp)(?:\/|\.|-|$)/.test(file);
}

function matchesAny(file, patterns) {
  return patterns.some((pattern) => pattern.test(file));
}

export function normalizeTitle(subject) {
  return subject
    .toLowerCase()
    .replace(/\s*\(?#\d+\)?\s*/g, " ")
    .replace(/^(fix|feat|perf|test|docs|chore)(\([^)]*\))?:?\s*/i, "")
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function subsystemOf(files) {
  const productive = files.filter((file) => !matchesAny(file, NON_PRODUCT_PATH));
  const source = productive[0] ?? files[0] ?? "(no files)";
  const parts = source.split("/");
  if (["server", "src", "electron", "packages", "shared", "companion", "connector"].includes(parts[0])) {
    return parts.length > 1 ? `${parts[0]}/${parts[1]}` : parts[0];
  }
  return parts[0];
}

export function classifyCommit({ subject, files, fileStatus = {} }, exists = () => true) {
  const productive = files.filter((file) => !matchesAny(file, NON_PRODUCT_PATH));
  const relevant = productive.length ? productive : files;
  const relevantEntries = relevant.map((file) => ({ file, status: fileStatus[file] ?? "M" }));
  const onlyDeletedEngines = relevant.length > 0 && relevant.every(isDeletedEnginePath);
  const onlyUpstreamOnly = relevant.length > 0 && relevant.every((file) => matchesAny(file, UPSTREAM_ONLY_PATH));
  const onlyNonProduct = productive.length === 0;
  const allMissingPreexisting = relevantEntries.length > 0 && relevantEntries.every(({ file, status }) => status !== "A" && !exists(file));
  const highRiskPath = relevant.some((file) => matchesAny(file, HIGH_RISK_PATH));
  const forkRelevant = relevant.some((file) => matchesAny(file, FORK_RELEVANT_PATH));
  const strongP0 = STRONG_P0_TITLE.some((pattern) => pattern.test(subject));
  const fix = FIX_TITLE.test(subject);

  if (onlyDeletedEngines) {
    return { bucket: "obvious-skip", reasons: ["deleted-engine"] };
  }
  if (onlyUpstreamOnly) {
    return { bucket: "obvious-skip", reasons: ["upstream-only-module"] };
  }
  if (allMissingPreexisting) {
    return { bucket: "obvious-skip", reasons: ["missing-in-fork"] };
  }
  if (onlyNonProduct || NON_PRODUCT_TITLE.test(subject)) {
    return { bucket: "obvious-skip", reasons: [onlyNonProduct ? "non-product-only" : "non-product-title"] };
  }
  if (strongP0 || (fix && highRiskPath)) {
    const reasons = [];
    if (strongP0) reasons.push("high-risk-title");
    if (highRiskPath) reasons.push("high-risk-path");
    return { bucket: "p0-candidate", reasons };
  }
  if (fix) {
    return { bucket: "p1-candidate", reasons: [forkRelevant ? "fix-fork-path" : "fix-other-path"] };
  }
  if (FEATURE_TITLE.test(subject)) {
    return { bucket: "p2-feature", reasons: ["feature-title"] };
  }
  return { bucket: "needs-review", reasons: ["unclassified"] };
}

export function parseGitLog(text) {
  const commits = [];
  for (const block of text.split("\n@@COMMIT@@")) {
    if (!block.trim()) continue;
    const [head, ...fileLines] = block.split("\n");
    const [hash, short, date, subject] = head.replace(/^@@COMMIT@@/, "").split("\0");
    if (!hash || !short || !date || !subject) throw new Error("malformed git log record");
    const entries = fileLines.map((line) => {
      const fields = line.trim().split("\t");
      if (fields.length < 2) return null;
      const status = fields[0];
      const path = status.startsWith("R") || status.startsWith("C") ? fields[2] : fields[1];
      return path ? { status: status[0], path } : null;
    }).filter(Boolean);
    commits.push({
      hash, short, date, subject,
      files: entries.map((entry) => entry.path),
      fileStatus: Object.fromEntries(entries.map((entry) => [entry.path, entry.status])),
    });
  }
  return commits;
}

function git(args, cwd, options = {}) {
  return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });
}

function collectCommits(since, to, cwd) {
  const range = `${since}..${to}`;
  const output = git([
    "log", "--reverse", "--no-merges", "--name-status", "--date=short",
    "--format=@@COMMIT@@%H%x00%h%x00%ad%x00%s", range,
  ], cwd);
  return parseGitLog(output);
}

export function buildScan({ since, to, commits, totalCount, mergeCount, generatedAt = new Date().toISOString(), exists = () => true }) {
  const seen = new Map();
  const classified = commits.map((commit) => {
    const normalized = normalizeTitle(commit.subject);
    const duplicateOf = normalized ? seen.get(normalized) : undefined;
    if (normalized && !duplicateOf) seen.set(normalized, commit.short);
    return {
      ...commit,
      subsystem: subsystemOf(commit.files),
      ...classifyCommit(commit, exists),
      ...(duplicateOf ? { duplicateOf } : {}),
    };
  });
  const counts = {
    total: totalCount,
    merges: mergeCount,
    nonmerge: classified.length,
    byBucket: Object.groupBy(classified, (commit) => commit.bucket),
  };
  for (const [bucket, rows] of Object.entries(counts.byBucket)) counts.byBucket[bucket] = rows.length;
  const subsystems = {};
  for (const commit of classified) {
    const key = `${commit.bucket}:${commit.subsystem}`;
    subsystems[key] = (subsystems[key] ?? 0) + 1;
  }
  return { schemaVersion: 1, generatedAt, since, to, counts, subsystems, commits: classified };
}

function esc(value) {
  return String(value).replaceAll("|", "\\|");
}

function rowsFor(commits, limit = Infinity) {
  return commits.slice(0, limit).map((commit) => {
    const files = commit.files.filter((file) => !matchesAny(file, NON_PRODUCT_PATH)).slice(0, 4).join("<br>");
    const duplicate = commit.duplicateOf ? `<br>dup:${commit.duplicateOf}` : "";
    return `| \`${commit.short}\` | ${commit.date} | ${esc(commit.subsystem)} | ${esc(commit.subject)}${duplicate} | ${esc(files)} |`;
  });
}

export function renderMarkdown(scan) {
  const byBucket = (bucket) => scan.commits.filter((commit) => commit.bucket === bucket);
  const p0 = byBucket("p0-candidate");
  const p1 = byBucket("p1-candidate");
  const p2 = byBucket("p2-feature");
  const review = byBucket("needs-review");
  const skip = byBucket("obvious-skip");
  const subsystemLines = Object.entries(scan.subsystems)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 30)
    .map(([key, count]) => `| ${esc(key.replace(":", " | ", 1))} | ${count} |`);
  return `# upstream intake scan（机器初筛）\n\n` +
    `- 窗口：\`${scan.since}\` → \`${scan.to}\`\n` +
    `- 生成时间：${scan.generatedAt}\n` +
    `- 提交数：total ${scan.counts.total} / non-merge ${scan.counts.nonmerge} / merge ${scan.counts.merges}\n` +
    `- 初筛：P0 candidate ${p0.length} / P1 candidate ${p1.length} / P2 feature ${p2.length} / needs-review ${review.length} / obvious-skip ${skip.length}\n\n` +
    `> 这只是标题+路径的机器初筛，不是摘取结论。P0 必须逐条 \`git show\` 复核补丁本体、fork 落点和是否已有等价实现。\n\n` +
    `## P0 candidates（先审）\n\n` +
    `| commit | date | subsystem | subject | productive files |\n| --- | --- | --- | --- | --- |\n` +
    `${rowsFor(p0).join("\n") || "| — | — | — | none | — |"}\n\n` +
    `## subsystem 分布（前 30）\n\n` +
    `| bucket | subsystem | commits |\n| --- | --- | ---: |\n${subsystemLines.join("\n")}\n\n` +
    `## P1 candidates（显式 fix，按 subsystem 分组复审）\n\n` +
    `| commit | date | subsystem | subject | productive files |\n| --- | --- | --- | --- | --- |\n` +
    `${rowsFor(p1, 160).join("\n") || "| — | — | — | none | — |"}\n\n` +
    `## P2 / needs-review 标题（功能评审入口，截断到 160 条）\n\n` +
    [...p2, ...review].slice(0, 160).map((commit) => `- \`${commit.short}\` ${commit.date} **${commit.bucket}** ${commit.subject}`).join("\n") +
    `\n`;
}

function parseArgs(argv) {
  const options = { to: "upstream/main" };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--fetch") options.fetch = true;
    else if (["--since", "--to", "--out", "--json"].includes(arg)) options[arg.slice(2)] = argv[++index];
    else if (arg === "--help" || arg === "-h") options.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return options;
}

function usage() {
  return "usage: node scripts/upstream-intake.mjs --since <sha> [--to upstream/main] [--out file.md] [--json file.json] [--fetch]";
}

export function run(argv, cwd = process.cwd()) {
  const options = parseArgs(argv);
  if (options.help) return { text: `${usage()}\n` };
  if (!options.since) throw new Error(`missing --since\n${usage()}`);
  const root = git(["rev-parse", "--show-toplevel"], cwd).trim();
  if (options.fetch) git(["fetch", "upstream", "main"], root, { stdio: "inherit" });
  const since = git(["rev-parse", options.since], root).trim();
  const to = git(["rev-parse", options.to], root).trim();
  const ancestry = spawnSync("git", ["merge-base", "--is-ancestor", since, to], { cwd: root });
  if (ancestry.status !== 0) throw new Error(`${options.since} is not an ancestor of ${options.to}`);
  const range = `${since}..${to}`;
  const totalCount = Number(git(["rev-list", "--count", range], root).trim());
  const mergeCount = Number(git(["rev-list", "--merges", "--count", range], root).trim());
  const exists = (file) => existsSync(join(root, file));
  const scan = buildScan({ since, to, commits: collectCommits(since, to, root), totalCount, mergeCount, exists });
  const markdown = renderMarkdown(scan);
  if (options.out) {
    mkdirSync(dirname(resolve(root, options.out)), { recursive: true });
    writeFileSync(resolve(root, options.out), markdown);
  }
  if (options.json) {
    mkdirSync(dirname(resolve(root, options.json)), { recursive: true });
    writeFileSync(resolve(root, options.json), `${JSON.stringify(scan, null, 2)}\n`);
  }
  return { scan, markdown, text: options.out ? `wrote ${options.out}\n` : markdown };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    process.stdout.write(run(process.argv.slice(2)).text);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
