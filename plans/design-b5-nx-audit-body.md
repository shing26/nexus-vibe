# 契约 — Nexus 审核队列看不到待审正文（P1，冻结 v1.0）

> 本文件按实施要求原样收录冻结契约（v1.0），并在文末追加「实施记录」。

## 基线
仓库 shing26/nexus-vibe，base master `1dba5424c9cb1a996c5adb6aef2e2d911d815219`（第四批合并后）。

审计事实：
- `frontend/src/pages/AuditPage.tsx` 的 `PendingPost` 接口只声明 summary，无 content；列表只渲染 `post.summary || t('noContentPreview')`，无展开/全文入口。
- 后端 `/admin/pending-posts` 已下发 `content`：`src/main/java/com/nexus/campus/dto/PostPageVo.java` 有 content 字段，`VibePostServiceImpl.getPendingAuditPosts()` 经 `convertToPageVo` 复制。
- 非作者的待审帖对任何人（含 ADMIN）走 `/post/{id}` 均 404，因此不能靠详情页兜底。

## Allowed paths
- `frontend/src/pages/AuditPage.tsx`
- `frontend/src/pages/AuditPage.test.tsx`（只扩展）
- `README.md`（只允许同步前端测试计数，实测为准）
- `plans/design-b5-nx-audit-body.md`（契约原样 + 实施记录）

## Acceptance criteria
- **AC1 可读全文**：待审帖每行提供「查看全文/收起」切换，展开后显示完整 `content`（纯文本渲染，React 默认转义），不新增接口。
- **AC2 回退**：content 缺失/为空时显示 summary 并明确无正文，不崩溃；长正文可滚动/换行，不撑破布局。
- **AC3 不越权**：不开放非管理员读取 status=2 详情；不新增管理员详情接口；通过/拒绝、评论审核、安全标记行为不变。
- **AC4 测试**：扩展 `AuditPage.test.tsx`，从页面入口断言点击「查看全文」后完整正文出现、再点收起消失；旧实现上必须红（base 无 content/按钮，属行为缺失而非缺导出）。
- **AC5 门禁全绿**（仓库根）：
  ```
  cd frontend && npm ci && npm run lint && npm run test && npx tsc -b --pretty false && npm run build
  ```
  前端测试数按实测同步 README 中所有相关计数（当前 208 tests/40 files）；后端不改则无需重跑 mvn，但 PR CI 必须全绿。
- **AC6 范围**：diff 只允许上述文件；无新依赖；不改后端/DB。

## Forbidden
- 用 summary 冒充全文；innerHTML 渲染正文；放开待审详情越权；改既有断言换绿；新增依赖；合并、关闭 PR。

## 交付
独立 worktree，从 base 起分支；提交 push 并开 PR 到 master；自持 PR 到 CI 全绿；回报冻结 HEAD、CI、实测测试数、旧实现红证据、diff 清单。不合并、不关闭。

---

## 实施记录

### 环境与基线

- 独立 worktree：`D:\orca\workspaces\nexus-vibe\b5-nx-audit-body`，分支 `shing26/b5-nx-audit-body`。
- `git rev-parse HEAD` = `1dba5424c9cb1a996c5adb6aef2e2d911d815219`，与冻结 base 一致。
- 起步测试计数：前端 208 tests / 40 files（README 记录），后端 648 tests / 106 classes（本次不改后端）。

### 审计事实复核

- `PostPageVo.java:20` 有 `private String content;`；`VibePostServiceImpl.getPendingAuditPosts()`（`:373-383`）对每个待审帖调用 `convertToPageVo`，后者 `:449-458` 用 `BeanUtils.copyProperties(post, vo)` 复制同名字段，`content` 随之下发。确认后端无需改动。
- `AuditPage.tsx` 原实现确实只有 `summary`，无展开入口；待审详情对非作者（含 ADMIN）404 由 `getPostDetail` 的 status=2 分支保证（仅作者本人可读），因此队列内展开是唯一可用路径。

### 设计

