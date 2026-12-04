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
