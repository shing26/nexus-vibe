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

---

# 实施记录（N4）

## 1. 契约缺陷：`npm run typecheck` 不存在

- 事实：`frontend/package.json` 的 `scripts` 只有 `dev` / `build` / `lint` / `test` / `preview`，没有 `typecheck`；在 base `3f88321` 上 `git grep "npm run typecheck"` 无命中。
- 实测：
  ```
  $ npm run typecheck
  npm error Missing script: "typecheck"
  EXIT=1
  ```
- 后果：AC4 与 Verification commands 里的 `npm run typecheck` 无法按字面执行。补该 script 必须改 `frontend/package.json`，它不在 Allowed paths 内，且 Forbidden 明确禁止改 lint/测试配置。
- 处理：不越界改 `package.json`；以等价命令 `npx tsc -b --pretty false`（即 `npm run build` 的第一步，覆盖 `tsconfig.app.json` 与 `tsconfig.node.json`）作为 typecheck 证据，并在 PR 中如实写明。已上报协调方；若裁决要求别的做法，按裁决改。

## 2. JSX 大小写：`autocomplete` 属性在 React 里写作 `autoComplete`

- 事实：契约要求补的是 HTML 属性 `autocomplete`。在 JSX 中直接写小写 `autocomplete=`，TypeScript 报错：
  ```
  src/pages/SettingsPage.tsx(234,15): error TS2322: ... Property 'autocomplete' does not exist on type
  'DetailedHTMLProps<InputHTMLAttributes<HTMLInputElement>, HTMLInputElement>'. Did you mean 'autoComplete'?
  ```
  即小写拼写无法通过 AC4 的 typecheck/build 门禁。
- 处理：JSX 侧使用 React 的 `autoComplete` prop；渲染到 DOM 的属性仍是 `autocomplete`，`SettingsPage.test.tsx` 断言的也是 DOM 属性 `autocomplete`，因此 AC1/AC2 的字段语义不变。未改 `id`、label、校验或提交逻辑。

## 3. 改动面

- `frontend/src/pages/SettingsPage.tsx`：三个口令输入各补 `name` 与 `autoComplete`（DOM 属性 `autocomplete`）。
- `frontend/src/pages/SettingsPage.test.tsx`（新增）：2 个用例。第一个断言三个输入的 `name` 与 `autocomplete` 值；第二个守住原 `id` 与 label 关联不回归。
- `README.md`：只改三处前端测试计数 195 → 197（`:15` 徽章 URL 与 alt、`:575`、`:629`），其余一字未动。
- `plans/design-n4-password-fields.md`：本文件。

## 4. AC2「旧实现会红」的证据

把 `frontend/src/pages/SettingsPage.tsx` 临时换回 base `3f88321` 的版本（`git show HEAD:...`），只跑新测试：

```
$ npx vitest run src/pages/SettingsPage.test.tsx
 ❯ src/pages/SettingsPage.test.tsx (2 tests | 1 failed)
   × gives all three password inputs their name and autocomplete semantics
Error: expect(element).toHaveAttribute("name", "...")
Expected the element to have attribute:
  name="..."
Received:
  null
```

随后从临时副本恢复实现文件。第二个用例（id/label 不回归）在旧实现上本就该绿，符合预期。

## 5. 验证命令与结果（Node 24.15.0，最终代码）

```
$ cd frontend && npm ci
（exit 0）

$ npm run lint
> oxlint
（exit 0，无告警）

$ npm run test
Test Files  40 passed (40)
     Tests  197 passed (197)
（exit 0）

$ npm run typecheck
npm error Missing script: "typecheck"
（exit 1 —— 契约缺陷，见第 1 节）

$ npx tsc -b --pretty false
（exit 0）

$ npm run build
✓ built in 2.59s
（exit 0）
```

测试计数：base 195 + 新增 2 = 197，README 三处已按本次 `npm run test` 实测总数同步。
