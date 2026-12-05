# 契约 — Nexus 保存资料清空 bio（P1，冻结 v1.0）

> 本文件按实施要求原样收录冻结契约（v1.0），并在文末追加「实施记录」。

## 基线
仓库 shing26/nexus-vibe，base = master `779475c`（2026-12-06 核实）。
事实：
- `frontend/src/pages/SettingsPage.tsx:24` `const [bio, setBio] = useState('')`；`:43-48` 只从 `user` 回填 nickname/avatar，从不回填 bio；`:56` 提交 `{ nickname, avatarUrl, bio }`。
- 后端 `UserController.java:97-99`：`if (request.getBio() != null) user.setBio(request.getBio())`——空串会覆盖。
- `GET /users/profile` 返回 `ProfileVo`（含 `bio`）；`PUT /users/profile` 返回更新后的 `ProfileVo`。
- 前端测试计数现状 **198**（`README.md:15` 徽章 URL+alt、`:575`、`:629`）。

## 产品语义（协调方冻结，勿由实现方另定）
- 「bio 输入框显示服务端当前值；用户不改就原样保存」是基线语义。
- 用户在框里清空并保存 = 主动清空 bio（保留空串写入语义，**不改后端**）。

## Allowed paths
- `frontend/src/pages/SettingsPage.tsx`
- `frontend/src/pages/SettingsPage.test.tsx`
- `README.md`（只允许同步前端测试计数三处）
- `plans/design-n7-bio-prefill.md`（契约原样 + 实施记录）

## Acceptance criteria
- **AC1 回填**：进入设置页后 bio 输入框显示服务端当前 bio（用 `GET /users/profile` 或 auth store 中确实带 bio 的用户对象，二者择一；必须真实取到值，不能靠猜）。
- **AC2 不静默清空**：不改 bio 只改昵称再保存，请求体里 bio 等于原值；后端数据不变。
- **AC3 主动清空仍清空**：用户手动清空 bio 后保存，请求体 `bio: ""`，行为与今天一致。
- **AC4 测试**：新增测试——mock `GET /users/profile` 返回带 bio 的用户，断言输入框有值且保存时请求体 bio 等于该值；再断言手动清空后提交空串。旧实现上第一条必须红。
- **AC5 README 计数**：实测总数（应为 199）同步三处，其它内容不动。
- **AC6 门禁全绿**（`cd frontend`）：`npm ci`、`npm run lint`、`npm run test`、`npx tsc -b --pretty false`、`npm run build`。
- **AC7 范围**：diff 只允许 4 个 Allowed 文件；不动后端、其它页面、i18n。

## Forbidden
- 改后端 DTO/Controller；用「空串不清空」掩盖问题；改既有测试断言；新增依赖；合并、关闭 PR。

## 实施记录

### 环境与基线

- 独立 worktree：`D:\orca\workspaces\nexus-vibe\nx-bio-prefill`，分支 `shing26/nx-bio-prefill`。
- 起步 base = `779475c`（与冻结契约一致）；开工时 `git status --short` 为空。
- 实现完成后发现 master 已前进到 `8953d02`（PR #88，新增 1 条前端测试，README 197→198）。分支与 master 冲突，GitHub 无法生成 PR 的 merge ref，CI 完全不触发（`statusCheckRollup` 为空、分支无 run）。
- 协调方裁决（2026-12-06）：把 `origin/master` merge 进分支，不 rebase、不 force-push；**新冻结基线 = `8953d02`**；测试数量按测试设计决定，不为凑数合并用例，README 按实测同步。
- 合并后基线 `8953d02` 自带 198 条前端测试；本任务新增 2 条（回填保存、主动清空各一条），实测总数 **200**。AC5 中的「199」以实测 200 为准（裁决第 2 条）。

### 改法

1. `frontend/src/pages/SettingsPage.tsx`
   - 保留原 `user` 回填，并补上 `setBio(user.bio ?? '')`（auth store 的 `User` 类型本就声明了可选 `bio`）。
   - 新增一个在 `isAuthenticated` 时执行的 effect：`GET /users/profile`，把返回的 `nickname` / `avatar`（回退 `avatarUrl`）/ `bio` 写入表单。登录响应只带用户子集，不能假定 auth store 一定有 bio，因此以 profile 接口为准。
   - 请求写在 `try`/`catch` 内（`await apiClient.get` 在 try 块中），满足 `src/api/callSites.test.ts` 对调用点的扫描；失败时保留 auth store 已达到表单的值。
   - 提交逻辑不变：始终发送表单当前 `{ nickname, avatarUrl, bio }`。用户手动清空即发送 `""`，保留后端既有覆写语义，未动后端。
