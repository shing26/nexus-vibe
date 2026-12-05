# 契约 — Nexus-Vibe 设置页口令字段补全（N4，冻结 v1.0）

## 基线
仓库 shing26/nexus-vibe，base = origin/master `3f88321`（2026-12-06 核实）。
事实（冻结前已在 base 上逐条核实）：
- `frontend/src/pages/SettingsPage.tsx` 口令区三个输入（`currentPassword` / `newPassword` / `confirmPassword`，约 `:229-262`）只有 `id` / `type` / `value` / `onChange` / `className`：**没有 `name`，也没有 `autocomplete`**。
- N3 的 IME 部分已在 `AuditPage.tsx:296`、`DashboardPage.tsx:263` 修好（本次不碰）。
- 前端测试计数现状 = **195**；`README.md:15`（徽章 URL 与 alt）、`:575`、`:629` 三处记录该数字。CI 不校验该数字，但它是仓库事实口径，必须同步。
- 前端 CI：`npm ci` → `npm run lint` → `npm run test` → `npm run build`（Node 24）；`frontend/package.json` 里 build 含 tsc。
- 现有页面测试风格见 `frontend/src/pages/AuditPage.test.tsx`（testing-library + provider 包装）。

## Allowed paths
- `frontend/src/pages/SettingsPage.tsx`
- `frontend/src/pages/SettingsPage.test.tsx`（新增）
- `README.md`（只允许同步前端测试计数，不得改其它内容）
- `plans/design-n4-password-fields.md`（契约原样 + 实施记录）

## Acceptance criteria
- **AC1 字段语义**：三个输入补 `name`（`current-password` / `new-password` / `confirm-password`）与 `autocomplete`（当前口令 `current-password`，新口令与确认 `new-password`）。`id`、label 关联、校验、提交行为不变。
- **AC2 测试**：新增 `SettingsPage.test.tsx`，断言三个输入同时具备 `name` 与正确的 `autocomplete` 值；测试在旧实现下失败（PR 写论证）。
- **AC3 README 计数同步**：跑 `npm run test` 得到实际总数（原 195 + 新增数），同步 `README.md:15` 徽章（URL 中的数字与 alt）、`:575`、`:629` 三处；其它内容一字不改。
- **AC4 门禁全绿**：`npm ci`、`npm run lint`、`npm run test`、`npm run typecheck`、`npm run build` 全过；无新依赖。
- **AC5 不回归**：不碰 AuditPage / DashboardPage / 登录页；不改 API 与 i18n 文案。

## Verification commands（实现方亲自跑，Verifier 重跑）
```
cd frontend
npm ci
npm run lint
npm run test
npm run typecheck
npm run build
```
另：`git diff --name-only <merge-base>...HEAD` 只允许四个 Allowed 文件；README diff 只能涉及那三处数字。

## Forbidden
- 改其它页面/组件/接口/i18n；新增依赖；改 lint/测试配置。
- 改 README 其它内容；合并、关闭 PR。

## 工作要求（N4 / Cc item 95）
1. 在 D:/nexus-vibe 的独立 worktree/分支工作（建议 feat/design-n4-password-fields），不要动主工作树。
2. 第一个 commit 把上面契约原样写入 plans/design-n4-password-fields.md。
3. 只改 Allowed paths 内的文件；超出即停并回报。
4. 亲自跑完全部 Verification commands（Node 24），贴命令与结果到 PR 描述；README 三处计数用 `npm run test` 实测总数同步，不预测。
5. 开 PR 指向 master；PR 描述含契约摘要、改动面、验证结果、AC2 的“旧实现会红”论证、风险。
6. 你拥有这个 PR 直到可以合并：盯 CI 与 review，失败或被打回自行修，修好再回报。不要合并、不要自行关闭。
7. 完成后回报：分支、HEAD SHA、PR 完整 URL、CI 状态。
8. 不引入新依赖、不改设计语言、不做契约外的顺手重构。
