# B1 Nexus-Vibe 暗色主按钮对比度

## 背景
默认深色主题下 --vibe-accent 为 #4ABF92，14 处主按钮写死 text-white，实测白字 on rgb(74,191,146) = 2.29:1，低于 AA 4.5:1。LoginPage 已正确使用 text-vibe-on-accent，说明令牌存在、只是没落到这些页面。

## Allowed paths（D:/nexus-vibe）
- frontend/src/pages/SettingsPage.tsx
- frontend/src/pages/DashboardPage.tsx
- frontend/src/pages/CreatePostPage.tsx
- frontend/src/pages/DraftsPage.tsx
- frontend/src/pages/EditPostPage.tsx
- frontend/src/pages/MyCreationsPage.tsx
- frontend/src/pages/NotFoundPage.tsx
- frontend/src/components/EmptyState.tsx
- frontend/src/components/ErrorBoundary.tsx
- frontend/src/components/PromptVersionPanel.tsx
- 与上述文件同目录的既有/新增 *.test.tsx（仅测试）
- plans/design-b1-on-accent.md（新增，本契约冻结版）

## Acceptance criteria
AC1 深色主题下，上述 14 处主按钮的前景/背景对比度 ≥ 4.5:1（正文）或 ≥ 3:1（≥18.66px 或粗体）；以 computed style 实测计算，不靠目测。
AC2 浅色主题下不劣化：on-accent 在浅色下为白色，视觉与改前一致。
AC3 disabled 态在深色下对比度 ≥ 3:1（若现为 opacity 叠加导致不足，须给出可读处理）。
AC4 只换前景色类名为 text-vibe-on-accent（或等价令牌类）；不改 --vibe-accent / --vibe-on-accent 等令牌值，不改布局、交互、组件结构（不抽新 Button 组件，另立项）。
AC5 npm run test / lint / build 全绿。

## Verification commands
- cd frontend && npm run test
- cd frontend && npm run lint
- cd frontend && npm run build
- 对比度实测：在 data-theme=dark 与 light 下取按钮 computed color/backgroundColor，计算比值并随 PR 贴出数值与截图

## Forbidden
- 改令牌值、改交互/布局、抽新组件、加依赖、动 Allowed paths 以外文件；顺带重构无关代码。

---

## 实施记录（契约冻结后追加，不属于冻结契约正文）

### 计数偏差：契约写 14，实际改 11

契约背景写「14 处主按钮写死 text-white」。实施时在 Allowed paths 内逐文件核对，实际只有
**11 处**同时使用 `bg-vibe-accent` + `text-white`：`SettingsPage` 2 处，其余 9 个文件各 1 处。
另外 3 处主按钮位于 `PostDetailPage`（**不在本项 Allowed paths**），已在 `c7bb34a`
（PR #58）改为 `text-vibe-on-accent`。因此 14 是写契约前的旧快照，本项按现状 11 处实施；
AC1 的「上述 14 处」按这 11 处逐处实测、逐处列值。该偏差已由 owner 在实施前确认放行。

Allowed paths 内没有任何 `text-white` 落在非 `bg-vibe-accent` 背景（危险色、图片遮罩等）上，
所以没有「保留不动」的例外项。`ToastContainer.tsx` 有 `text-white`，但它不在 Allowed paths，
且是 `hover:text-white` 的关闭按钮，不属于主按钮，本项未触碰。

### 改动面

| # | 文件:行 | 深色 enabled | 深色 disabled | 浅色 enabled |
|---|---|---|---|---|
| 1 | `frontend/src/pages/SettingsPage.tsx:207` | 7.85:1 | 3.40:1（页底）/ 3.62:1（卡片） | 5.19:1 |
| 2 | `frontend/src/pages/SettingsPage.tsx:265` | 7.85:1 | 3.40:1 / 3.62:1 | 5.19:1 |
| 3 | `frontend/src/pages/DashboardPage.tsx:273` | 7.85:1 | 3.40:1 / 3.62:1 | 5.19:1 |
| 4 | `frontend/src/pages/CreatePostPage.tsx:602` | 7.85:1 | 3.40:1 / 3.62:1 | 5.19:1 |
| 5 | `frontend/src/pages/DraftsPage.tsx:66` | 7.85:1 | 无 disabled 态 | 5.19:1 |
| 6 | `frontend/src/pages/EditPostPage.tsx:306` | 7.85:1 | 3.40:1 / 3.62:1 | 5.19:1 |
| 7 | `frontend/src/pages/MyCreationsPage.tsx:129` | 7.85:1 | 无 disabled 态 | 5.19:1 |
| 8 | `frontend/src/pages/NotFoundPage.tsx:15` | 7.85:1 | 无 disabled 态 | 5.19:1 |
| 9 | `frontend/src/components/EmptyState.tsx:78` | 7.85:1 | 无 disabled 态 | 5.19:1 |
| 10 | `frontend/src/components/ErrorBoundary.tsx:55` | 7.85:1 | 无 disabled 态 | 5.19:1 |
| 11 | `frontend/src/components/PromptVersionPanel.tsx:135` | 7.85:1 | 3.40:1 / 3.62:1 | 5.19:1 |

- enabled：`text-white` → `text-vibe-on-accent`。未改 `--vibe-accent` / `--vibe-on-accent`
  令牌值，未改布局、交互或组件结构。
- disabled：深色下保留原来的 `disabled:opacity-40/50`，追加
  `dark:disabled:opacity-60`。原因是整按钮 opacity 会把前景和背景一起与父背景混合：
  深色 50% 约 2.88:1、40% 约 2.28:1，均低于 AC3 的 3:1；60% 实测 3.40–3.62:1。
  浅色仍用原 opacity（50%/40%），视觉与改前一致，满足 AC2。

### 实测方法与环境

项目主题开关是 `index.css` 的 `.dark` 类（`darkMode: 'class'`），不是 `data-theme` 属性。
因此实测在 `.dark` 存在/不存在两种状态下进行；这是对契约验证命令措辞的如实替换。

1. `npm run build` 产出生产 CSS。
2. 用 Chrome headless 加载生产 CSS 与从源码逐行提取的 11 条原始 className，读
   `getComputedStyle` 的 `color` / `backgroundColor` / `opacity`；按 WCAG 相对亮度公式
   计算，disabled 态把整元素 opacity 与父背景做 alpha 合成。结果：
   `scratch/contrast/out/results.json`。
3. 真实页面抽检：`npm run preview` 后加载 `/not-a-route`、`/drafts`、`/user/settings`、
   `/creations`、`/post/new`，直接读实际渲染按钮的 computed style；深色 7.85:1，
   浅色 5.19:1。结果：`scratch/contrast/out/real-pages-results.json`。
4. 截图（机器本地，未提交，避免越出 Allowed paths）：
   - `scratch/contrast/out/contrast-dark.png`（11 处，深色）
   - `scratch/contrast/out/contrast-light.png`（11 处，浅色）
   - `scratch/contrast/out/real-_user_settings-dark.png`（真实页面，深色）
   - `scratch/contrast/out/real-_user_settings-light.png`（真实页面，浅色）

改前基线用同一 WCAG 公式复算：白字 on `rgb(74,191,146)` = **2.29:1**；浅色白字 on
`rgb(9,105,218)` = 5.19:1。

### 验证结果

- `cd frontend && npm run test` → 39 files / 195 tests passed
- `cd frontend && npm run lint` → passed（无告警输出）
- `cd frontend && npm run build` → passed（tsc -b + vite build）
