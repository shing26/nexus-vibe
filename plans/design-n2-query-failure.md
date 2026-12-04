# N2 Nexus-Vibe 次级面板失败可见 + 回车保护

## 背景
Dashboard 的 audit/posts、channels/stats 两个 query，以及 AuditPage 的 comments query 无 isError 分支；失败时仍显示「队列已空 — 一切正常」「0 个频道」「没有被扣留的评论」，把读取失败伪装成正常空态。
同一对页面还有两处 Enter 无输入法保护：AuditPage 驳回理由回车会直接驳回（不可逆），Dashboard 用户名回车会生成临时密码。与本项改同一批文件，合并进同一 PR，避免并行冲突。

## Allowed paths
- frontend/src/pages/DashboardPage.tsx
- frontend/src/pages/AuditPage.tsx
- frontend/src/components/QueryError.tsx（新增，可选）
- frontend/src/components/QueryError.test.tsx（新增）
- frontend/src/pages/DashboardPage.test.tsx（新增）
- frontend/src/pages/AuditPage.test.tsx（新增）
- frontend/src/i18n/（仅新增错误/重试文案）
- plans/design-n2-query-failure.md（新增，本契约冻结版）

## Acceptance criteria
AC1 三个 query 失败时显示明确的失败文案 + 该 query 的重试按钮；不得显示「一切正常/0 个频道/没有被扣留」。
AC2 加载中、空、失败三态可区分；成功为空时仍显示原有空态文案。
AC3 重试只重取对应 query，不整页刷新。
AC4 现有成功路径与文案不变；不新增接口。
AC5 测试模拟 reject，断言失败 UI 与重试；空成功断言空态。
AC6 AuditPage 驳回理由、Dashboard 重置用户名的 Enter 处理在 isComposing 或 keyCode===229 时直接返回，不触发动作；普通 Enter 行为不变；测试模拟组合中 keydown 断言不触发。
AC7 test、lint、build 全绿。

## Verification commands
- cd frontend && npm run test
- cd frontend && npm run lint
- cd frontend && npm run build

## Forbidden
- 改后端/API 契约、设计语言、其他页面、加依赖；用全局错误页替代局部失败；SettingsPage 的当前密码框不在本项。
