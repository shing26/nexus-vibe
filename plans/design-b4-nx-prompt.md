# 契约 — Nexus Prompt 帖 AI 评审不渲染（P1，冻结 v1.0）

> 本文件按实施要求原样收录冻结契约（v1.0），并在文末追加「实施记录」。

## 基线
仓库 shing26/nexus-vibe，base master `c313ad0e4266099c171c90998b5008e7a569ba95`（2026-12-06）。

审计事实：
- `frontend/src/pages/PostDetailPage.tsx:102` `hasCodeBlock`；`:109` 评审详情请求条件 `aiReviewed === REVIEWED && hasCodeBlock`；`:556` 评审卡渲染同门。
- `frontend/src/components/AiReviewTerminal.tsx:49-51` 已有 prompt-review-agent 分节。
- `src/main/java/.../AiReviewLogMapper.java:29/42/46/59`、`AiLogController.java:102-105` 查询均只过滤 `reviewer='code-review-agent'`；`PromptReviewReviewer.java:27-29` identity 为 `prompt-review-agent`。
- `VibePostServiceImpl.java:440-445` 列表 severity 只取 code-review 行。
- 范围提醒：ticket（`docs/tickets/ai-fusion-round.md:50-52`）要求 prompt 评审在现有 AiReviewTerminal 渲染；README 把 replacement reviewer 列为 AI-2 open half——**本契约只修 shipped prompt-review-agent，不实现 replacement reviewer**。

## Allowed paths
- `frontend/src/pages/PostDetailPage.tsx`
- `frontend/src/pages/PostDetailPage.test.tsx`
- `src/main/java/com/nexus/campus/agent/AiReviewLogMapper.java`
- `src/main/java/com/nexus/campus/controller/AiLogController.java`
- `src/main/java/com/nexus/campus/service/impl/VibePostServiceImpl.java`
- 上述后端类对应的现有测试文件（只允许扩展，不新增测试类）
- `README.md`（只允许同步前端测试计数三处）
- `plans/design-b4-nx-prompt.md`（契约原样 + 实施记录）

## Acceptance criteria
- **AC1 前端渲染**：prompt 帖（含无代码围栏）评审完成后，详情页出现 AI 评审卡、步骤条与评审历史；不再以 `hasCodeBlock` 作为 prompt 评审的渲染门（code 帖仍走原逻辑）。
- **AC2 后端可见**：latest/history/用户证据/Agent logs/列表 severity 的查询按帖子类型包含对应 reviewer（code 帖仍 code-review-agent；prompt 帖 prompt-review-agent），不得把两类评审混在同一帖；Agent logs 仍能区分两个 reviewer 名。
- **AC3 不回归**：code 帖渲染、请求条件、severity 语义不变；不实现 replacement reviewer；历史 prompt 评审行读出后展示口径与 ticket 一致。
- **AC4 测试**：后端扩展既有测试证明查询包含 prompt-review-agent 行、不串 reviewer；前端测试证明无代码围栏的 prompt 帖会渲染已完成的评审；旧实现上至少前端一条必须红。
- **AC5 门禁**：`cd frontend && npm ci && npm run lint && npm run test && npx tsc -b --pretty false && npm run build`；后端 `mvn -q test`（仓库若用 `./mvnw` 则等价）；README 三处按实测同步，无新依赖。
- **AC6 范围**：diff 只允许上述文件；不改 DB schema、不改其它页面、不改 ticket 文档。

## Forbidden
- 实现 replacement reviewer；改既有断言换绿；新增依赖；合并、关闭 PR。

## 交付
独立 worktree，从 base 起分支；提交 push 并开 PR 到 master；自持 PR 到 CI 全绿；回报冻结 HEAD、CI、实测测试数、旧实现红证据、diff 清单。不合并、不关闭。

---

## 实施记录

### 环境与基线

- 独立 worktree：`D:\orca\workspaces\nexus-vibe\b4-nx-prompt`，分支 `shing26/b4-nx-prompt`。
- `git rev-parse HEAD` = `c313ad0e4266099c171c90998b5008e7a569ba95`，与冻结 base 一致；开工时 `git status --short` 为空。
- 起步测试计数：后端 643 tests / 106 classes，前端 204 tests / 40 files。

### 审计事实复核

