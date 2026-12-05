# upstream intake scan（机器初筛）

- 窗口：`f02fb41cd399932ac4b070b76edc1eff50cdaa04` → `8eb147a79282c8282f10f4a7f33fc50c7ecae7dc`
- 生成时间：2026-11-29T14:42:52.451Z
- 提交数：total 1698 / non-merge 1093 / merge 605
- 初筛：P0 candidate 63 / P1 candidate 152 / P2 feature 36 / needs-review 425 / obvious-skip 417

> 这只是标题+路径的机器初筛，不是摘取结论。P0 必须逐条 `git show` 复核补丁本体、fork 落点和是否已有等价实现。

## 首轮人工导读（2026-11-29）

这批 63 个 P0 candidate 不是 63 个 hotfix。wave 1 应先按主题簇逐条 `git show` 复核：

1. **safety-floor 六连**：`591e782d06` / `ae78c3d7f2` / `9729f2734b` / `4d501e86ea` / `dfe3b0fee3` / `c3967e541f`；
2. **vault-store 可读后写坏/拒用**：`82cfc65263` / `62da583f14`；
3. **bot-box / seccomp / broker / egress**：`7af1a66f34` / `a1b649aea9` / `ae8c7cbdea` / `57837c9aa8` / `88a2859456` / `e2b5e5f9e1` / `197d6e5895`；
4. **文件、附件与压缩包**：`aea459a1be` / `d93d653f03` / `587c4beb6f` / `24092d6c29`；
5. **凭据脱敏链路**：`1a4deaba80` / `af317f79fc` / `fc8f55f961` / `459da558f6` / `64bdbcdf46`；
6. **workspace-backup-policy followed-link 链**：`8ea0c6f8ae` / `e4be59b5d6` / `12a8bf6e61` / `413ce50781`；
7. **桌面 / companion 凭据与加密**：`82b9c9d861` / `1daf178d91` / `fc4f079e4d` / `12088ca375` / `724e6d44e3` / `53122f56f7`；
8. **依赖安全公告**：`d9611c8901`。

已知需要人工降级的标题噪声：

- “backup model / backup AI” 多数指备用模型接管，不是数据备份（例如 `2df80c2e64`、`a04eb52248`、`fc83da25b2`）；按运行时 P1 审。
- `ed8cb72789` / `fbdd6d96ff` 是 GitHub 凭据 broker 新功能链，不是修复；除非决定吸收该功能，否则转 P2/defer。
- Cloud browser sandbox 链（`ed0cfd442f`、`f1787072ed`、`5a9842d08b`、`ecbaff400b`、`ab795d450f`、`660619a91e`、`e1cc6a290d`）依赖 fork 没有的 `server/boat.ts` / `server/cloud-browser/`；即使碰到 fork 已有 browser 文件，也先按结构功能 defer。
- `81f2821c02`、`b63ecc7cb7`、`85e601a5f1`、`c6e6a5b1a0` 等标题命中高风险词或路径，但从标题看更像普通行为修复/注释/功能补齐；逐条复核后多半降 P1 或 skip。
- `9d238a0a2b` 这类引擎配置 0600 修复若落点只在已删 acp 驱动，应 skip；但必须先确认 pi/openaiCompat 没有同类写法。

另有几条机器已因 `missing-in-fork` 放入 obvious-skip、仍值得在 wave 1 抽查等价病灶的安全项：`b0862bccf4` / `ea748dc1c2`（Bitwarden vault 模块 fork 无）、`9439adb874`（doctor secret-modes 检查 fork 无直接落点）、`b94d192161`（outside-file-guard fork 无）。它们不直接进入 cherry-pick 队列；只有确认 fork 对应模块存在同类病灶时才转 port/defer。

## P0 candidates（先审）

