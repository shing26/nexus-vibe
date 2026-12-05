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
- base = master `779475c`（`git rev-parse HEAD` 与契约一致）；开工时 `git status --short` 为空。
- 契约基线写「前端测试计数现状 198」，实测 base 的 README 三处与套件均为 **197**；新增 2 条后为 **199**，与 AC5 的预期数一致。本文按实测记录，未改契约正文。

### 改法

1. `frontend/src/pages/SettingsPage.tsx`
   - 保留原 `user` 回填，并补上 `setBio(user.bio ?? '')`（auth store 的 `User` 类型本就声明了可选 `bio`）。
   - 新增一个在 `isAuthenticated` 时执行的 effect：`GET /users/profile`，把返回的 `nickname` / `avatar`（回退 `avatarUrl`）/ `bio` 写入表单。登录响应只带用户子集，不能假定 auth store 一定有 bio，因此以 profile 接口为准。
   - 请求写在 `try`/`catch` 内（`await apiClient.get` 在 try 块中），满足 `src/api/callSites.test.ts` 对调用点的扫描；失败时保留 auth store 已达到表单的值。
   - 提交逻辑不变：始终发送表单当前 `{ nickname, avatarUrl, bio }`。用户手动清空即发送 `""`，保留后端既有覆写语义，未动后端。
2. `frontend/src/pages/SettingsPage.test.tsx`
   - mock 增加 `get`，顶层 `beforeEach` 重置并给出默认 profile，保证既有 password 测试不受影响（未改任何既有断言）。
   - 新增 `SettingsPage bio prefill` 两条：mock `GET /users/profile` 返回 `bio: 'Reviews the failure paths.'` → 断言 textarea 回填，且只改昵称保存时 PUT 体 `bio` 等于该值；再手动清空 → PUT 体 `bio: ''`。
3. `README.md`：仅同步前端测试计数三处（`:15` 徽章 URL + alt、`:575`、`:629`），197 → 199。
4. 新增本文件（契约原样 + 实施记录）。

### 红绿证据

- 旧实现（`git show 779475c:frontend/src/pages/SettingsPage.tsx`）上跑新测试：`2 failed | 2 passed`，两条新测试均因 textarea 为空、等待 `storedBio` 超时而红；既有 2 条通过。
- 恢复新实现后 `npx vitest run src/pages/SettingsPage.test.tsx`：`4 passed`。

### 门禁结果（本 worktree 实测）

```text
npm ci                          exit 0
npm run lint                    exit 0（无告警输出）
npm run test                    40 files passed，199 tests passed
npx tsc -b --pretty false       exit 0（无输出）
npm run build                   built in 29.06s，exit 0
```

### diff 清单（相对 `779475c`）

```text
README.md
frontend/src/pages/SettingsPage.test.tsx
frontend/src/pages/SettingsPage.tsx
plans/design-n7-bio-prefill.md
```

4 个文件均在 Allowed paths 内；未动后端、其它页面、i18n，未新增依赖。

### 未做 / 说明

- 未合并、未关闭 PR，等待 CI 与人审。
- 未强制等待 profile 加载完成才允许保存。若 `GET /users/profile` 失败，表单保留 auth store 已有值（可能没有 bio）；此路径不在本次冻结的 AC 内，如实记录为已知边界。
- 未改后端空串语义：手动清空仍是主动清空 bio 的合法操作。