- `PostDetailPage.tsx` 的三处门（请求 `enabled`、进行中 `aiPending`、完成/失败渲染）确实是 `hasCodeBlock`。
- `AiReviewTerminal` 已按 `detail.reviewer` 选择 `prompt:codeQuality` 等分节，并可展示 `prompt-review-agent`；前端只需去掉门，不需要改组件。
- `AiReviewLogMapper` 的 4 条读路径（latest by post、latest per page、user index、以及 controller 里的 history wrapper）全部写死 `'code-review-agent'`。
- `VibePostServiceImpl.convertToPageVos` 通过 `AiReviewLogRepository.findLatestCodeReview` → `selectLatestCodeReviewByPostIds` 取 severity；后者的 SQL 写死 code reviewer。
- `data.sql` 的 prompt 帖 100/101/102 带有历史 `code-review-agent` 行（且 100/101 的 `ai_reviewed` 由这些行置 1），现有集成测试正是按这些行断言。这决定了下面的兼容规则。

### 设计：按帖子类型选择 reviewer，且绝不混排

**所有权规则**：一个帖子属于哪个 reviewer，由帖子类型决定，并保留历史兼容：

1. `post_type='prompt'` 且该帖存在 `prompt-review-agent` 行 → 只读 `prompt-review-agent`；
2. 其余情况 → 只读 `code-review-agent`。

第 2 条中的「prompt 帖但只有历史 code 行」是必要的兼容：`data.sql` 的 prompt 帖 100/101/102 只有 code 行，现有测试（禁止改既有断言）要求这些行仍可读出；若严格只读 prompt 行，`getLatestCodeReview_shouldReturnParsedDetail`、`getUserReviewIndex_shouldReturnLatestReviewPerPostNewestFirst` 等既有用例会红。规则保证：**一旦 prompt 行存在，该帖的 latest/history/evidence 只返回 prompt 行，任何 code 行（哪怕更新）都不会混入**；code 帖永远只读 code 行，prompt 行不会混入。

**落地方式（全部选择逻辑集中在 Mapper SQL 中）**：

- `AiReviewLogMapper.selectLatestCodeReviewByPostId`：`reviewer = CASE WHEN 帖子是 prompt 且存在 prompt 行 THEN 'prompt-review-agent' ELSE 'code-review-agent' END`。
- `AiReviewLogMapper.selectReviewHistoryByPostId`（新增，替代 controller 里的 wrapper）：同一 CASE，另加 `result_json IS NOT NULL`、`ORDER BY id DESC LIMIT 20`。
- `AiReviewLogMapper.selectLatestCodeReviewByPostIds`：join `vibe_post`，去重 anti-join 由 `newer.reviewer = 'code-review-agent'` 改为 `newer.reviewer = l.reviewer`，并用同一 CASE 决定每组帖子只允许哪个 reviewer。`VibePostServiceImpl` 因此无需改动即可拿到 prompt 帖的 severity。
- `AiReviewLogMapper.selectLatestCodeReviewLogsByUserId`：join `vibe_post`，同一 CASE；Controller 的「用户证据」与 `UserProfileSummaryService.calculateAverageAiScore` 继续共用这一 population，二者的一致性不变量保持。
- `AiLogController.getPostReviewHistory` 改为调用新 Mapper 方法；`listLogs` 原本就不按 reviewer 过滤，`AiLogVo.reviewer` 原样返回，两个 reviewer 名仍可区分，未改。
- 未改 `AiReviewDetail`/`AiReviewDetailService`/`AiReviewTerminal`：prompt 行与 code 行共用同一套展示字段，这正是 `PromptReviewReviewer` 的既有设计。

**前端**：

- 新增 `reviewEligible = post?.postType === 'prompt' || hasCodeBlock`。
- 请求 `enabled`、`aiPending`、REVIEWED 渲染、FAILED 渲染四处由 `hasCodeBlock` 换成 `reviewEligible`。code/text 帖的表达式与原来逐字等价（`false || hasCodeBlock`），prompt 帖不再需要代码围栏。

### 测试

前端（`PostDetailPage.test.tsx`，扩展 4 条，未改既有断言）：

- 无代码围栏的 prompt 帖（`postType: 'prompt'`, `aiReviewed: REVIEWED`）渲染 `review-voucher`、显示 `prompt-review-agent`，并请求 `/agent-logs/post/77/latest`；
- 展开评审历史，出现历史标题；
- text 帖无围栏仍不发评审请求、不渲染评审卡（原门保持）；
- 带围栏的 text 帖仍渲染 code-review 卡（原路径保持）。