2. `frontend/src/pages/SettingsPage.test.tsx`
   - mock 增加 `get`，顶层 `beforeEach` 重置并给出默认 profile，保证既有测试不受影响（未改任何既有断言，master 的 #88 用例保留）。
   - 新增 `SettingsPage bio prefill` 两条：mock `GET /users/profile` 返回 `bio: 'Reviews the failure paths.'` → 断言 textarea 回填，且只改昵称保存时 PUT 体 `bio` 等于该值；再手动清空 → PUT 体 `bio: ''`。
3. `README.md`：仅同步前端测试计数三处（`:15` 徽章 URL + alt、`:575`、`:629`），198 → 200。
4. 新增本文件（契约原样 + 实施记录）。

### 红绿证据

- 在起步基线 `779475c` 上，把 `SettingsPage.tsx` 换回旧实现后跑当时的新测试：`2 failed | 2 passed`，两条 bio 测试均因 textarea 为空、等待 `storedBio` 超时而红；既有 2 条 password 字段测试通过。
- 恢复新实现后 `npx vitest run src/pages/SettingsPage.test.tsx`：`4 passed`。
- 与 `8953d02` 合并后，该文件 5 条测试（含 master 的 #88 用例）全绿，全量 200 条全绿。

### 门禁结果（合并后本 worktree 实测）

```text
npm ci                          exit 0（有 npm audit 提示，非构建失败）
npm run lint                    exit 0（无告警输出）
npm run test                    40 files passed，200 tests passed
npx tsc -b --pretty false       exit 0（无输出）
npm run build                   built in 17.16s，exit 0
```

### diff 清单（相对新基线 `8953d02`）

```text
README.md
frontend/src/pages/SettingsPage.test.tsx
frontend/src/pages/SettingsPage.tsx
plans/design-n7-bio-prefill.md
```

4 个文件均在 Allowed paths 内；未动后端、其它页面、i18n，未新增依赖。相对 `779475c` 会额外显示 #88 的 4 个文件——那是主线已合入内容，按裁决不算越界。

### Verifier FAIL 整改：网络失败路径（2026-12-06）

Verifier 判定 FAIL（仅此一条）：`GET /users/profile` 失败时，表单回退 auth store 值；但登录/注册响应不含 bio，`App.tsx:60` 在 `id && nickname` 存在时又跳过 profile 拉取，因此 bio 状态仍是 `''`。用户只改昵称保存 → PUT 发送 `bio: ''` → 后端以空串覆盖，缺陷在网络失败路径上原样存在。

整改（仍在 Allowed paths 内，未动后端）：

- `SettingsPage.tsx` 新增两个 ref：`profileLoaded`（profile 成功加载，或已被一次成功 PUT 的响应确认为权威值）与 `bioDirty`（用户在 textarea 里主动编辑过）。
- 提交时先构造 `{ nickname, avatarUrl }`，仅当 `profileLoaded.current || bioDirty.current` 才附加 `bio`；否则省略字段，后端 `bio == null` 不覆盖。
- 语义矩阵：加载成功且不改 → 发送回填值；加载成功且清空 → 发送 `""`；加载失败且不碰 bio → 省略 bio；加载失败且手动输入 → 发送用户输入值。
- textarea 的 `onChange` 置 `bioDirty.current = true`；GET 成功与 PUT 响应含 data 时置 `profileLoaded.current = true`（PUT 后再保存不会回退成空串）。

新增测试（`SettingsPage.test.tsx`，未改既有断言）：`GET /users/profile` reject，只改昵称保存，断言 PUT body `not.toHaveProperty('bio')`。

红绿证据：在新实现上该文件 `6 passed`，全量 **201 tests / 40 files**。把 `SettingsPage.tsx` 换回整改前 HEAD `320922b` 的版本后单跑该测试：`1 failed | 5 skipped`，断言信息为 `expected { nickname: 'Shing', …(2) } to not have property "bio"`。

门禁（本轮实测）：

```text
npm ci                          exit 0（npm audit 提示，非失败）
npm run lint                    exit 0（无告警输出）
npm run test                    40 files passed，201 tests passed
npx tsc -b --pretty false       exit 0（无输出）
npm run build                   built in 8.74s，exit 0
```

README 三处按实测 200 → 201（`:15` 徽章 URL + alt、`:575`、`:629`）。diff 相对新基线 `8953d02` 仍只有 4 个 Allowed 文件。

### 未做 / 说明

- 未合并 PR、未关闭 PR，等待 CI 与人审。
- 未强制等待 profile 加载完成才允许保存。若 `GET /users/profile` 失败，表单保留 auth store 已有值（可能没有 bio）；此路径不在本次冻结的 AC 内，如实记录为已知边界。
- 未改后端空串语义：手动清空仍是主动清空 bio 的合法操作。