| commit | date | subsystem | subject | productive files |
| --- | --- | --- | --- | --- |
| `2df80c2e64` | 2026-11-20 | server/host | fix(limits): name a backup's refusal before saying it is signed out | server/host/limit-takeover.ts |
| `12088ca375` | 2026-11-22 | companion/src | Save a phone's key through the desktop's own credential save | companion/src/index.ts<br>companion/src/proxy.ts<br>electron/companion.mjs<br>electron/credential-patch.mjs |
| `724e6d44e3` | 2026-11-22 | electron/credential-patch.mjs | Desktop: register both credential saves outside main.mjs | electron/credential-patch.mjs<br>electron/main.mjs |
| `ad59d6aa75` | 2026-11-23 | server/host | fix(retention): prune dependency and build folders from idle task workspaces | server/host/start-upkeep.ts<br>server/task-workspace-retention.ts |
| `fc4f079e4d` | 2026-11-23 | companion/src | Companion: a phone's provider key crosses the LAN only inside an encrypted session | companion/src/proxy.ts |
| `0d10dbd31b` | 2026-11-24 | server/container-workspace.ts | fix: never delete a home profile copy the workspace does not fully contain | server/container-workspace.ts |
| `548955fa1f` | 2026-11-24 | server/container-computer.ts | fix(local-vm): keep the profile merge going when cp skips files, read a copied lock link as copied, and rebuild images so they carry the safe start-up script | server/container-computer.ts<br>server/container-workspace.ts |
| `af317f79fc` | 2026-11-24 | server/tool-summary.ts | fix(tool-summary): a failed call's error keeps the key-name redaction, also inside JSON text | server/tool-summary.ts |
| `1a4deaba80` | 2026-11-24 | server/tool-summary.ts | fix(tool-summary): an error past the budget skips secret-named keys, and an error object loses its secret-named values | server/tool-summary.ts |
| `591e782d06` | 2026-11-23 | server/safety-floor.ts | fix(safety): read Remove-Item's -Recurse after an en dash, em dash or horizontal bar | server/safety-floor.ts |
| `ed8cb72789` | 2026-11-24 | apps | GitHub sign-in on the server: GitHub CLI's device code, a pasted token, or the person's own gh (#7248) | apps/docs/content/docs/connected-apps/github-sign-in.mdx<br>apps/docs/content/docs/connected-apps/meta.json<br>server/github/fixtures/2.102.0/login-clipboard.stderr.txt<br>server/github/fixtures/2.102.0/login.stderr.txt |
| `fbdd6d96ff` | 2026-11-24 | server/bot-box | Bots' git to GitHub over the credential broker: a github grant, a push guard, the box's git env, and an unboxed helper (#7265) | server/bot-box/box.ts<br>server/bot-box/broker-github.ts<br>server/bot-box/broker.ts<br>server/bot-box/git-push-guard.ts |
| `81f2821c02` | 2026-11-24 | server/automation-reports.ts | fix(notifications): report switch only for scheduled runs, shared permission, clearer text | server/automation-reports.ts<br>server/index.ts<br>server/routine-occurrences.ts<br>src/components/NotificationSettingsRows.tsx |
| `ba5c2c50e3` | 2026-11-24 | packages/phone-protocol | fix(routines): only a safety-floor block after the reply completes a run | packages/phone-protocol/src/runtime-events.ts<br>server/drivers/openai-chat.ts<br>server/routine-recovery.ts<br>server/routines.ts |
| `ae78c3d7f2` | 2026-11-24 | server/safety-floor.ts | fix(safety): read what eval runs after a leading -- | server/safety-floor.ts |
| `9729f2734b` | 2026-11-24 | server/safety-floor.ts | fix(safety): read the command after env's lone - | server/safety-floor.ts |
| `4d501e86ea` | 2026-11-24 | server/safety-floor.ts | fix(safety): skip every env operand holding =, as GNU env sets them all | server/safety-floor.ts |
| `e446cca7de` | 2026-11-25 | server/cli-program.ts | Engine status hold: a broken engine is still found broken; postponing is bounded; plain start line keeps the backup AI | server/cli-program.ts<br>server/default-model-selection.ts<br>server/drivers/acp/busy-start.ts<br>server/harness/probe-hold.ts |
| `a04eb52248` | 2026-11-25 | packages/phone-protocol | Keep each backup model's reasoning setting through recovery | packages/phone-protocol/src/wire.ts<br>server/automatic-recovery.ts<br>server/cloud-send-kinds.ts<br>server/host/limit-takeover.ts |
| `579dd35b22` | 2026-11-25 | packages/phone-protocol | DeepSeek Harness: Approve for me keeps the sandbox and reviews escalations | packages/phone-protocol/src/approval-mode.ts<br>server/drivers/acp/core.ts<br>server/drivers/acp/deepseek.ts<br>server/drivers/acp/dsh-approval-plugin.ts |
| `fc83da25b2` | 2026-11-26 | server/automatic-recovery.ts | Backup reasoning: a saved level the AI no longer offers falls back to its default at takeover | server/automatic-recovery.ts<br>server/host/limit-takeover.ts |
| `ed0cfd442f` | 2026-11-25 | server/boat.ts | Cloud browser: a personal Cloud's bots browse in the Cloud's own browser sandbox, the home's browser only as fallback | server/boat.ts<br>server/cloud-browser/door.ts<br>server/cloud-browser/index.ts<br>server/cloud-browser/rails.ts |
| `f1787072ed` | 2026-11-25 | server/browser-sites.ts | Cloud browser: carry a bot's saved sign-ins into its sandbox profile and back, deliver downloads to its working folder, take uploads | server/browser-sites.ts<br>server/cloud-browser/companion.ts<br>server/cloud-browser/guards.ts<br>server/cloud-browser/index.ts |
| `5a9842d08b` | 2026-11-25 | server/browser-runtime.ts | Cloud browser: a turn's first call opens the sandbox instead of being refused for changed launch settings | server/browser-runtime.ts<br>server/host/browser.ts |
| `ecbaff400b` | 2026-11-25 | server/boat.ts | Cloud browser: only real use keeps a sandbox session open; session cookies set again after its Chrome restarted; no shell command at its stop | server/boat.ts<br>server/cloud-browser/companion.ts<br>server/cloud-browser/index.ts<br>server/cloud-browser/sign-ins.ts |
| `ab795d450f` | 2026-11-25 | server/browser | Cloud browser: only a running call or a person's take-over keeps a sandbox session open; a session ends when its sandbox is gone; caps from the relay | server/browser/engines.ts<br>server/cloud-browser/door.ts<br>server/cloud-browser/index.ts<br>server/cloud-browser/rails.ts |
| `660619a91e` | 2026-11-26 | server/browser-runtime.ts | Cloud browser: sign-ins kept by the sandbox reach the home; Chrome's own drops never remove one; truthful notes and logs; a faster first open | server/browser-runtime.ts<br>server/cloud-browser/companion.ts<br>server/cloud-browser/index.ts<br>server/cloud-browser/sign-ins.ts |
| `d9611c8901` | 2026-11-25 | package.json | fix(deps): update Electron and Undici for security advisories | package.json<br>pnpm-lock.yaml |
| `24a632800f` | 2026-11-26 | server/routine-request-schemas.ts | fix(backup): export and restore limit_reset and cron routines | server/routine-request-schemas.ts<br>shared/routine-schedule-schema.ts<br>shared/team-backup.ts |
| `65780d818f` | 2026-11-26 | packages/phone-protocol | fix(acp,routines): forward non-shell rawInput, resolve generic MCP outbound checks, and preserve held reason on timeout | packages/phone-protocol/src/outbound.ts<br>packages/phone-protocol/src/runtime-events.ts<br>server/auto-approve.ts<br>server/drivers/acp/core.ts |
| `4a62e58565` | 2026-11-26 | server/config.ts | fix(openai-compat): an added server at its own address keeps its own models | server/config.ts<br>server/credential-env.ts<br>server/drivers/openai-compat.ts |
| `e1f1140f66` | 2026-11-26 | server/drivers | fix(devin): authenticate ACP sessions with the configured API key | server/drivers/acp/background-text.ts<br>server/drivers/acp/core.ts<br>server/drivers/acp/custom-model-catalog.ts<br>server/drivers/acp/devin.ts |
| `248379166c` | 2026-11-26 | server/routes | Refuse a backup AI that cannot take over the bot's workspace | server/routes/bot-patch.ts |
| `dfe3b0fee3` | 2026-11-26 | server/safety-floor.ts | fix(safety): read a substitution inside ${…} or an array | server/safety-floor.ts |
| `fc8f55f961` | 2026-11-27 | server/drivers | Keep credential masking across a continued reply | server/drivers/openai-chat-protocol.ts<br>server/drivers/openai-chat.ts<br>server/drivers/secret-halves.ts |
| `88a2859456` | 2026-11-26 | server/bot-box | Credential broker: a saved key Node cannot send fails its request, not the server | server/bot-box/broker-env.ts<br>server/bot-box/broker-headers.ts<br>server/bot-box/broker.ts<br>server/bot-box/egress-gate.ts |
| `c3967e541f` | 2026-11-26 | server/safety-floor.ts | fix(safety): keep a substitution from reading the outer heredoc body | server/safety-floor.ts |
| `459da558f6` | 2026-11-27 | server/drivers | Keep credential masking through every round that sends a request | server/drivers/cut-reply-text.ts<br>server/drivers/openai-chat.ts |
| `85e601a5f1` | 2026-11-27 | server/credential-env.ts | credential-env: keep the billing-identity comment on PROVIDER_CREDENTIAL_ENV | server/credential-env.ts |
| `24092d6c29` | 2026-11-27 | server/message-file.ts | Outside-workspace file: refuse hidden paths, secret stores and key-like names | server/message-file.ts<br>server/outside-file-guard.ts |
| `b63ecc7cb7` | 2026-11-27 | server/app-trigger-requests.ts | fix(automations): restore previous enabled state on Undo | server/app-trigger-requests.ts<br>server/routine-requests.ts<br>server/webhook-requests.ts |
| `e2b5e5f9e1` | 2026-11-27 | server/bot-box | fix(box): route Command Code fetch through the isolated egress proxy | server/bot-box/box.ts |
| `d93d653f03` | 2026-11-27 | server/attachments.ts | fix(files): prove an attachment's folder before deleting it | server/attachments.ts |
| `aea459a1be` | 2026-11-28 | server/attachments.ts | fix(files): refuse an attachment name that is a path, not a filename | server/attachments.ts |
| `53122f56f7` | 2026-11-28 | electron/companion-account-service.mjs | fix(companion): finish a sign-in that never stored its installation credential (#7589) | electron/companion-account-service.mjs |
| `7af1a66f34` | 2026-11-28 | server/bot-box | fix(bot-box): mount only the browser folders under /opt, and no /var/lib (#4011) | server/bot-box/plan.ts |
| `e1cc6a290d` | 2026-11-28 | server/browser-engine.ts | Cloud browser sandbox: sign-in backups and bounded write-back, address guard, prompt erase of deleted bots, unresumable sandbox replaced, files without links (#7791) | server/browser-engine.ts<br>server/browser-sites.ts<br>server/browser/engines.ts<br>server/cloud-browser/companion.ts |
| `197d6e5895` | 2026-11-28 | server/index.ts | fix(bot-box): serve the VPS computer's proxy from the host so boxed engines can reach it (#6956) | server/index.ts<br>server/vps-computer-rpc.ts |
| `c6e6a5b1a0` | 2026-11-18 | server/attachment-contents.ts | fix(attachments): give turns that cannot open files the text of uploaded zips and text files | server/attachment-contents.ts<br>server/bot-api-host.ts<br>server/bot-api.ts<br>server/index.ts |
| `8ea0c6f8ae` | 2026-11-28 | server/workspace-backup-policy.ts | Move the followed-link path helpers to the backup policy module | server/workspace-backup-policy.ts<br>server/workspace-backup.ts |
| `a1b649aea9` | 2026-11-28 | server/bot-box | fix(bot-box): kill x32 syscall numbers instead of letting them through | server/bot-box/seccomp.ts |
| `ae8c7cbdea` | 2026-11-28 | server/bot-box | fix(bot-box): make the seccomp filter file 0600 whatever was there before | server/bot-box/box.ts |
| `64bdbcdf46` | 2026-11-28 | server/auto-approve.ts | fix(approvals): read an MCP tool's name past a server name that has underscores | server/auto-approve.ts |
| `57837c9aa8` | 2026-11-28 | server/bot-box | fix(bot-box): keep a broker grant inside the upstream path it names | server/bot-box/broker.ts |
| `587c4beb6f` | 2026-11-28 | server/testing | fix(zip): complete partial metadata reads before parsing | server/testing/short-zip-reads.mjs<br>server/zip-archive.ts |
| `82cfc65263` | 2026-11-28 | server/vault-store.ts | fix(vault): keep an unreadable saved-logins file instead of writing over it | server/vault-store.ts |
| `74120337cb` | 2026-11-28 | server/skill-burger | fix(skill-burger): refuse a file name the folders cannot store as an ordinary file | server/skill-burger/executors.ts<br>server/skill-folder.ts |
| `82b9c9d861` | 2026-11-29 | electron/main.mjs | fix(desktop): re-send the mutation token once the server reports ready | electron/main.mjs |
| `1daf178d91` | 2026-11-28 | electron/desktop-mutation-token.mjs | fix(desktop): move the mutation-token post out of main.mjs | electron/desktop-mutation-token.mjs<br>electron/main.mjs |
| `e4be59b5d6` | 2026-11-28 | server/workspace-backup-policy.ts | Workspace backup: check login storage under followed links, and handle root links | server/workspace-backup-policy.ts<br>server/workspace-backup.ts |
| `12a8bf6e61` | 2026-11-28 | server/workspace-backup-policy.ts | Workspace backup: check login storage under every followed link, and links into it | server/workspace-backup-policy.ts<br>server/workspace-backup.ts |
| `413ce50781` | 2026-11-28 | server/workspace-backup-policy.ts | Workspace backup: judge links into a followed top-level folder the same whatever the names | server/workspace-backup-policy.ts<br>server/workspace-backup.ts |
| `62da583f14` | 2026-11-29 | server/vault-store.ts | Vault: an unreadable file is read again on the next call, and a use never refuses | server/vault-store.ts |

## subsystem 分布（前 30）

| bucket | subsystem | commits |
| --- | --- | ---: |
| needs-review \| src/components | 92 |
| obvious-skip \| server/drivers | 76 |
| obvious-skip \| src/components | 46 |
| obvious-skip \| src/locales | 38 |
| needs-review \| server/drivers | 33 |
| p1-candidate \| src/components | 29 |
| needs-review \| server/index.ts | 24 |
| needs-review \| server/host | 22 |
| p1-candidate \| server/host | 20 |
| obvious-skip \| server/skill-burger | 18 |
| obvious-skip \| docs | 16 |
| needs-review \| packages/phone-protocol | 16 |
| p1-candidate \| server/drivers | 15 |
| needs-review \| DESIGN.md | 14 |
| obvious-skip \| server/host | 14 |
| obvious-skip \| packages/phone-protocol | 13 |
| obvious-skip \| src/lib | 12 |
| obvious-skip \| server/bot-link | 12 |
| needs-review \| apps | 12 |
| needs-review \| server/bot-link | 10 |
| obvious-skip \| package.json | 10 |
| obvious-skip \| shared/skill-burger | 10 |
| obvious-skip \| server/app-settings | 9 |
| obvious-skip \| scripts | 9 |
| obvious-skip \| announcements | 8 |
| needs-review \| server/bot-box | 8 |
| p2-feature \| src/components | 7 |
| obvious-skip \| server/remote-teammates.ts | 7 |
| needs-review \| server/routes | 7 |
| needs-review \| server/cloud-home-start.ts | 7 |

## P1 candidates（显式 fix，按 subsystem 分组复审）

| commit | date | subsystem | subject | productive files |
| --- | --- | --- | --- | --- |
| `4facb41d22` | 2026-11-08 | server/headless | fix(cli): refuse run --export with --wait none | server/headless/run.ts |
| `67fe88bcc7` | 2026-11-08 | server/headless | fix(cli): doctor says "1 day", not "1 days" | server/headless/commands.ts |
| `b1beeb3486` | 2026-11-20 | server/drivers | fix(cursor): a model call Cursor reports as its reply fails the turn | server/drivers/acp/core.ts<br>server/drivers/acp/cursor.ts<br>server/drivers/acp/driver-hooks.ts<br>server/drivers/acp/turn-state.ts |
| `e32b713790` | 2026-11-20 | server/mcp-http.ts | fix(mcp): keep a newer client protocol revision off strict remote servers (#6696) | server/mcp-http.ts<br>server/mcp-remote-proxy.ts<br>server/testing/fake-http-mcp-server.ts |
| `182762f38d` | 2026-11-20 | server/host | fix(rooms): log the passed-over backups when none can take a room turn | server/host/limit-takeover.ts |
| `e8ab4818a9` | 2026-11-20 | electron/capabilities.cjs | fix(cua): require macOS 15 for computer use | electron/capabilities.cjs |
| `49f6c3ef75` | 2026-11-21 | src/components | fix(preview): say why a linked file outside the chat can't open, and how to find it | src/components/ChatMarkdown.tsx<br>src/components/FilePreviewPanel.tsx<br>src/components/HtmlFilePreview.tsx<br>src/components/MarkdownFilePreview.tsx |
| `45efecb880` | 2026-11-21 | src/components | fix(preview): carry the decoded path through table buttons and linked file chips | src/components/AttachmentGallery.tsx<br>src/components/AttachmentPreview.tsx<br>src/components/ChatMarkdown.tsx<br>src/components/FilePreviewButton.tsx |
| `1d69e7f877` | 2026-11-21 | src/components | fix(preview): name a next step that works everywhere, and give Show in folder a full-height target | src/components/AttachmentPreview.tsx<br>src/components/OutsideWorkspacePreview.tsx |
| `a001e22753` | 2026-11-21 | src/components | fix(preview): keep the path in view beside Show in folder, at touch size | src/components/AttachmentPreview.tsx<br>src/components/OutsideWorkspacePreview.tsx |
| `d88509e3c6` | 2026-11-21 | src/components | fix(preview): a standalone Show in folder is a ui-button, paths keep their spaces, and a relative link gets no find-it hint | src/components/AttachmentPreview.tsx<br>src/components/OutsideWorkspacePreview.tsx |
| `b43d8f0f4a` | 2026-11-22 | src/components | fix(composer): a file that finishes attaching after Escape leaves focus out | src/components/Composer.tsx |
| `7f489a94cd` | 2026-11-22 | src/components | fix(composer): check for Escape when the attachment refocus frame runs | src/components/Composer.tsx |
| `e3f3a51a39` | 2026-11-21 | server/room-turn-timeout.ts | fix(rooms): a room turn does not count the computer's sleep as silence | server/room-turn-timeout.ts |
| `ccf69785e4` | 2026-11-22 | server/room-turn-timeout.ts | fix(rooms): each room deadline entry reads the clock once | server/room-turn-timeout.ts |
| `d06f8cc356` | 2026-11-22 | electron/main.mjs | fix(desktop): on Linux the lending indicator borrows the one tray icon instead of making a second one | electron/main.mjs<br>electron/startup-tray.node-test.mjs<br>electron/system-tray.mjs |
| `8aba443e69` | 2026-11-22 | server/host | fix(handoff): remove the per-request rework cap on coordinate_bots | server/host/rework-cap.ts<br>server/index.ts |
| `17fa659284` | 2026-11-22 | shared/plain-preview.ts | fix(tests): keep DOM storage on Node 25+ and astral underscores on Node 26 | shared/plain-preview.ts<br>vite.config.ts |
| `d8f803ce2b` | 2026-11-22 | server/page-files.ts | fix: close conversation file handles when a download never starts (#7030) | server/page-files.ts<br>server/routes/threads.ts |
| `7a501740e1` | 2026-11-23 | server/browser | fix(browser): round scaled-display DIPs so Windows screen size is not read as 66667x1066 | server/browser/chrome/wrapper.ts |
| `95d0ff77cb` | 2026-11-23 | electron/package-install-command.mjs | fix(updater): the rpm hand-off resolves dependencies with dnf, not bare rpm | electron/package-install-command.mjs<br>electron/package-install-command.node-test.mjs |
| `bfec44a732` | 2026-11-23 | src/components | fix(team-memory): Enter or Escape that picks an IME candidate no longer saves an entry or closes the dialog | src/components/TeamMemoryDialog.tsx |
| `8a2e7b8f37` | 2026-11-23 | electron/context-menu.mjs | fix(electron): add a spellcheck toggle to editable context menus | electron/context-menu.mjs<br>electron/context-menu.node-test.mjs |
| `f38101192f` | 2026-11-23 | server/host | Fix closed threads still showing as waiting on the person (#7079) | server/host/person-waits.ts<br>server/host/place-inbox.ts<br>server/routes/internal-threads.ts<br>server/store.ts |
| `59fa34818d` | 2026-11-23 | server/tool-schema-profile.ts | fix: type mixed tool enums for Kimi | server/tool-schema-profile.ts |
| `25cd283eb1` | 2026-11-23 | server/tool-schema-profile.ts | fix: preserve referenced types when normalizing Kimi enums | server/tool-schema-profile.ts |
| `5665bf0991` | 2026-11-23 | server/routes | fix: 修正 /fork 的版本选择、重试和焦点 | server/routes/fork-request.ts<br>server/routes/tasks.ts<br>server/store.ts<br>server/user-errors.ts |
| `957f3a0f23` | 2026-11-23 | packages/phone-protocol | fix: 修复记忆模型降级与状态刷新 | packages/phone-protocol/src/wire.ts<br>server/contracts.ts<br>server/drivers/openai-chat-refusals.ts<br>server/drivers/openai-chat.ts |
| `c6597cb151` | 2026-11-20 | server/container-computer.ts | fix(vm): accept the WSL-translated workspace mount on Windows for any runtime (#6741) | server/container-computer.ts |
| `3d3d46cfd4` | 2026-11-23 | electron/capabilities.cjs | fix(linux): point Fedora and other non-Ubuntu Wayland desktops to a cloud desktop | electron/capabilities.cjs<br>electron/cua-hyprland.cjs<br>src/components/LinuxLocalControl.tsx<br>src/lib/local-computer.ts |
| `6309039e0a` | 2026-11-23 | server/headless | fix(cli): preserve extensions when shortening exported filenames | server/headless/export.ts<br>server/message-file.ts |
| `47a60f8fcc` | 2026-11-22 | src/hooks | fix(chat): keep a manual unread mark across window focus, drop it on any way out of the chat | src/hooks/use-read-shown-chat.ts<br>src/state/read-visible.ts<br>src/state/store.tsx |
| `8743dc61f2` | 2026-11-23 | server/bot-visibility.ts | fix(sidebar): exclude archived threads from unread indicators | server/bot-visibility.ts<br>server/store.ts<br>src/components/PinnedCircleThreads.tsx<br>src/components/Sidebar.tsx |
| `9d230eca2c` | 2026-11-23 | server/store.ts | fix(server): target open main thread when marking bot unread from routine or archived active task | server/store.ts<br>server/task-record.ts |
| `e450dfa8bc` | 2026-11-23 | src/components | fix(sidebar): exclude hidden archived threads from folder count badge | src/components/Sidebar.tsx |
| `9bae705c26` | 2026-11-23 | server/drivers | fix(cards): keep the typed-line note engine-only and close cards without a denial | server/drivers/claude.ts<br>server/host/ask-cards.ts<br>server/index.ts<br>server/routes/bot-messages.ts |
| `2254664d78` | 2026-11-23 | server/host | fix(cards): give the engine the person's own words, and close a card only once the engine took it | server/host/ask-cards.ts<br>server/index.ts |
| `8adc5d6e4f` | 2026-11-23 | server/host | fix(ask-cards): a close never moves a question's live link; its own decline settles the card | server/host/ask-cards.ts<br>server/index.ts |
| `33e41374b6` | 2026-11-23 | server/host | fix(ask-cards): the close's own outcome says who settled a closed question | server/host/ask-cards.ts<br>server/index.ts<br>server/testing/fake-acp-cli.ts |
| `b22ed813f9` | 2026-11-23 | server/host | fix(ask-cards): a resolved request settles its card at once; a close that won rewrites its own refusal | server/host/ask-cards.ts<br>server/index.ts |
| `5f2a504d1c` | 2026-11-23 | src/components | fix(data): preserve cell text when copying grid rows | src/components/data/data-format.ts |
| `2a2f1fcd34` | 2026-11-23 | src/lib | fix(composer): discard removed pending image uploads | src/lib/composer-uploads.ts |
| `fc72f7f0f6` | 2026-11-23 | server/headless | fix(export): keep later speakers outside unfinished code blocks | server/headless/export.ts<br>server/routes/threads.ts<br>shared/markdown-code-fence.ts<br>src/lib/export-transcript.ts |
| `2e7ec3c7ab` | 2026-11-23 | src/components | fix(chat): export the full paged conversation | src/components/ChatMoreMenu.tsx<br>src/components/RoomMoreMenu.tsx<br>src/lib/conversation-transcript.ts<br>src/lib/copy-text.ts |
| `3019da7505` | 2026-11-24 | src/components | fix(chat): preserve clicked state in paged exports | src/components/ChatMoreMenu.tsx<br>src/lib/conversation-transcript.ts |
| `28fb7ce7fa` | 2026-11-23 | server/drivers | fix(agents): assignment_status passes on a same-turn hand-off instead of failing the call (#7180) | server/drivers/agents-call.ts<br>server/index.ts |
| `fda74938d1` | 2026-11-23 | server/coordinator.ts | fix(agents): same-turn assignment_status wording follows the hand-off's reply mode (#7180) | server/coordinator.ts<br>server/index.ts |
| `1882ffe9b7` | 2026-11-23 | server/connected-reads.ts | fix(brief): open Outlook emails in Outlook, not Gmail | server/connected-reads.ts<br>server/host/brief-cards.ts<br>server/host/brief-words.ts<br>server/host/brief.ts |
| `3f15b33c41` | 2026-11-24 | server/drivers | fix(mcp): name the refused tool call's wrong argument and document Composio argument names | server/drivers/chat-mcp-tools.ts |
| `522e56a5f1` | 2026-11-23 | server/drivers | fix(codex): emit all non-default fast service tiers in model catalog | server/drivers/codex-catalog.ts<br>server/testing/fake-codex-app-server.ts |
| `629e9a1a95` | 2026-11-23 | src/components | fix(chat): keep reading until every shown exchange ends, and reopen a job by its own id | src/components/ThreadChip.tsx<br>src/lib/bot-exchanges.ts<br>src/lib/use-bot-exchanges.ts |
| `a44d67772a` | 2026-11-23 | src/components | fix(chat): bound an exchange reopened from an earlier request by its own end | src/components/HandoffExchange.tsx<br>src/components/ThreadChip.tsx<br>src/lib/use-bot-exchanges.ts |
| `94ec05663f` | 2026-11-24 | src/state | fix(chat): a reconnect snapshot of the open hand-off is the server's copy from its first row on | src/state/snapshot-navigation.ts |
| `d7946ad9b8` | 2026-11-24 | src/components | fix(preview): a Markdown file over 2 MB stays in its text view | src/components/MarkdownFilePreview.tsx |
| `3316fd75dc` | 2026-11-24 | server/startup-model-catalog.ts | fix(codex): read an empty per-model effort list as none, so a model keeps the engine's levels | server/startup-model-catalog.ts |
| `a2d7138ace` | 2026-11-24 | server/mcp-registry.ts | fix(mcp): keep a sign-in app's configured return address when an edit of the same app leaves it out | server/mcp-registry.ts |
| `201b9edd4e` | 2026-11-24 | scripts | fix(mcp-server): the bot and model tools accept the ultra effort | scripts/mcp-server.ts |
| `159b3e1b14` | 2026-11-24 | server/routes | fix(updates): let Check for updates look again instead of the hour-old answer | server/routes/update-check.ts<br>server/update-check.ts<br>src/components/ServerUpdateRow.tsx<br>src/components/SidebarProfileMenu.tsx |
| `db6c485683` | 2026-11-24 | server/update-check.ts | fix(updates): a failed lookup also starts the five-minute floor for Check for updates | server/update-check.ts |
| `4610d0a26e` | 2026-11-24 | src/components | fix(desktop): resolve relative desktop-viewer join links before opening the native viewer | src/components/computer-takeover.ts |
| `8a57e27433` | 2026-11-24 | src/components | fix(phone): an IME's confirming Enter no longer sends or verifies a sign-in code | src/components/PhoneSetupFlow.tsx |
| `a27ef58091` | 2026-11-24 | packages/phone-protocol | fix(acp): apply advertised Hermes session edit modes via session/set_mode | packages/phone-protocol/src/approval-mode.ts<br>server/drivers/acp/core.ts<br>server/drivers/acp/hermes.ts<br>server/drivers/acp/session-modes.ts |
| `eb0e201796` | 2026-11-24 | server/drivers | fix(acp): sync current_mode_update and fail closed on unmatched session modes | server/drivers/acp/core.ts<br>server/drivers/acp/hermes.ts<br>server/drivers/acp/session-modes.ts<br>server/testing/fake-acp-cli.ts |
| `642b55666d` | 2026-11-24 | server/drivers | fix(hermes): preserve newer mode updates and recheck mode before prompt | server/drivers/acp/core.ts<br>server/drivers/acp/hermes.ts<br>server/drivers/acp/turn-state.ts<br>server/testing/fake-acp-cli.ts |
| `2fc1ff26c7` | 2026-11-24 | src/App.tsx | fix(phone): back from calendar and apps page, ignore Forward | src/App.tsx<br>src/hooks/use-bot-list-drawer.ts<br>src/hooks/use-phone-back.ts<br>src/lib/phone-back.ts |
| `645c052d26` | 2026-11-24 | package.json | fix(deps): bump vite and source-map-js past the dev advisories | package.json<br>pnpm-lock.yaml<br>pnpm-workspace.yaml |
| `00ba5356e6` | 2026-11-24 | server/index.ts | fix(asks): keep server/index.ts at its size for the repeated-ask check | server/index.ts |
| `1304c7d144` | 2026-11-24 | server/routines.ts | fix(routines): a last tool call that fails after the reply was delivered completes the run partly done, not failed | server/routines.ts<br>src/lib/automations.ts<br>src/lib/routine-display.ts |
| `bc2ca5fbca` | 2026-11-24 | server/routines.ts | fix(routines): a delivered-then-failed run completes through the shared path | server/routines.ts<br>src/lib/routine-display.ts |
| `45a1184fa1` | 2026-11-24 | src/App.tsx | fix(phone): back closes previews, survives reloads and address changes | src/App.tsx<br>src/components/ConnectedWorkspacesSettings.tsx<br>src/hooks/use-phone-back.ts<br>src/lib/phone-back.ts |
| `48b93742f5` | 2026-11-24 | server/routines.ts | fix(routines): a last tool call that fails after the reply was delivered completes the run partly done, not failed<br>dup:1304c7d144 | server/routines.ts<br>src/lib/automations.ts<br>src/lib/routine-display.ts |
| `b7a3e77959` | 2026-11-24 | server/routines.ts | fix(routines): a delivered-then-failed run completes through the shared path<br>dup:bc2ca5fbca | server/routines.ts<br>src/lib/routine-display.ts |
| `4e9ecb275a` | 2026-11-24 | server/cloud-send-lease.ts | fix(first-hour): retry a failed first look; greet bots that moved in instead of offering the inbox (#7347) | server/cloud-send-lease.ts<br>server/host/first-hour-host.ts<br>server/host/first-hour-words.ts<br>server/host/first-hour.ts |
| `83e3a78481` | 2026-11-24 | server/index.ts | fix(network): share the LAN listener with tailnet IPv4 addresses | server/index.ts<br>server/tailnet-listener.ts |
| `afafd6747f` | 2026-11-25 | server/index.ts | fix(skill-burger): avoid retrying failed VM commands | server/index.ts<br>server/skill-burger/executors.ts |
| `5bbb927920` | 2026-11-24 | server/contracts.ts | fix(engines): opened-conversation starts only under the desktop app, never at a running engine's cost | server/contracts.ts<br>server/drivers/claude.ts<br>server/drivers/session-idle.ts<br>server/engine-prestart.ts |
| `124dba3249` | 2026-11-24 | electron/resources | fix(dictation): say when Windows has no recognizer for the language | electron/resources/speech-helper-windows.ps1<br>src/components/CallView.tsx<br>src/components/GroupCallView.tsx<br>src/lib/use-composer-dictation.ts |
| `848c537a55` | 2026-11-25 | src/components | fix(ui): keep label as direct child on SidebarBotMenu items with trailing hints | src/components/SidebarBotMenu.tsx |
| `a3377c90f7` | 2026-11-25 | src/components | fix(dictation): calls point only to a listening key when Windows lacks the recognizer | src/components/CallView.tsx<br>src/components/GroupCallView.tsx<br>src/lib/speech.ts |
| `d640edf79f` | 2026-11-25 | server/browser-sites.ts | fix(browser): tell sign-ins apart from ad and tracker cookies in Signed-in sites | server/browser-sites.ts<br>src/components/SignedInSites.tsx |
| `cc0bf24d85` | 2026-11-25 | server/app-settings | fix(voice): expose and allow clearing voice.baseUrl in settings and app_settings | server/app-settings/registry.ts<br>server/tts/index.ts<br>src/components/VoiceSettings.tsx<br>src/components/keys/KeyPanels.tsx |
| `8fdc6d0185` | 2026-11-25 | src/components | fix(notifications): commit a pending clear before the next, and clear locally up to the same cutoff | src/components/NotificationsPanel.tsx |
| `d0d95ebe9d` | 2026-11-25 | scripts | fix(mcp): keep JSON-RPC frames with U+2028/U+2029 whole on stdio | scripts/mcp-server.ts<br>server/connector-proxy.ts<br>server/drivers/agents-proxy.ts<br>server/drivers/dweb-proxy.ts |
| `3c5faad47e` | 2026-11-25 | src/components | fix(composer): /fork is not offered in a blank new chat | src/components/Composer.tsx |
| `49b9ec2b52` | 2026-11-24 | server/index.ts | fix(rooms): include connected apps composio prompt in room member turns | server/index.ts |
| `f02e1e39d6` | 2026-11-26 | src/components | fix(sidebar): add move up/down to the department menu | src/components/Sidebar.tsx<br>src/components/SidebarTeamMenu.tsx |
| `79b0b81598` | 2026-11-26 | server/login-fill.ts | fix(login-fill): treat /login.html as a sign-in page for a lone new-password box | server/login-fill.ts |
| `1ae599eb4f` | 2026-11-26 | server/login-fill.ts | fix(login-fill): strip only known page extensions; check sign-up words on the full step | server/login-fill.ts |
| `1254fb66c9` | 2026-11-26 | server/host | fix(chief): a Chief's retry of its own failed request wakes the Chief again | server/host/chief-notices.ts<br>server/index.ts |
| `e5b6e12df6` | 2026-11-26 | server/host | fix(chief): a retried question stays a question; a Chief in a room retries as a turn | server/host/chief-notices.ts<br>server/index.ts |
| `12c869ea50` | 2026-11-26 | electron/computer-sharing.d.mts | fix(lending): allow the whole home folder with edits and the Windows system drive after a warning | electron/computer-sharing.d.mts<br>electron/computer-sharing.mjs<br>electron/lending-dialogs.mjs<br>electron/lending-dialogs.node-test.mjs |
| `16fa9d7cc9` | 2026-11-26 | src/components | fix(files): keep Save this file shown when revealOnClick is true | src/components/ChatMarkdown.tsx |
| `67a5a7c93c` | 2026-11-26 | electron/lending-guards.node-test.mjs | fix(lending): refuse another name for a hidden home entry (8.3 alias) | electron/lending-guards.node-test.mjs<br>electron/shared-computer-access.mjs |
| `ececd019de` | 2026-11-26 | src/components | fix(sidebar): send department order saves one after the other | src/components/bot-sections.ts |
| `4eb7a30daa` | 2026-11-26 | src/components | fix(sidebar): bound each department-order save at 10 s | src/components/bot-sections.ts |
| `ff18c38ebe` | 2026-11-26 | src/components | fix(sidebar): after a department-order save with no answer, show the order the server holds | src/components/bot-sections.ts |
| `5943a84aff` | 2026-11-26 | src/App.tsx | fix(start-fresh): refuse while a thread switch is pending | src/App.tsx<br>src/components/ChatMoreMenu.tsx<br>src/components/ComposerContextMenu.tsx |
| `22bd7149b3` | 2026-11-26 | server/testing | fix(titles): ask for the title in the conversation's language (#7646) | server/testing/fake-claude-cli.ts<br>server/testing/title-call.ts<br>server/thread-title.ts<br>src/lib/friendly-activity.ts |
| `085c5a0f6e` | 2026-11-26 | server/env-path.ts | Fix DeepSeek Harness CLI detection in the Windows desktop app | server/env-path.ts |
| `6af56ef65c` | 2026-11-26 | server/thread-title-generate.ts | fix(titles): give title regeneration 30 seconds and log why it failed (#7647) | server/thread-title-generate.ts |
| `521d09ac55` | 2026-11-26 | server/drivers | fix(codex): read the model catalog once more before falling back to the static list (#7637) | server/drivers/codex-catalog.ts<br>server/testing/fake-codex-app-server.ts |
| `ad06b4cd40` | 2026-11-26 | src/components | fix(chat): an image preview's zoom resets whenever the shown image changes | src/components/AttachmentPreview.tsx |
| `f0bcf6840e` | 2026-11-26 | server/drivers | fix(openai-compat): retry on the route another turn already picked (#7664) | server/drivers/openai-chat.ts |
| `dc668ab6c9` | 2026-11-26 | server/runtime | fix(runtime): retry a settlement the store refused instead of losing the result | server/runtime/runtime.ts |
| `14b421cdd1` | 2026-11-26 | server/runtime | fix(runtime): only settle a pending settlement while the node still runs | server/runtime/runtime.ts |
| `67f085195a` | 2026-11-26 | src/components | fix(ui): prevent chat bubble overflow on long file paths and chips | src/components/AttachmentPreview.tsx<br>src/components/ChatMarkdown.tsx<br>src/styles.css |
| `fe4231c4b1` | 2026-11-27 | server/room-holds.ts | fix(chat): keep stops aimed at another bot out of the current turn | server/room-holds.ts |
| `8fad75e65a` | 2026-11-27 | scripts | fix(sidebar): a cleaner department menu | scripts/verify-team-bot-access.ts<br>src/components/Sidebar.tsx<br>src/components/SidebarTeamMenu.tsx |
| `6870120faa` | 2026-11-27 | server/room-holds.ts | fix(chat): reject plus-joined stop target prefixes | server/room-holds.ts |
| `378cc5d8f9` | 2026-11-27 | server/drivers | fix(agents): let rework cover follow-up work the 'already completed' refusal asks for | server/drivers/agents-catalog-goldens/bridged.profiles.json<br>server/drivers/agents-catalog-goldens/bridged.tools-list.json<br>server/drivers/agents-catalog-goldens/full.tools-list.json<br>server/drivers/agents-catalog-goldens/profiles.json |
| `893932678a` | 2026-11-27 | server/drivers | fix(agents): keep the rework text within the up-front tool budget | server/drivers/agents-catalog-goldens/bridged.profiles.json<br>server/drivers/agents-catalog-goldens/bridged.tools-list.json<br>server/drivers/agents-catalog-goldens/full.tools-list.json<br>server/drivers/agents-catalog-goldens/profiles.json |
| `696a3bfb6a` | 2026-11-27 | server/drivers | fix(pi): give the agents server the start time other engines give it | server/drivers/pi-mcp-extension.ts<br>server/drivers/pi-mcp-servers.ts |
| `5eab3cd049` | 2026-11-27 | electron/menu.mjs | fix(electron): register the Settings shortcut on Windows and Linux | electron/menu.mjs |
| `8e2e3223c4` | 2026-11-27 | server/host | fix(chat): keep one question card for handed-on work | server/host/ask-cards.ts<br>server/index.ts |
| `d184bc6f9b` | 2026-11-27 | server/coordinator.ts | fix(chat): preserve handed-on questions beyond result summaries | server/coordinator.ts<br>server/host/acting-person.ts<br>server/host/ask-cards.ts<br>server/index.ts |
| `e6eca8ac14` | 2026-11-27 | src/components | fix(settings): say a saved browser proxy is saved instead of showing an empty field (#7766) | src/components/BrowserSettingsRows.tsx |
| `830c25f105` | 2026-11-27 | server/host | fix(chat): keep parked approvals separate from earlier questions | server/host/ask-cards.ts |
| `a15f6ab26f` | 2026-11-27 | server/index.ts | fix(server): build ownThreads before the coordinator so a restart report can name the thread (#7777) | server/index.ts |
| `a1980a5fb7` | 2026-11-27 | server/claude-usage-models.ts | fix(plan-usage): show per-model weekly limits from the Claude usage limits list | server/claude-usage-models.ts<br>server/plan-usage.ts |
| `d23997fc92` | 2026-11-27 | server/host | fix(skills): name teammate skills a failed rollback left changed; show each teammate's change in the receipt | server/host/teammate-skills-host.ts<br>src/components/ApprovalCard.tsx |
| `bd35f3e68b` | 2026-11-27 | server/plan-usage.ts | fix(plan-usage): keep a 5-hour model line from hiding that model's scoped weekly limit | server/plan-usage.ts |
| `ec06204607` | 2026-11-27 | server/host | fix(skills): refuse a teammate-skills Undo once a listed skill's content changed | server/host/teammate-skills-host.ts<br>server/skill-switch.ts |
| `1b5e01402c` | 2026-11-27 | server/request-auth.ts | fix(auth): let members read instance capabilities so they can steer turns (#7792) | server/request-auth.ts |
| `c47a9d772c` | 2026-11-28 | server/runtime-coordinator.ts | fix(runtime): let non-waiting work go back to an ancestor (#6539) | server/runtime-coordinator.ts<br>server/runtime/runtime.ts |
| `88c29487a7` | 2026-11-28 | server/host | fix(sign-in): settle an older sign-in card when a later turn goes on with the site (#6285) | server/host/sign-in-settle.ts<br>server/index.ts |
| `a7d80a56c3` | 2026-11-27 | server/records-block.ts | fix(bot-api): keep ZWNJ and ZWJ in outside text | server/records-block.ts |
| `a957f83cc5` | 2026-11-27 | server/host | fix(rooms): name the holder in a queued room hand-off's reason | server/host/queued-reason.ts<br>server/index.ts |
| `99ba60a521` | 2026-11-28 | server/host | fix(rooms): name the hand-off's own holder, not a sibling thread's speaker | server/host/room-queued-reason.ts<br>server/index.ts |
| `87246500e9` | 2026-11-28 | server/message-db-attachment-names.ts | fix(message-db): attachment-name index answers threadsReferencing without a full-table scan (#6255) | server/message-db-attachment-names.ts<br>server/message-db.ts |
| `1773dbeeda` | 2026-11-27 | electron/start-place.mjs | fix(desktop): reopen a saved server at launch without Cloud | electron/start-place.mjs<br>electron/start-place.node-test.mjs |
| `2d156d9097` | 2026-11-28 | server/routines.ts | fix(routines): a scheduler pass writes its queued-run wait marks once, not once per run (#4260) | server/routines.ts<br>server/save-batch.ts |
| `645566fe8e` | 2026-11-28 | server/drivers | fix(opencode): scope usage-limit holds to the provider that hit them (#4878) | server/drivers/acp/core.ts<br>server/drivers/acp/opencode-go.ts<br>server/drivers/acp/quiet-status.ts<br>server/host/limit-takeover.ts |
| `829f09735b` | 2026-11-28 | server/connector-app-tools.ts | fix(gmail): leave the subject off reply drafts so they stay in the thread (#4318) | server/connector-app-tools.ts |
| `78b28d3a39` | 2026-11-28 | server/imported-skills.ts | fix(skills): a source folder only counts as gone on the computer it was read from | server/imported-skills.ts |
| `24879c660d` | 2026-11-28 | server/decider | fix(decider): switching on lifts a provider set to "off" | server/decider/index.ts |
| `e13241a687` | 2026-11-28 | server/drivers | fix(claude): report signal exits before result (#6270) | server/drivers/claude.ts<br>server/testing/fake-claude-cli.ts |
| `ef128bc163` | 2026-11-28 | scripts | fix(handoff): enable native images in room handoffs (#6463) | scripts/control-omb.ts<br>server/host/handoff-files.ts<br>server/index.ts<br>server/turn-images.ts |
| `ff09152826` | 2026-11-28 | server/browser | fix(browser): actionable Fake-IP diagnostic for server/cloud (#4436) | server/browser/egress/policy.ts |
| `b239a0fc64` | 2026-11-27 | server/host | fix(rooms): drop a speaker whose turn is no longer live | server/host/room-speaker.ts<br>server/index.ts |
| `ed020447be` | 2026-11-28 | server/container-computer.ts | fix(local-vm): wait for scheduled VM readiness before dispatch | server/container-computer.ts<br>server/index.ts<br>server/local-vm-availability.ts<br>server/testing/group-local-vm-hooks.mjs |
| `e3fbb218ad` | 2026-11-28 | server/connected-reads.ts | fix(brief): read mail and no-reply senders leave the brief; a thread already answered is not waiting on a reply | server/connected-reads.ts<br>server/host/brief.ts<br>server/host/check-plan.ts |
| `e07bb9c21b` | 2026-11-28 | server/memory-capture.ts | fix(memory): accept later stated occurrences of quoted evidence | server/memory-capture.ts |
| `973fbef87a` | 2026-11-28 | server/host | fix(brief): follow up waiting rows first, keep checking Gmail when Outlook fails, drop a row picked again once read | server/host/brief.ts<br>server/host/check-plan.ts |
| `5842b2c238` | 2026-11-28 | server/host | fix(brief): update a kept row by id after the thread read, and follow up a watch run's picks after its card is posted | server/host/brief.ts |
| `3ebfe32030` | 2026-11-28 | server/host | fix(brief): count attempted reads, not skipped rows; drop a row once replied after it even when it no longer waits | server/host/brief.ts |
| `a5e917ba18` | 2026-11-28 | server/index.ts | fix(rooms): wake channel sends when a stale speaker is dropped | server/index.ts |
| `16eabc3ac8` | 2026-11-28 | server/runtime-coordinator.ts | fix(runtime): let a bot ask back from another conversation while the asker waits on it | server/runtime-coordinator.ts |
| `e910fe3eb7` | 2026-11-28 | server/runtime-coordinator.ts | fix(runtime): word the same-conversation refusal for the request being answered there | server/runtime-coordinator.ts |
| `35f3b0755d` | 2026-11-28 | server/runtime-coordinator.ts | fix(runtime): name the request held in this conversation first when several wait | server/runtime-coordinator.ts |
| `7479711c3d` | 2026-11-28 | apps | Fix: no phone QR for an address the phone app refuses<br>dup:7505417965 | apps/docs/content/docs/self-hosting/networking.mdx<br>packages/phone-protocol/src/pairing-code.ts<br>server/cli-pairing.ts<br>src/components/ServerPairingCard.tsx |
| `0888baa432` | 2026-11-29 | server/drivers | fix(mcp): identify chat startup failures and keep initialize uncancelled | server/drivers/chat-mcp-tools.ts<br>server/mcp-http.ts |
| `e21999db26` | 2026-11-28 | server/mcp-oauth.ts | fix(mcp): register as a confidential client when the server can't sign in public ones | server/mcp-oauth.ts<br>server/testing/fake-oauth-server.ts |

## P2 / needs-review 标题（功能评审入口，截断到 160 条）

- `7963f67b2b` 2026-11-20 **p2-feature** feat(routines): let the server's environment set the default run limit
- `3ed3601863` 2026-11-21 **p2-feature** Let a same-thread snapshot clear the open branch with null.
- `2ce14c749c` 2026-11-22 **p2-feature** feat(companion): carry the full web server over the desktop's encrypted route (#5665 step 3d-4)
- `ca722a889d` 2026-11-22 **p2-feature** feat(composer): Escape leaves the composer when it has nothing to dismiss
- `fcd2fd68bc` 2026-11-22 **p2-feature** feat(desktop): Linux shows the Open/Quit tray icon; the window still never hides into it (#7007)
- `a70ebd130c` 2026-11-22 **p2-feature** Add teammates on other servers: saved Bot API keys and a client (#7014 step 1)
- `8c020f09ba` 2026-11-23 **p2-feature** feat: 支持用 /fork 创建会话分支
- `978076bd9d` 2026-11-23 **p2-feature** feat: 支持单独选择记忆维护模型
- `ceae66002a` 2026-11-23 **p2-feature** Let go of an archived main thread when only a bot's thread is left open
- `cc27997cde` 2026-11-23 **p2-feature** Let a later choice of main thread win over the one saved before it
- `2c5daf51b5` 2026-11-23 **p2-feature** Add a light/dark command to the command palette
- `d719025715` 2026-11-23 **p2-feature** feat(chat): show the bots' exchanges over the message box
- `e56f39eba8` 2026-11-24 **p2-feature** feat(codex): add ultra reasoning effort with per-model filtering
- `f5dfbcd8f1` 2026-11-24 **p2-feature** feat(cloud): ask Cloud bots to push code work with a remote to a new branch (#7242)
- `01892c5896` 2026-11-24 **p2-feature** Let bots on your own server use this computer: one switch where you add and see the server (#7264)
- `93348be497` 2026-11-24 **p2-feature** feat(mascot): Fluffy avatars from Open Bot Avatar 0.4.0
- `4b2f021e64` 2026-11-24 **p2-feature** feat(notifications): let scheduled routine reports notify on their own switch
- `05384419c4` 2026-11-24 **p2-feature** feat(team-board): items on room threads (store, states, routes) behind a switch
- `ebae4ec243` 2026-11-25 **p2-feature** feat(ui): display inline keyboard shortcut hints in action menus
- `8b02e5d878` 2026-11-25 **p2-feature** feat(notifications): clear all, with Undo
- `dfbf80de82` 2026-11-25 **p2-feature** feat(dictation): use the newer Windows speech when the desktop recognizer lacks the language
- `95cf3d4c75` 2026-11-26 **p2-feature** feat(antigravity): honor usageMeter: false to skip out-of-band quota polling
- `6594e666f7` 2026-11-25 **p2-feature** Support unlabeled six-digit verification forms
- `7395224e0b` 2026-11-26 **p2-feature** feat(files): let self-hosted owners open a single outside-workspace linked file
- `7101f691ab` 2026-11-26 **p2-feature** feat(shortcuts): run Start fresh from the keyboard
- `13a7a61bee` 2026-11-26 **p2-feature** feat(sidebar): keep one department order on the server, shown by every client
- `ca790a6ae4` 2026-11-26 **p2-feature** Let a bot the first room answer @mentions change its own skills
- `bc6fce6952` 2026-11-26 **p2-feature** feat(chat): the wheel zooms a previewed image around the pointer, and the chat behind it stays still
- `718d02334e` 2026-11-27 **p2-feature** feat(skills): let a Chief of Staff switch teammates' skills in one call
- `6b7ca34a31` 2026-11-27 **p2-feature** feat(server): add a new-turn-only option to plain bot message sends
- `c3227876e2` 2026-11-28 **p2-feature** feat(skills): remove imported skills from one bot and clear stale imports
- `4a6da7d492` 2026-11-28 **p2-feature** Let a Chief of Staff change shared bots in its departments
- `70b62c8c44` 2026-11-28 **p2-feature** feat(project-skills): expose project skills to API bots on Local VM via VM-resolvable paths (#5999) - projectSkills() maps the host project folder into the VM bind mount when the Local VM workspace is the project root, so openai-compat bots on a Local VM can discover and read SKILL.md via vm_exec - native-skills.ts rewrites project skill file paths to guest paths (relative to VM_WORKSPACE_GUEST) and adds vm_exec guidance - skills-library.ts adds vmProjectIndex() for the prompt and harnessListing to suppress project skills in the Skills page when the bot has no Local VM - server/index.ts wires the VM workspace for the turn and the Skills page when the bot is on Local VM - openai-compat-vm.e2e.test.ts verifies project skills appear by guest path on the VM and are absent off-VM
- `b01e838f05` 2026-11-28 **p2-feature** feat(agents): chat_folders lets a bot make folders and move its own chats into them
- `fa94fa1f8c` 2026-11-28 **p2-feature** Let a chat's page card be used in place, with a footer button to open it whole
- `e975031fd6` 2026-11-29 **p2-feature** Add slash commands to check and compact conversation context
- `b8445d7f22` 2026-11-20 **needs-review** Use the shared preview size limit for HTML and Markdown files
- `aedd9e78ae` 2026-11-20 **needs-review** Open the containing folder for local links in messages
- `d5adf5b877` 2026-11-21 **needs-review** Keep an open hand-off when a reconnect snapshot still names the older thread.
- `8eb26d79c3` 2026-11-22 **needs-review** VPS computers: memory and CPU limits for the default server and each named server
- `ff0a7bbb63` 2026-11-22 **needs-review** Save waiting bot edits when a relayed page is hidden (#5665)
- `e9d08cade3` 2026-11-22 **needs-review** Antigravity: a sign-in Google cannot confirm for a moment is not a sign-out
- `972069a3c1` 2026-11-22 **needs-review** Put a page's mausbot.send text in the message box instead of sending it
- `04ceb28d71` 2026-11-22 **needs-review** Fade in a streaming reply's new blocks as they arrive
- `e1eaf3ff3e` 2026-11-22 **needs-review** Keep a bot's app-event automations to the accounts it may use
- `64ba5ebeda` 2026-11-22 **needs-review** Cancel queued app-event runs when the bot loses the account
- `5cedb24deb` 2026-11-22 **needs-review** Computer busy: a waiting turn's model is told its place in line, not who holds the computer
- `4cdb7e4f28` 2026-11-22 **needs-review** Computer busy: a take and hand-back between two looks is still seen
- `3438fe4dd5` 2026-11-22 **needs-review** Computer busy: every queued call, not only a lazy claim, sees a person's take and hand-back
- `c7b049aec3` 2026-11-22 **needs-review** Check the account limit as a queued app-event run starts
- `30915ca1ef` 2026-11-22 **needs-review** Companion: let a paired phone set provider keys and sign engines in
- `8cb9d26ff5` 2026-11-22 **needs-review** Check the account limit again right before an app-event turn is sent
- `b9793be884` 2026-11-22 **needs-review** Harness: narrow a phone from the standalone companion too
- `46f669ad77` 2026-11-22 **needs-review** Harness: a phone tests only the key it pasted
- `b1bb504a35` 2026-11-22 **needs-review** Hand work to teammates on other servers in coordinate_bots (#7014 step 2)
- `41c9ebf449` 2026-11-22 **needs-review** coordinate_bots to teammates elsewhere: a success never carries the local error, and keeps the local not-sent list
- `f6f04fede9` 2026-11-22 **needs-review** Browser: a bot call nearing its budget hears "still starting", and a Chrome that dies first says so at once (#7012)
- `d0276e8a3d` 2026-11-22 **needs-review** MCP: a URL server whose address is no MCP endpoint is left out of turns, said once, tried again on its own (#7000)
- `00e8896134` 2026-11-22 **needs-review** Fold the header model pill beside the bot panel, glide the panel, keep the sidebar still (#7045)
- `3d0fea1af6` 2026-11-23 **needs-review** Threads as sub-labels under the bot in Simple mode's sidebar (#7006)
- `84bf3c2b75` 2026-11-23 **needs-review** Simple chat: run the transcript under the header with a 60px top fade (#7052)
- `52783f8a56` 2026-11-22 **needs-review** Desktop: an Obsidian note link in chat opens the note; other Obsidian actions stay blocked
- `6b961d0840` 2026-11-23 **needs-review** Themes: a bot can use a picture from the chat, or draw and animate the chat background itself (#7056)
- `6ef53dd808` 2026-11-23 **needs-review** Library tab: everything the bot made, across all its threads (#7054)
- `d01b5fe484` 2026-11-22 **needs-review** Desktop: an Obsidian link with a raw tab or newline is refused, not opened with it dropped
- `6aec70726b` 2026-11-22 **needs-review** Servers section: one list with edit and delete, CPU pinning, SSH host dropdown, limits checked against the host
- `e4181accdc` 2026-11-22 **needs-review** Address review comments on the VPS limits
- `c1e34da9b5` 2026-11-23 **needs-review** Install openssh-client in the Docker runtime image
- `7118e9d3da` 2026-11-23 **needs-review** Show the Boat offer address when the browser cannot open it
- `525919f30c` 2026-11-23 **needs-review** fill_login: fill a sign-in page's only password box when it is marked new-password
- `38eb1795f2` 2026-11-23 **needs-review** fill_login: keep registration pages out of the new-password fallback
- `06f4d3dfd9` 2026-11-23 **needs-review** fill_login: decode the address before the sign-in page check
- `6ed18c8dfd` 2026-11-23 **needs-review** Blank chat: a Live call makes the conversation, then calls into it
- `290bf407d6` 2026-11-23 **needs-review** Match the iPhone browser bar to the active skin.
- `488ee674fc` 2026-11-23 **needs-review** App-event runs carried on later check the bot's account limit before the turn is sent
- `8915ca8c53` 2026-11-23 **needs-review** Move from Grok Bot: the file picker and a drop take every part of a split export, joined into one Bot
- `531128a989` 2026-11-23 **needs-review** Blank chat Live call: wait for held settings, cancel on a later start or Turns call
- `3ded1b150e` 2026-11-23 **needs-review** Grok move: name the part that is too large or can't be opened
- `483eb1a7a6` 2026-11-23 **needs-review** Blank chat Live call: a second Live press waits for the first start
- `55a13267fc` 2026-11-23 **needs-review** Blank chat Live call: keep the pending start per bot so a composer remount keeps it
- `5179f84108` 2026-11-23 **needs-review** perf: 加快 Bot Library 文件查询
- `2b5c05a92c` 2026-11-23 **needs-review** Settings: a card for teammates on other servers
- `285812c1a6` 2026-11-23 **needs-review** refactor: 拆出 Bot 文本索引 SQL
- `b01badcaae` 2026-11-23 **needs-review** Remote hand-off: one conversation per work thread, no second send (review on #7113)
- `d69bf04208` 2026-11-23 **needs-review** Remote hand-off: keep server/index.ts at its listed size
- `826db718d2` 2026-11-23 **needs-review** Workspace backups leave out the Bot API keys saved for teammates on other servers
- `4659b1c507` 2026-11-23 **needs-review** Idle task workspace sweep: remove dependency folders without blocking the server, keep build output
- `d7791369e0` 2026-11-23 **needs-review** Skill Burger: the run card becomes a burger that saves a run as a workflow skill (#7078)
- `7f08fc31c3` 2026-11-23 **needs-review** VPS limits: keep memory and cores, drop CPU pinning and the SSH config host list
- `1e655615a6` 2026-11-23 **needs-review** VPS settings: one server editor on the existing rows
- `a1cf5dc6c3` 2026-11-23 **needs-review** Per-conversation memory: each matter keeps its own notes, chosen by the bot (#7055)
- `cd5c2a0ec7` 2026-11-23 **needs-review** Cloud home storage report: what fills the volume, by category, in the health read (#7118)
- `a797ccd01c` 2026-11-23 **needs-review** Chats on their own computer: forks keep it, Simple mode shows it, tests for two computers at once (#7143)
- `04ced3aa70` 2026-11-23 **needs-review** A config save without request headers is not a phone's
- `2fb5a9f9c7` 2026-11-23 **needs-review** Mascots: a motion beat ends, so an idle chat's faces hold still (idle window flicker) (#7147)
- `db92fd8852` 2026-11-23 **needs-review** mcp: let a pre-registered app return to an https redirect URI
- `c2b874c48a` 2026-11-23 **needs-review** coordinate_bots: run a standing-thread send beside a busy turn instead of queueing it
- `77f41d3522` 2026-11-23 **needs-review** GET /api/computers/bots: each bot's computer from what the server already holds (#7154)
- `75a4932863` 2026-11-23 **needs-review** Streaming fade: CSS on the reply's root while it streams, once per block
- `67bb1462e0` 2026-11-23 **needs-review** Cloud backups: stage consistent copies of the databases before a server packs its volume (#7135)
- `7c66550f17` 2026-11-22 **needs-review** Mark as unread: hold it on the chat that is open
- `1ff606ed73` 2026-11-22 **needs-review** Keep a person's unread mark across reloads and windows
- `8658f320c1` 2026-11-22 **needs-review** End a held unread mark only where the person or a new reply ends it
- `63f34211e2` 2026-11-23 **needs-review** End a shared mark on an inserted reply and tell a mark with its hold
- `d74e6a0ddc` 2026-11-23 **needs-review** End a held unread mark by write order, not by the clock
- `08a7179548` 2026-11-22 **needs-review** Citation card: shared popover surface, buttons and quote mark
- `4d082bc8d4` 2026-11-22 **needs-review** Teammates: a thread opened with thread "new" closes once its result is back
- `f77b66f994` 2026-11-23 **needs-review** perf(sidebar): preserve row memoization in BotConversations and BotListItem
- `12edb06d2c` 2026-11-23 **needs-review** perf(sidebar): share 30s relative clock, index drag lists, and skip hidden attention sort
- `88a3f7c6b2` 2026-11-22 **needs-review** Chat: a wait's follow-up is drawn as a note, not as the person's message
- `cfee0e7035` 2026-11-22 **needs-review** Chat: only a line the server marked automated becomes a wait note
- `ef013c2a46` 2026-11-22 **needs-review** Chat: Regenerate keeps an automation's line automated
- `4ae974fa96` 2026-11-22 **needs-review** Chat: keep server/store.ts at its size limit
- `528eac91c7` 2026-11-23 **needs-review** Sidebar: Simple mode quotes a wait's note after a step, not the step
- `bd08d630aa` 2026-11-23 **needs-review** Chat: a wait's follow-up line records its wait, so two waits with the same words keep their own names
- `daac62594e` 2026-11-22 **needs-review** A line typed in a bot's own chat while its question card waits answers the card, or closes one that takes no words
- `c9fc8deaf4` 2026-11-22 **needs-review** Mark a bot's main thread wherever its threads are listed
- `cab04170d8` 2026-11-23 **needs-review** Keep a bot's main thread where it is until the person moves it
- `46f85f2066` 2026-11-23 **needs-review** List a bot's main thread first and set it from any thread's menu
- `864340d30c` 2026-11-23 **needs-review** Keep the main thread an install already had, and let go of one that is archived
- `d2321d8662` 2026-11-23 **needs-review** Never leave a bot's main thread out of its lists
- `26c0bfc112` 2026-11-23 **needs-review** Leave a folder where its other threads put it when it holds the main thread
- `28a32e9a1b` 2026-11-23 **needs-review** Read who may set a main thread when a thread's menu opens, not for every row
- `5b03ef2527` 2026-11-23 **needs-review** Keep the selected thread as the main one when an update first saves it
- `9c5547d7ec` 2026-11-22 **needs-review** Sidebar: bots with unread messages get an Unread section under the pinned bots
- `9528330aad` 2026-11-22 **needs-review** Sidebar: a drag and Alt+Up/Down arrange the rows shown in place, not the ones Unread is listing
- `da3578b746` 2026-11-23 **needs-review** Sidebar: a bot opened from Unread stays listed there until another chat is open
- `5b83eb7546` 2026-11-23 **needs-review** Sidebar: a bot held in Unread leaves it when another of its conversations is open
- `31ea6fa6c0` 2026-11-23 **needs-review** Composer: the failed-send rows move to their own component, so Composer.tsx stays under 1,000 lines (#7176)
- `78b6e5e497` 2026-11-23 **needs-review** Settings: a Devices page with a map of every device, Add a device, and Tailscale on the map (#7150)
- `6a27c61de6` 2026-11-23 **needs-review** Pi: report each assistant message's prompt size, so context.compactAt can fold
- `420606944b` 2026-11-23 **needs-review** Pi: move the model-catalog parser out of pi.ts
- `a1d4e7dc28` 2026-11-23 **needs-review** Keep a bot's memory where it was when its main thread is saved for it
- `a408c877c6` 2026-11-23 **needs-review** Sidebar: hide a conversation's link chip in Simple mode
- `ef0dab3c57` 2026-11-22 **needs-review** Teammates: a thread opened with thread "new" closes once its result is back
- `843cce017b` 2026-11-23 **needs-review** Teammates: a thread opened with thread "new" is also archived once its result is back
- `30a240e466` 2026-11-23 **needs-review** Teammates: close_thread and list_threads say when a thread is archived
- `b26f9c5a09` 2026-11-23 **needs-review** Drop the main thread saved for a bot once its choice changes
- `5b158f138c` 2026-11-23 **needs-review** Sidebar: a quieter server switcher at the top of the sidebar
- `343c745d82` 2026-11-23 **needs-review** Antigravity: turns start with less waiting, stalls are caught sooner; Google's native CLI as an opt-in runtime (#7148)
- `b824879231` 2026-11-24 **needs-review** Skill Burger: run a saved burger exactly, with cases, conditions and a one-tap path (#7142)
- `40afb78d11` 2026-11-24 **needs-review** Task workspaces' dependency sweep: held off unless OMB_TASK_WORKSPACE_RETENTION is on (#7192)
- `d080facb7b` 2026-11-24 **needs-review** Cloud bots reuse what a task already installed or cloned instead of fetching it again (#7171)
- `10bd164e9f` 2026-11-24 **needs-review** Cloud home: run the image's engine CLIs over older data-folder copies (OMB_IMAGE_ENGINES, off by default) (#7137)
- `a6c8534262` 2026-11-24 **needs-review** Phone push for Cloud homes: the control plane's machine routes and the home's Admin transport, off by default (#7170)
- `19de57f43d` 2026-11-24 **needs-review** Keep a failed tool call's error readable when the rest of the payload is omitted
- `95a52f1475` 2026-11-23 **needs-review** Stop one hand-off without stopping the conversation that made it
- `424d72f18f` 2026-11-23 **needs-review** Stopping one hand-off leaves the teammate's other work, and other requests, alone
- `750af45619` 2026-11-23 **needs-review** A stopped hand-off stays stopped for a routine run too
- `4da774a144` 2026-11-23 **needs-review** refactor(chat): keep ChatView.tsx within its size limit
- `b875d3abf5` 2026-11-24 **needs-review** Rooms: let a busy-room send follow the steer setting, like one-to-one
- `fd5173715f` 2026-11-24 **needs-review** Rooms: let a busy-room send follow the steer setting, like one-to-one
- `69c72c0644` 2026-11-24 **needs-review** Sidebar: a dragged bot lands where it was dropped while another bot works (#7237)
- `09ac4aac1b` 2026-11-24 **needs-review** Mark as unread from the bot menu skips a routine run or an archived conversation
- `0837d73081` 2026-11-24 **needs-review** Browser memory: close a turn's browser over its hard line when memory is short or it is far over (#7226)
- `01bcd69ed3` 2026-11-24 **needs-review** Restart after a memory freeze: a turn that browsed is not started again (#7228)
- `e01cccd395` 2026-11-24 **needs-review** Delete leftovers: a deleted conversation's or bot's dependency trees and tool results go (#7136)
- `b477a15dd5` 2026-11-24 **needs-review** Hide the Chief-absent notice when another Chief is in the room
- `f5b52d0230` 2026-11-24 **needs-review** Orphan sweep: report, then remove, leftovers of conversations deleted before their cleanup (#7138)
- `0ed25b5691` 2026-11-24 **needs-review** Cloud home: tool caches into one folder per bot box HOME, behind OMB_CACHE_ROOT (off) (#7134)
