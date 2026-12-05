# 契约 — Nexus-Vibe 改密接口字段名不匹配（P0，冻结 v1.0）

## 基线
仓库 shing26/nexus-vibe，base = master `779475c`（2026-12-06 核实，N5 README 已合并）。
事实（冻结前已在 base 上逐条核实）：
- 前端 `frontend/src/pages/SettingsPage.tsx:84-88`：`apiClient.put('/users/password', { currentPassword, newPassword })`。
- 后端 `src/main/java/com/nexus/campus/dto/PasswordChangeRequest.java`：字段是 `oldPassword`（`@NotBlank`）与 `newPassword`，**没有 currentPassword**。
- `src/main/java/com/nexus/campus/controller/UserController.java:104-122`：`@PutMapping("/password")` + `@Valid @RequestBody PasswordChangeRequest`，用 `request.getOldPassword()` 校验。
- 结论：请求体字段名对不上 → `@NotBlank` 校验失败 → **改密永远 400**，用户只看到「改密失败」。这是功能断点（审计 P0，已由协调方独立核实）。
- 前端测试计数现状 **197**，`README.md:15`（徽章 URL 与 alt）、`:575`、`:629` 三处记录该数字；本次新增测试后必须按实测同步。

## Allowed paths
- `frontend/src/pages/SettingsPage.tsx`
- `frontend/src/pages/SettingsPage.test.tsx`
- `README.md`（只允许同步前端测试计数三处，不得改其它内容）
- `plans/design-n6-password-payload.md`（契约原样 + 实施记录）

## Acceptance criteria
- **AC1 请求体对齐**：`PUT /users/password` 的请求体改为 `{ oldPassword: <当前口令输入值>, newPassword }`。本地 state 名可保留 `currentPassword`，也可改名为 `oldPassword`，但行为不变：前端校验（两次一致、长度 ≥8）、成功/失败提示、清空输入、busy 守卫都不变。
- **AC2 测试**：新增 1 条测试，断言提交时 `apiClient.put` 收到的第二个参数**含 `oldPassword` 且不含 `currentPassword`**，值与输入一致；在旧实现上会红（PR 写论证）。
- **AC3 README 计数同步**：跑 `npm run test` 得到实测总数（应为 198），同步 `README.md:15`（徽章 URL 数字与 alt）、`:575`、`:629` 三处；其它内容一字不改。
- **AC4 门禁全绿**（`cd frontend`）：`npm ci`、`npm run lint`、`npm run test`、`npm run build`（build = `tsc -b && vite build`）。无新依赖。
- **AC5 不动后端**：不改 DTO / Controller / Service，不引入 `@JsonAlias` 兼容层；不碰其它页面、API 客户端、i18n 文案。

## Verification commands（实现方亲自跑，Verifier 重跑）
```
cd frontend
npm ci
npm run lint
npm run test
npm run build
```
另：`git diff --name-only 779475c...HEAD` 只允许四个 Allowed 文件。

## Forbidden
- 改后端字段或加兼容别名；改其它页面/接口/i18n；新增依赖；改 lint/测试配置；合并、关闭 PR。

## 实施记录

- 日期：2026-12-06
- 分支：`shing26/nx-pwd-payload`（未直接改 `master`）
- base：`779475c`；实施开始时本 worktree `git rev-parse HEAD` = `779475cf53dc9b5f4d121177175928a86b888782`，`git status --short` 为空。
- 冻结 HEAD：本分支 `shing26/nx-pwd-payload` 的最新提交（`git rev-parse HEAD`；PR 描述记录实际 SHA）。

### 改动

1. `frontend/src/pages/SettingsPage.tsx`：请求体由 `{ currentPassword, newPassword }` 改为
   `{ oldPassword: currentPassword, newPassword }`。本地 state 与表单 `id`/`name` 不动，
   两次一致校验、长度 ≥8 校验、成功/失败提示、清空输入、busy 守卫全部保持原行为。
2. `frontend/src/pages/SettingsPage.test.tsx`：新增一条测试
   `SettingsPage password request body > sends oldPassword and never currentPassword`：
   渲染设置页 → 切到改密 tab → 填三个输入 → 提交 → 断言 `apiClient.put` 恰好调用一次、
   URL 为 `/users/password`、第二个参数含 `oldPassword`（值等于当前口令输入）与
   `newPassword`，且不含 `currentPassword`。既有两条断言未删未改。
3. `README.md`：`:15` 徽章 URL 与 alt、`:575`、`:629` 的 `197` 同步为实测 `198`，其它内容未动。
4. 本文件：契约原文 + 本实施记录。

### 新测试在旧实现上会红（实测）

把 `SettingsPage.tsx` 临时还原为 base 版本、保留新测试，单独跑：

```
npx vitest run src/pages/SettingsPage.test.tsx
```

结果（节选）：

```
 ❯ src/pages/SettingsPage.test.tsx (3 tests | 1 failed)
     × sends oldPassword and never currentPassword
AssertionError: expected { currentPassword: '…', …(1) } to match object { oldPassword: '…', …(1) }
```

即旧实现提交的是 `currentPassword`，新测试在 `oldPassword` 断言处失败；随后还原为修复版。

### 四条命令（实现方亲自跑，`cd frontend`）

`npm ci` → exit 0；`npm run lint` → exit 0（oxlint 无输出）；`npm run test` → 40 files / **198 tests** 全过；
`npm run build`（`tsc -b && vite build`）→ exit 0。原始输出见 PR 描述。

### diff 清单（`git diff --name-only 779475c...HEAD`）

```
README.md
frontend/src/pages/SettingsPage.test.tsx
frontend/src/pages/SettingsPage.tsx
plans/design-n6-password-payload.md
```

四个文件全部在 Allowed paths 内；后端未动。