后端（扩展既有测试类，未新增测试类、未改既有断言）：

- `AiLogControllerIntegrationTest` +4：prompt 帖 latest 取 prompt 行而非更新的 code 行；prompt 帖 history 只回 prompt 行（长度 2、不含 code 分数）；Agent logs 同时可见两个 reviewer 名；用户证据对 prompt 帖取 prompt 行、忽略 code 行。
- `VibePostServiceImplTest` +1：prompt 帖同时有 prompt 行（旧）与 code 行（新）时，列表 severity 取 prompt 行，证明按类型取且不混排。

### 红绿证据

- 红：把 `PostDetailPage.tsx` 的 `reviewEligible` 临时改回 `hasCodeBlock`，运行
  `npx vitest run src/pages/PostDetailPage.test.tsx -t "no code fence"`：
  `Test Files 1 failed (1)`、`Tests 1 failed | 1 passed | 9 skipped`，失败点为
  `expect(await screen.findByTestId('review-voucher'))...`——旧实现下无围栏 prompt 帖既不请求评审也不渲染卡片。
- 绿：恢复 `post?.postType === 'prompt' || hasCodeBlock` 后，同一文件 `11 passed`。

### 门禁结果（本 worktree 实测）

```text
cd frontend && npm ci                 exit 0（11 vulnerabilities 提示，非构建失败）
cd frontend && npm run lint           exit 0（oxlint 无输出）
cd frontend && npm run test           本机默认并发 OOM；--maxWorkers=2 时 40 files / 208 tests 全绿
cd frontend && npx tsc -b --pretty false   exit 0（无输出）
cd frontend && npm run build          built in 7.34s，exit 0
mvn -q test                           exit 0；648 tests / 106 classes，0 failures / 0 errors / 0 skipped；JaCoCo 行覆盖 80.66%（4420/5480）≥ 0.70
```

**环境说明（如实记录）**：与 b3 同类，本机内存紧张，Vitest 默认按 CPU 数派生 worker 会 `JavaScript heap out of memory` 中止；限定 `--maxWorkers=2` 后同一套用例全绿。未改 `package.json`/`vitest.config.ts`（不在 Allowed paths），CI 在正常 runner 上运行原样 `npm run test`。

后端也遇到一次宿主资源问题：一次重跑在 surefire fork 阶段失败（`fork: Resource temporarily unavailable`，进程退出码 `0xC000012D`，即系统提交内存不足），属于环境故障而非测试失败；随后原样重跑 `mvn -q test` 得到 exit 0、648 tests / 0 failures / 0 errors / 0 skipped、覆盖率 80.66%。

### README 计数

三处（徽章、Testing 段落、命令块）按实测同步：Java 643 → **648**，classes 仍 106；frontend 204 → **208**，files 仍 40。由于 AC4 要求新增/扩展后端测试，后端计数同样发生变化，故三处中的 Java 侧一并按实测更新——所有 README 改动均为计数，未动其它内容。这与 `AGENTS.md`「改了计数就在同一提交同步徽章和 Testing 段」一致。

### diff 清单（相对 base `c313ad0`）

```text
README.md
frontend/src/pages/PostDetailPage.test.tsx
frontend/src/pages/PostDetailPage.tsx
plans/design-b4-nx-prompt.md
src/main/java/com/nexus/campus/agent/AiReviewLogMapper.java
src/main/java/com/nexus/campus/controller/AiLogController.java
src/test/java/com/nexus/campus/controller/AiLogControllerIntegrationTest.java
src/test/java/com/nexus/campus/service/VibePostServiceImplTest.java
```

8 个文件均在 Allowed paths 内。`VibePostServiceImpl.java` 在 Allowed paths 中但无需改动（选择逻辑落在它已经调用的 Mapper 查询里）。未改 schema、未改其它页面、未改 ticket、未新增依赖、未改既有断言。

### 未做 / 说明

- 未实现 replacement reviewer：仍只读 shipped `prompt-review-agent`，code 帖仍只读 `code-review-agent`。
- `README.md:350-353` 仍写着「replacement reviewer 的行记录了但读不回来」；本次修复只覆盖 `prompt-review-agent`，且 Allowed paths 把 README 改动限制在计数，故未改这段叙述，留待单独文档提交。
- 未改 `UserProfileSummaryService` 文件本身；它经由同一个 Mapper 查询自然获得与用户证据一致的 population。
- 未合并、未关闭 PR。
