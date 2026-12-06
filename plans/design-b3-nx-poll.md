# 契约 — Nexus 文本帖详情页无限轮询 / 浏览量虚高（P1，冻结 v1.0）

> 本文件按实施要求原样收录冻结契约（v1.0），并在文末追加「实施记录」。

## 基线
仓库 shing26/nexus-vibe，base master `8064b6548ede0114f4aedd80acbe1f29077c1866`（2026-12-06）。开工先 fetch 并以该 SHA 为基线。

审计事实：
- `frontend/src/pages/PostDetailPage.tsx:85-89`：`data.aiReviewed !== 1 && data.aiReviewed !== 3 ? 5000 : false`——`aiReviewed=0`（普通文本帖默认）既非 1 也非 3，因此永远每 5 秒轮询。
- `frontend/src/lib/postStatus.ts`：`NOT_REVIEWED: 0`（另有 1=评审中、2=完成、3=失败，开工时核实常量）。
- `src/main/java/.../PostController.java:195` GET 详情时 `incrementView(id)`；`VibePostMapper.java:113` 无条件 `view_count+1`——每次轮询都 +1。
- 前端测试计数当前 201（README:15 徽章 URL+alt、:575、:629）。

## Allowed paths
- `frontend/src/pages/PostDetailPage.tsx`
- `frontend/src/pages/PostDetailPage.test.tsx`（新增或扩展）
- `README.md`（只允许同步前端测试计数三处）
- `plans/design-b3-nx-poll.md`（契约原样 + 实施记录）

## Acceptance criteria
- **AC1 轮询条件**：只有「评审中」状态（按常量，预期 1）才每 5 秒轮询；`NOT_REVIEWED(0)`、完成(2)、失败(3) 都不得轮询。普通文本帖打开后只请求一次。
- **AC2 不回归**：AI 评审进行中的帖子仍能靠轮询拿到完成/失败结果；其它详情页逻辑（prompt/code 帖、评论、操作）不变。
- **AC3 测试**：新增/扩展测试：`aiReviewed=0` 渲染后推进 10 秒不产生第二次请求；`aiReviewed=1` 会轮询；变完成后停止。第一条在旧实现上必须红。
- **AC4 计数同步**：按实测同步 README 三处（预计 202），其它内容不动。
- **AC5 门禁全绿**（`cd frontend`）：`npm ci`、`npm run lint`、`npm run test`、`npx tsc -b --pretty false`、`npm run build`；无新依赖。
- **AC6 范围**：不改后端/DB；不尝试回算历史 view_count；`diff` 只允许上述文件。

## 说明（写入 plans 实施记录）
- 本修复只停止「普通帖无限轮询」造成的继续放大；评审期间轮询带来的少量 +1 与历史虚高数据不在本契约内。

## Forbidden
- 改后端计数逻辑或 schema；改其它页面；改现有断言；新增依赖；合并、关闭 PR。

## 交付
- 独立 worktree，分支从 base 起；提交并 push，开 PR 到 master；盯 CI 至全绿。
- 回报：冻结 HEAD、CI、实测测试总数、旧实现红证据、README 三处 diff、diff 文件清单。不合并、不关闭 PR。

---

## 实施记录

### 环境与基线

- 独立 worktree：`D:\orca\workspaces\nexus-vibe\b3-nx-poll`，分支 `shing26/b3-nx-poll`。
- 起步即位于冻结 base `8064b6548ede0114f4aedd80acbe1f29077c1866`（`git rev-parse HEAD` 与契约一致），`git status --short` 为空，fetch 后未发现需要前进的主线提交。
- 前端测试计数起步 **201 tests / 40 files**，与契约一致。

### 常量核实（与契约括注不一致，按实际枚举实现）

契约审计事实与 AC1/AC3 的括注写作「1=评审中、2=完成、3=失败」，但契约同时要求「开工时核实常量」并以「按常量」为准。核实结果：

- `src/main/java/com/nexus/campus/enums/AiReviewStatus.java`：
  `NOT_REVIEWED(0)`、`REVIEWED(1)`、`REVIEWING(2)`、`FAILED(3)`。
- `frontend/src/lib/postStatus.ts` 同一组：`NOT_REVIEWED: 0, REVIEWED: 1, REVIEWING: 2, FAILED: 3`。

即真实语义是 **1=已完成评审、2=评审中**，与契约括注相反。旧代码注释「Stop polling once reviewed (1) or failed (3)」也印证 1=REVIEWED。本实现按真实常量执行：

- 只有 `AI_REVIEW.REVIEWING`（=2）每 5 秒轮询；
- `NOT_REVIEWED(0)`、`REVIEWED(1)`、`FAILED(3)` 均不轮询。

