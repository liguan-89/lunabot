# upstream 吸收台账与操作手册

本 fork 与 `milind-soni/OpenMausBot` 没有共同 git 祖先，常规机制不是
`git merge upstream/main`，而是：**冻结 exact SHA 窗口 → 机器初筛 → 人工审计 →
cherry-pick / 等价移植 / 明确判跳**。本文件是该流程的台账；过时的整树同步叙事只保留在
git 历史里。

## 当前水位

| 字段 | 当前值 | 含义 |
| --- | --- | --- |
| `auditFloorSha` | `f02fb41cd399932ac4b070b76edc1eff50cdaa04` | 追平 backlog 的保守下界（v0.1.177 合入上游 main 的 merge 提交；扫描区间不含它） |
| `currentTargetSha` | `24e7f2d59632bb0be890b84c72131a7d053020a8` | 本轮追平冻结的上游 main 终点（2026-12-04 核对远端一致） |
| `lastAuditedUpstreamSha` | `unknown` | 上一轮 0176 审计未钉精确上游终点；首轮 0187 人工审计完成后才改写为 exact SHA |
| `lastLandedUpstreamSha` | `n/a` | fork 是选择性吸收，没有单一“已落取到某上游提交”的全局水位；按审计文档逐组记录 |
| `lastMachineScanAt` | `2026-12-04` | 本轮机器初筛日期 |
| `firstBacklogScan` | `docs/plans/2026-11-29-upstream-0187-intake.md` | 当前 backlog 的机器初筛草稿（不是摘取结论） |

> `lastAuditedUpstreamSha = unknown` 是有意保留的风险标记：不要用 release 分支点反推它，
> 那会把发布分支切出前的旧提交虚增进窗口。只有“窗口内每个非 merge 提交都有明确决策”后，
> 才能把该窗口终点写成新的 `lastAuditedUpstreamSha`。

## 分级与 SLA

| 级别 | 范围 | 节奏 / SLA |
| --- | --- | --- |
| P0 candidate | 安全、密钥、沙箱、权限、数据丢失、备份损坏、崩溃等候选 | 扫描后 24 小时内逐条人工复核；确认适用后 48 小时内出 hotfix PR 或写明缓解/判跳理由 |
| P1 candidate | 稳定性、运行时正确性、pi/openaiCompat、companion、electron、browser、文件/附件、房间/例程 bugfix | 每周一/三/五评审；确认相关后 7 天内吸收、等价移植或记录判跳 |
| P2 feature | 新功能与大件重构 | 每周五产品评审；每周最多 1–2 个进入设计，不阻塞修复轨 |
| needs-review | 标题和路径无法可靠分类 | 随 P1 评审清空；不得长期堆积成“没看过” |
| obvious-skip | 已删驱动、上游独有模块、纯 docs/test/CI/locales、fork 无落点的修改 | 机器预判跳；人工只抽查规则是否误杀 |

P0/P1/P2 都是**人工复核队列**，不是自动摘取结论。宁可让 P0 candidate 稍多，也不能漏掉
祈使句标题描述的安全硬化。

## 每日扫描流程

建议每天 09:30 跑一次。扫描只产生情报，不改产品代码。

```sh
# 在独立 worktree 中执行；不要在有脏文件的主线目录操作
git fetch upstream main
TO=$(git ls-remote upstream refs/heads/main | awk '{print $1}')
node scripts/upstream-intake.mjs \
  --since <lastAuditedUpstreamSha-or-auditFloorSha> \
  --to "$TO" \
  --out docs/plans/$(date +%F)-upstream-intake.md \
  --json /tmp/upstream-intake.json
```

执行规则：

1. `--to` 必须冻结为 exact SHA；禁止用会移动的 `upstream/main` 作为审计结论终点。
2. `--since` 是**开区间下界**。日常扫描用上次完成人工审计的 exact SHA；当前追平 backlog
   用 `auditFloorSha`。
