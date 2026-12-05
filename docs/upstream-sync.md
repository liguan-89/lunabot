# Absorbing upstream into this fork

本 fork 与 `milind-soni/OpenMausBot` 没有共同 git 祖先，`git merge upstream/main`
没有 merge-base，不能作为常规同步机制。

自 2026-11-29 起，日常吸收机制统一为 **选择性 intake**：

1. 冻结 upstream exact SHA 窗口；
2. 用 `scripts/upstream-intake.mjs` 做标题 + 路径 + fork 落点初筛；
3. 人工按 P0/P1/P2 审计；
4. 对适用修复做 cherry-pick 或等价移植；
5. 对不适用、已存在、缺落点或需前置链的项目明确记录 decision。

操作手册、当前水位、SLA 与追平波次见
[`docs/upstream-ledger.md`](./upstream-ledger.md)。首轮 backlog 机器初筛见
[`docs/plans/2026-11-29-upstream-0187-intake.md`](./plans/2026-11-29-upstream-0187-intake.md)。

## 不再使用整树 content rebase

本文曾经描述的“把 fork diff 重放到 upstream 整树、再 reset main”的流程已经退役，
原因：

- 它会把上游大量 fork 已明确删除或不采用的模块一并带入；
- 它无法表达“这个上游修复已摘 / 已判跳 / 已有等价”的逐组决策；
- 它要求重置 `main`，与本仓库并行 worktree、小步 PR、发布门禁的工作方式冲突；
- 近三轮 upstream 审计已经证明窗口审计 + 手术式摘取更适合当前 fork。

历史上的整树流程只作为考古资料保留在 git 历史中。除非未来另立架构决策并写明新的
merge-base 策略，否则不要按旧流程执行 `git reset --hard` 或整树替换。

## 快速命令

```sh
git fetch upstream main
TO=$(git ls-remote upstream refs/heads/main | awk '{print $1}')
node scripts/upstream-intake.mjs \
  --since <lastAuditedUpstreamSha-or-auditFloorSha> \
  --to "$TO" \
  --out docs/plans/$(date +%F)-upstream-intake.md \
  --json /tmp/upstream-intake.json
```

扫描只生成审计草稿；禁止把机器分类直接当作 cherry-pick 清单。