测试断言同样使用真实常量（`import { AI_REVIEW }`），而非契约括注的字面数字。AC1 的语义（只有评审中轮询）被完整满足；AC3 中「`aiReviewed=1` 会轮询」按真实枚举应为「`aiReviewed=2` 会轮询、变为 `1`（完成）后停止」，已据此落地并在测试标题中写明。

### 改法

1. `frontend/src/pages/PostDetailPage.tsx`
   - `refetchInterval` 的判据由「既不是 1 也不是 3 就轮询」改为 `data?.aiReviewed === AI_REVIEW.REVIEWING ? 5000 : false`。
   - 这去掉了 `NOT_REVIEWED(0)` 的无限轮询（普通文本帖），也去掉了首帧 `data` 为 `undefined` 时的兜底轮询；`REVIEWED` / `FAILED` / `NOT_REVIEWED` 三种终态都不再请求。detail 读的 `view_count` 再也不会被轮询反复放大。
   - 未改动的逻辑：`REVIEWING` 仍轮询，因此评审完成/失败仍能被拿到（AC2）；prompt/code 帖、评论、点赞、操作等均未触碰。
2. `frontend/src/pages/PostDetailPage.test.tsx`（扩展，未改既有断言）
   - 新增 `PostDetailPage review polling` 三条，使用 `vi.useFakeTimers()` + `vi.advanceTimersByTimeAsync`：
     - `NOT_REVIEWED=0`：渲染后只取一次 `/posts/42`，推进 10 秒仍为一次（回归主用例）。
     - `FAILED=3`：推进 10 秒仍为一次。
     - `REVIEWING=2 → REVIEWED=1`：推进 5 秒出现第二次请求（证明仍在轮询），再推进 10 秒不再请求（证明完成后停止）。
   - 既有 4 条测试与断言原样保留。
3. `README.md`：仅同步前端测试计数三处，201 → 204。
4. 新增本文件（契约原样 + 实施记录）。

### 红绿证据

- 红：把 `PostDetailPage.tsx` 临时换回旧判据（`data && data.aiReviewed !== 1 && data.aiReviewed !== 3 ? 5000 : false`），运行
  `npx vitest run src/pages/PostDetailPage.test.tsx -t "never-reviewed text post"`：
  `1 failed | 6 skipped`，报错 `AssertionError: expected 3 to be 1`——10 秒内旧实现发起了 3 次（首次 + 两次轮询），新实现为 1 次。
- 绿：恢复新实现后 `npx vitest run src/pages/PostDetailPage.test.tsx`：`7 passed`。
- 全量：`npm run test -- --maxWorkers=2`：`40 files passed，204 tests passed`。

### 门禁结果（本 worktree 实测）

```text
npm ci                          exit 0（有 npm audit 提示，非构建失败）
npm run lint                    exit 0（无告警输出）
npm run test                    见下方「环境说明」：以 --maxWorkers=2 运行 40 files / 204 tests 全绿
npx tsc -b --pretty false       exit 0（无输出）
npm run build                   built in 46.47s，exit 0
```

**环境说明（如实记录）**：本机（17 GB 内存）当时仅剩约 0.6–2.9 GB 可用，且与其它 agent/应用共享。Vitest 默认按 16 个 CPU 派生 worker，原样 `npm run test` 会 `FATAL ERROR: JavaScript heap out of memory / Zone Allocation failed` 而中止；这不是代码或测试失败。限定并发后同一套用例全绿：

```text
npm run test -- --maxWorkers=2   40 files passed，204 tests passed（exit 0）
```

这与仓库 `AGENTS.md` 记录的「Docker 构建在本机因镜像不可达而失败、以 CI 为准」同类，属于宿主环境资源问题。CI 在正常内存的 runner 上运行原样 `npm run test`。未修改 `package.json` / `vitest.config.ts`（不在 Allowed paths 内）。

### diff 清单（相对 base `8064b65`）

```text
README.md
frontend/src/pages/PostDetailPage.test.tsx
frontend/src/pages/PostDetailPage.tsx
plans/design-b3-nx-poll.md
```

4 个文件均在 Allowed paths 内；未改后端/DB、未改其它页面、未改既有断言、未新增依赖。

### 未做 / 说明

- 只停止「普通文本帖无限轮询」造成的继续放大。评审进行中每 5 秒轮询带来的少量 `view_count` +1，以及历史已虚高的数据，均不在本契约内，未尝试回算（AC6）。
- 未改后端计数逻辑或 schema：`PostController` 的 `incrementView` 与 `VibePostMapper` 的 `view_count+1` 原样保留。
- 未合并、未关闭 PR，等待 CI 与人审。