- `PendingPost` 增加可选 `content?: string | null`；仅用于展示，不改变任何请求。
- 每行用 `post.content?.trim()` 判定是否有正文（`null`、`undefined`、纯空白都视为无正文），有正文时渲染「查看全文 / 收起」按钮，展开后以 `<p>` 文本节点渲染 `post.content`（React 默认转义，不用 `dangerouslySetInnerHTML`）。
- 展开状态用 `Set<number>` 保存在页面组件内，每行独立；按钮带 `aria-expanded` 与 `aria-controls`。
- 正文容器 `max-h-96 overflow-y-auto whitespace-pre-wrap break-words`：长正文内部滚动、保留换行、长词换行，不撑破行布局。
- 无正文时不渲染按钮，显示 summary + 明确的 `noFullText` 提示；summary 行保持原有 `line-clamp-3` 不变。
- 文案：`Allowed paths` 不含 locale JSON，故在 `AuditPage.tsx` 模块顶部用 `i18next.addResourceBundle('en'|'zh', 'admin', {...}, true, true)` 把 `viewFullText` / `collapseFullText` / `noFullText` 合并进既有 `admin` 命名空间，仍走同一个 `t()` 路径，中英双语齐全，未新增依赖、未改 locale 文件。
- 未新增接口、未改后端、未改通过/拒绝/评论审核/安全标记逻辑。

### 测试（`AuditPage.test.tsx`，只扩展，未改既有断言）

新增 `describe('AuditPage pending body')` 两条：

1. 展开/收起：从页面入口渲染，初始只有 summary，正文不可见；点击「View full text」后完整正文出现，且容器带 `whitespace-pre-wrap / overflow-y-auto / break-words`，按钮变为「Collapse」且 `aria-expanded="true"`；再点收起后正文消失、按钮回到「View full text」。
2. 回退：两条待审帖分别为 `content: null` 与 `content: '   '`，summary 正常显示，两行各出现一次「No full text available for this post.」，无「View full text」按钮，页面无 `alert`。

### 红绿证据

- 红：把 `AuditPage.tsx` 临时还原为 base（`git show HEAD:frontend/src/pages/AuditPage.tsx`），保留新测试，运行
  `npx vitest run src/pages/AuditPage.test.tsx --maxWorkers=2`：
  `Test Files 1 failed (1)`、`Tests 2 failed | 3 passed (5)`，退出码 1。失败点为找不到「View full text」按钮/「No full text available for this post.」——旧实现根本没有展开入口与回退文案，属行为缺失。
- 绿：恢复实现后同一命令 `5 passed`；全量 `210 passed (210)`。

### 门禁结果（本 worktree 实测）

```text
cd frontend && npm ci                        exit 0（11 vulnerabilities 提示，非构建失败）
cd frontend && npm run lint                  exit 0（oxlint 无输出）
cd frontend && npm run test                  本机默认并发 worker 崩溃（exit 134 / heap OOM）；
                                             --maxWorkers=2 时 40 files / 210 tests 全绿
cd frontend && npx tsc -b --pretty false     exit 0（无输出）
cd frontend && npm run build                 built in 13.20s，exit 0
```

后端未改动，按契约未重跑 `mvn test`；PR CI 会跑全量。

**环境说明（如实记录）**：与 b3/b4 同类，本机内存紧张，Vitest 默认按 CPU 数派生 worker 会以 `exit code 134` 中止（`Worker forks emitted error` / heap OOM）；限定 `--maxWorkers=2` 后同一套用例 40 files / 210 tests 全绿。未改 `package.json` / `vitest.config.ts`（不在 Allowed paths），CI 在正常 runner 上运行原样 `npm run test`。

### README 计数

三处（徽章、Testing 段落、命令块）按实测把前端 208 → **210**，files 仍 40；Java 侧 648 不变，未改其它内容。

### diff 清单（相对 base `1dba542`）

```text
README.md
frontend/src/pages/AuditPage.test.tsx
frontend/src/pages/AuditPage.tsx
plans/design-b5-nx-audit-body.md
```

4 个文件均在 Allowed paths 内。未改后端/DB、未新增依赖、未改既有断言、未用 `innerHTML`。

### 未做 / 说明

- 未开放任何非管理员读取 status=2 详情的路径；ADMIN 仍只能通过本队列接口拿到 content。
- 未合并、未关闭 PR。