3. Markdown 草稿可入库；大 JSON 主要供机器复核和后续自动化使用，除非审计报告明确引用，
   否则放 `/tmp` 或本地产物目录即可。
4. 扫描后先审 `p0-candidate`，再看 `needs-review` 是否有误判的高风险项；不要按提交顺序盲审。
5. train 中同补丁重复 hash 由脚本的 `duplicateOf` 标注，人工按净效果审一组，不重复计数。

## 人工审计记录格式

每组至少记录：

```text
upstream hash(es)
normalized title / theme
decision: pick | port | skip | defer | already-present | missing-in-fork
reason
fork landing files
verification
```

决策含义：

- `pick`：直接 cherry-pick 内容提交；
- `port`：不能净摘，按 fork 结构做等价移植；
- `skip`：明确不适用；
- `defer`：有价值但依赖前置链，转入功能/结构评审；
- `already-present`：fork 已有等价实现；
- `missing-in-fork`：fork 当前没有落点。它是落点事实，不等于永久不重要。

## cherry-pick 与移植纪律

1. 内容提交直接摘；merge 壳默认跳。
2. 只有 merge 本身承载外部 PR 内容时才考虑 `git cherry-pick -m 1`。
3. 成组提交按净效果摘；不要在中间态上编译/验证。
4. fork 已删除引擎（claude/codex/gemini/antigravity/cline/vibe/mistral/omp 及绝大多数 acp）
   的提交默认跳，但标题暴露的是通用协议/安全问题时，必须检查 pi/openaiCompat 是否有同类病灶。
5. `packages/phone-protocol/`、`src/lib/relay-server.ts`、`src/lib/e2e/`、`server/app-settings/`、
   `server/burst/`、`server/cloud-browser/`、`server/boat.ts`、`server/task-workspace-retention.ts`、
   `server/outside-file-guard.ts` 当前不是 fork 的直接落点；涉及它们的提交按 `missing-in-fork`
   或 `defer` 记录，不硬 cherry-pick。
6. fork 存在且常见的落点包括 `server/browser-sites.ts`、`server/container-workspace.ts`、
   `server/vault-store.ts`、`server/zip-archive.ts`、`server/tool-summary.ts`、
   `server/credential-env.ts`、`companion/src/proxy.ts`。
7. 摘取后按仓库分层验证：同目录 vitest + oxlint；合并回 main 前才跑全量 `pnpm test`。

## 当前 backlog 追平波次

1. **wave 0（本次）**：脚本、单测、台账、首轮机器初筛；冻结 `currentTargetSha`。
2. **wave 1**：全 backlog P0 安全/数据修复 hotfix PR。优先复核：
   - safety-floor 六连；
   - vault unreadable/rewrite；
   - bot-box seccomp/mount/broker/egress；
   - attachments 路径与删除、zip partial read；
   - tool-summary / openai-chat 凭据脱敏；
   - workspace-backup-policy followed-link 链；
   - electron mutation token 与 companion 凭据/加密；
   - `d9611c8901` Electron/Undici 安全公告依赖更新。
3. **wave 2**：核心运行时 P1（server runtime、rooms/routines、store/message-db、pi/openaiCompat）。
4. **wave 3**：剩余 P1 与 fork 等价移植，继续处理 0176 判留七组。
5. **wave 4**：P2 功能周评审，每周最多 1–2 个进入设计。

## 完成一个窗口的标准

只有同时满足以下条件的窗口，才把它的终点写入 `lastAuditedUpstreamSha`：

- 窗口内每个非 merge 内容提交都有明确 decision；
- train 重复 hash 已按 `duplicateOf` 归并；
- P0/P1 的摘取、等价移植、判跳理由都落在对应审计文档；
- 所有已摘组有所需验证记录；
- 剩余 `defer` 项进入 `docs/plans/` 或明确的功能评审清单。
