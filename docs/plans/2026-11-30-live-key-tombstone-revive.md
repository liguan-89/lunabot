# 实时通话密钥：豆包往返不再墓碑（volc）

## 背景（2026-11-30）

11-29 晚 21:24，切实时通话服务商（豆包 → 通义 → 豆包）后，豆包 Access Token 从
`credentials.bin` 消失，Live 与 TTS 同时失效。根因是 `liveSavePatch` 的墓碑逻辑：
`server/live-config.ts` 在「服务商或 endpoint host 变了」时把 `{ key, keyFor }` 写成
`{ key: "", keyFor: "nowhere" }`，于是第一次 `volc → qwen` 就把豆包 token 抹掉了；
再切回 `volc` 也救不回来（配置里已是空 key + `nowhere`），只能靠 11-16 的旧库手工还原。

## 原设计的意图，以及它为什么过度

引入墓碑的提交 `0d4e3c5cb4`（"tie a saved key to where it may go, and refuse redirects
on Azure"）明确写着：

> One live.key slot served both services, so switching Service sent the saved key to the
> other provider, and an admin session or paired phone could **repoint the endpoint at a
> gateway they own and collect it**. A saved key now records where it may go, and is handed
> out only while calls go there. Switching Service or changing the endpoint's host …
> forgets it and asks again, **even after changing back**.

真正的安全目标是：**key 只发往它被保存的那个位置**。这个目标由 `usableLiveKey` 守住——
`keyFor === liveKeyTarget(live)` 才交出 key。墓碑（写 `key: ""` + `keyFor: "nowhere"`）
是叠在它之上的另一层保险，用来对付桌面 OS store 里无法删除的副本：那份副本下次启动以
`LUNABOT_OPENAI_LIVE_KEY` 回来，`nowhere` 保证它不会被误认。

关键安全事实：**"重指 endpoint 收割 key" 这个威胁只存在于 endpoint 由用户填写、
host 可变的服务商——`azure` 与 `qwen`。** 它们的 `liveKeyTarget` 是 `azure:<host>` /
`qwen:<host>`，host 来自可编辑的 endpoint 字段。攻击者（admin 会话 / 配对手机）把它
改到自己控制的 gateway，就是收割路径。

`volc`（豆包）不同：

- `volc` 的 socket 根固定为 `VOLC_LIVE_HOST = "wss://openspeech.bytedance.com"`
  （`server/live-call.ts`；只有 `LUNABOT_LIVE_VOLC_ENDPOINT` 能把它换成 loopback 测
  试用，那是服务端 env，不是 API 可改字段），`liveKeyTarget` 恒返回 `"volc"`。

所以对 `volc`，**保留 key 不会引入任何"发往攻击者 gateway"的可能**：token 永远只会作为
`X-Api-Access-Key` 发往真实火山。切走时保留它，纯收益——切回即复活。

## 方案

改 `liveSavePatch` 一处。新增判断：切走时若旧 key 的归属 `keyFor` 是 `"volc"`
（固定 host，无 `:`），保留 `key` 与 `keyFor`，不墓碑；其余（`azure:<host>` /
`qwen:<host>`、`openai`、或旧配置无 `keyFor`）维持原墓碑语义。

```ts
// 没有新 key、没有显式清空时：
// 豆包 host 固定，token 去不了别处 → 切走也留着，切回 volc 即复活；
// usableLiveKey 仍按 keyFor === target 把关，不会发去别处。
if (asked.key === undefined && current?.keyFor === "volc") return asked;
return asked.key !== undefined || target !== liveKeyTarget(current)
  ? { ...asked, key: "", keyFor: NOWHERE }
  : asked;
```

依赖点（已核实）：

- `saveConfig` 对 `live` 是**浅合并** `{ ...current.data, ...section }`（`server/config.ts`），
  返回的 patch 不含 `key`/`keyFor` 时，磁盘上的旧值被保留。所以返回 `asked`（例如
  `{ provider: "qwen" }`）不会抹掉 current 的 key/keyFor。
- `usableLiveKey` 不动：store 里 keyFor=`volc` 而当前 target=`qwen:<host>` 时，不交出 key。
  切到 qwen 期间安全；切回 volc 时 target=`volc` === keyFor，复活。
- `liveConfigWithEnv` 不动：保留后的 keyFor 是 `volc`（非 `undefined`），
  最后那段"仅当 `keyFor === undefined` 才用 env 配 key+endpoint"不会触发；重启后 OS store
  副本回来时，keyFor 仍是 `volc`，仅当 provider 回到 volc 才可用——与手填的预期一致。

## 不碰的部分（安全红线）

- `azure` / `qwen` 的墓碑语义**原样保留**：`qwen → openai`、`qwen` 改 host 仍墓碑
  （对应 `live-settings.test.ts` 现有断言）。这正是防收割那条路径。
- `openai` 的 Live key **仍墓碑**：它的 host 虽固定，但（a）slot 本就是可选、默认走
  `openai.key`；（b）`server/live-azure-access.e2e.test.ts` 钉住了"切走后再切回要重设、
  以及无 live key 时回退 `openai.key`"的链路。为不搅动这条安全 e2e 的语义，本次只放宽
  有实事故的 `volc`。将来若也要 openai 复活，需同步重写那段 e2e。
- 显式清空（`asked.key === ""`）仍墓碑，无论服务商。
- `usableLiveKey` 的 `keyFor === target` 判据不动。

## 已知限制

单 `key` 槽仍未变：往返期间若在中间服务商（如 qwen）**填了新 key**，会覆盖旧 volc 的
key（`{ ...asked, keyFor: "qwen:<host>" }`）。这是"一把 key"固有限制，不在本页范围；
OS store 里仍留有旧副本，重启 + 切回原位可恢复。本页只解决"中间没填新 key 的纯往返不丢"。

## 测试计划（`server/live-settings.test.ts`）

新增 describe "Doubao's Live key survives a round trip"，钉住：

1. `volc` 有 key（`keyFor: "volc"`）→ 切到 qwen（patch 只有 provider/qwenEndpoint）：
   返回值**不含** `key`/`keyFor`（保留），`usableLiveKey` 在 qwen 下为 `undefined`。
2. 承 1，切回 volc（patch 只有 provider）：`usableLiveKey` 仍返回原 token（复活）。
3. `openai` live key（`keyFor: "openai"`）→ 切 volc → `{ provider, volcAppId, key: "", keyFor: "nowhere" }`（仍墓碑）。
4. 反向仍墓碑：`qwen`（`keyFor: "qwen:<host>"`）→ `openai`：`{ provider, key: "", keyFor: "nowhere" }`。
   **沿用现有断言不动。**
5. 显式清空：`volc` 带 `key: ""` → `{ key: "", keyFor: "nowhere" }`。

## 验证

- `pnpm exec vitest run server/live-settings.test.ts server/live-config-auth.e2e.test.ts server/routes/tts.test.ts server/live-azure-access.e2e.test.ts`
- `pnpm typecheck`、`oxlint --deny-warnings` 改动文件
- T2 全量留给合并关口（工作区 §3）。
