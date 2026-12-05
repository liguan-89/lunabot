import { describe, expect, it } from "vitest";
import {
  buildScan,
  classifyCommit,
  normalizeTitle,
  parseGitLog,
  renderMarkdown,
} from "./upstream-intake.mjs";

function commit(subject, files, fileStatus = {}) {
  return {
    hash: "1234567890abcdef",
    short: "1234567890",
    date: "2026-11-29",
    subject,
    files,
    fileStatus,
  };
}

describe("upstream intake classification", () => {
  it("marks a security fix on a fork-owned high-risk path as a P0 candidate", () => {
    const result = classifyCommit(commit("fix(bot-box): keep a broker grant inside its path", ["server/bot-box/broker.ts"]));
    expect(result).toEqual({ bucket: "p0-candidate", reasons: ["high-risk-title", "high-risk-path"] });
  });

  it("skips fixes for engines this fork deleted", () => {
    const result = classifyCommit(commit("fix(claude): keep a credential 0600", ["server/drivers/claude.ts"]));
    expect(result).toEqual({ bucket: "obvious-skip", reasons: ["deleted-engine"] });
  });

  it("skips docs and tests even when their title sounds dangerous", () => {
    const result = classifyCommit(commit("Docs: Qt apps crash during device churn", ["docs/verification/README.md"]));
    expect(result).toEqual({ bucket: "obvious-skip", reasons: ["non-product-only"] });
  });

  it("skips modifications to pre-existing files this fork does not have", () => {
    const result = classifyCommit(
      commit("fix(files): refuse key formats the guard missed", ["server/outside-file-guard.ts"], { "server/outside-file-guard.ts": "M" }),
      () => false,
    );
    expect(result).toEqual({ bucket: "obvious-skip", reasons: ["missing-in-fork"] });
  });

  it("does not skip an added upstream file merely because the fork does not have it yet", () => {
    const result = classifyCommit(
      commit("Add outside-workspace file guards", ["server/outside-file-guard.ts"], { "server/outside-file-guard.ts": "A" }),
      () => false,
    );
    expect(result.bucket).not.toBe("obvious-skip");
  });

  it("skips train dropouts and CI-scope-only changes", () => {
    expect(classifyCommit(commit("Drop #7857 from the train: main fixed the same race", ["electron/main.mjs"]))).toEqual({ bucket: "obvious-skip", reasons: ["non-product-title"] });
    expect(classifyCommit(commit("CI scope: run the credential test with locale tests", ["scripts/ci-scope.mjs"]))).toEqual({ bucket: "obvious-skip", reasons: ["non-product-only"] });
  });

  it("keeps ordinary runtime fixes in the P1 queue", () => {
    const result = classifyCommit(commit("fix(rooms): wake a stale speaker", ["server/runtime-coordinator.ts"]));
    expect(result).toEqual({ bucket: "p1-candidate", reasons: ["fix-fork-path"] });
  });

  it("keeps feature-like commits out of the fix queues", () => {
    const result = classifyCommit(commit("feat(chat): add slash commands", ["src/components/Composer.tsx"]));
    expect(result).toEqual({ bucket: "p2-feature", reasons: ["feature-title"] });
  });
});

describe("upstream intake scan assembly", () => {
  it("normalizes issue suffixes for duplicate detection", () => {
    expect(normalizeTitle("fix(routines): same failure (#1234)")).toBe(normalizeTitle("fix(routines): same failure"));
  });

  it("marks repeated normalized titles as duplicates", () => {
    const scan = buildScan({
      since: "a".repeat(40),
      to: "b".repeat(40),
      totalCount: 2,
      mergeCount: 0,
      commits: [
        { ...commit("fix(routines): same failure", ["server/routines.ts"]), hash: "1".repeat(40), short: "1111111111" },
        { ...commit("fix(routines): same failure (#12)", ["server/routines.ts"]), hash: "2".repeat(40), short: "2222222222" },
      ],
    });
    expect(scan.commits[1].duplicateOf).toBe("1111111111");
  });

  it("renders the exact frozen range and P0 table", () => {
    const scan = buildScan({
      since: "a".repeat(40),
      to: "b".repeat(40),
      totalCount: 1,
      mergeCount: 0,
      generatedAt: "2026-11-29T00:00:00.000Z",
      commits: [commit("fix(files): prove an attachment folder before deleting it", ["server/attachments.ts"])],
    });
    const markdown = renderMarkdown(scan);
    expect(markdown).toContain(`\`${"a".repeat(40)}\` → \`${"b".repeat(40)}\``);
    expect(markdown).toContain("P0 candidate 1");
    expect(markdown).toContain("fix(files): prove an attachment folder before deleting it");
  });
});

describe("git log parsing", () => {
  it("parses name-status records, including rename destinations", () => {
    const text = "@@COMMIT@@abcdef123456\x00abcdef1234\x002026-11-29\x00fix: sample\nM\tserver/a.ts\nR100\tserver/old.ts\tserver/new.ts\n";
    expect(parseGitLog(text)).toEqual([{
      hash: "abcdef123456",
      short: "abcdef1234",
      date: "2026-11-29",
      subject: "fix: sample",
      files: ["server/a.ts", "server/new.ts"],
      fileStatus: { "server/a.ts": "M", "server/new.ts": "R" },
    }]);
  });
});
