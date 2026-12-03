# Nexus-Vibe 驳回理由入库 · 冻结契约（草案，待 owner 签收）

> 入库：2026-12-03。owner 已签收；以下为冻结原文，条款未改。

- task-id：`nexus-reject-reason-20261203`
- 仓库：`shing26/nexus-vibe`
- 基线：`master` `7d733eb00f889c5750553265d42ebdd4e749821d`（工作区 clean）
- 取代关系：`docs/plans/fe-3-post-status-visibility.md:49-50`、`:143-144` 中「禁止 schema 变更 / 理由只读不存」的限制；其余条款继续有效。

## 1. 目标

管理员在审核页填写的驳回理由不再丢失：理由、驳回时间、操作人持久化；作者在「我的创作 / 投稿流程 / 本人主页」优先看到人工理由。没有人工理由时，保持现有安全分类回退行为不变。

## 2. 已裁决的产品语义

1. **展示优先级**：人工理由 > 安全分类标签 > `Content policy check`。
2. **存储范围**：只保留最后一次驳回，字段为 reason、rejected_at、rejected_by；新驳回覆盖旧值。
3. **本次不修** `classifySafetyResult` 的子串误判（已另开 item 30）。
4. 历史人工理由从未落库，无法回填；修复从本次起生效。

## 3. Allowed paths（只允许改这些）

**后端**
- `src/main/java/com/nexus/campus/controller/AdminController.java`
- `src/main/java/com/nexus/campus/dto/AuditRequest.java`（仅补校验或注释）
- `src/main/java/com/nexus/campus/service/VibePostService.java`
- `src/main/java/com/nexus/campus/service/impl/VibePostServiceImpl.java`
- `src/main/java/com/nexus/campus/entity/VibePost.java`
- `src/main/java/com/nexus/campus/dto/PostPageVo.java`（仅在 wire 字段不变的范围内）
- `src/main/resources/schema.sql`
- `docker/mysql/init.sql`
- `docker/mysql/migrate-0010-add-post-rejection-reason.sql`（新增）
- `docker/mysql/rollback-0010-drop-post-rejection-reason.sql`（新增）
- `benchmark/migrations/rehearse-migrations.ps1`（仅 `$shapeByNumber` 增加 0010）

**测试**
- `src/test/java/com/nexus/campus/controller/PostStatusVisibilityIntegrationTest.java`（只增用例，不改现有断言）
- `src/test/java/com/nexus/campus/controller/AdminAuditReasonIntegrationTest.java`（新增）
- 如需补测试夹具，仅限 `src/test/java/com/nexus/campus/` 下与本次行为直接相关的文件；不得放宽现有断言

**文档**
- `docs/plans/nexus-reject-reason-20261203.md`（本契约，入库）
- `docs/plans/fe-3-post-status-visibility.md`（只加一行「本文的 schema 禁令已被新 plan 取代」，不改历史结论）
- `docs/runbook/restore.md`、`docs/plans/pre-deployment-checklist.md`（迁移清单加 0010）
- `docs/INDEX.md`（摘要更新）
- `README.md`（仅当测试计数需要按 `mvn test` summary 同步）

**前端（仅语义注释，无行为改动）**
- `frontend/src/types/post.ts`（`rejectionReason` 的注释改为「人工理由优先，回退安全分类」）

> 实现中若发现必须改 Allowed paths 之外的文件，先停下报告，不得自行扩权。

## 4. Forbidden

- 不改安全分类 / LLM 评审链路、`AiSafetyCheckListener`、`ai_review_log` 的语义与写入。
- 不把人工审核写进 `ai_review_log`；不改公开 ticker / stats 的统计口径。
- 不改 wire 字段名 `rejectionReason`；不改前端展示行为（PostCard / PostFlowPage / MyCreationsPage / AuditPage）。
- 不改被拒详情对作者 404 的行为；不新增管理员历史界面；本次不把理由写进系统消息。
- 不引入 approve/reject 的状态机约束（保持现状，另议）。
- 不新增生产依赖；不改 CI 配置；不改现有测试断言来迁就实现；不跳过或删除测试；不关闭 lint / typecheck。
- 不修改本契约 Allowed paths 之外的文件。

## 5. 实现约束

1. **实体字段不得直接叫 `rejectionReason`**，避免 `BeanUtils.copyProperties(post, vo)` 把理由带进公共 feed；建议 `rejectReason` / `rejectedAt` / `rejectedBy`，在 owner 视图显式映射到 `PostPageVo.rejectionReason`。
2. 主端点 `POST /api/v1/admin/audit/{id}`：`REJECTED` 时 reason 服务端必填，trim 后为空返回 400 且不改状态；长度上限 500 字符。
3. 兼容端点 `POST /api/v1/admin/audit/posts/{id}/reject`：保持可用；无 body 或空理由时允许理由为 null（回退安全分类），不得 500，并在契约文档中记录该兼容行为。
4. `approvePost` 成功时显式清空 `reject_reason` / `rejected_at` / `rejected_by`（注意 MyBatis-Plus 默认 NOT_NULL 更新策略不会把 null 写库）。
5. 作者可见性不变：只有 owner 且 status=3 返回理由；非 owner 与 active 行保持 null。
6. 理由随帖子硬删除（同表列，天然满足）。
7. 迁移 0010 必须可回滚；同步 `rehearse-migrations.ps1` 的 shape map 与文档清单。
8. 提交前跑全量后端测试，不以部分测试代替；测试计数以 `mvn test` summary 为准。

## 6. Acceptance criteria

- **AC1** 主端点带理由驳回后，库中该帖的 reason、rejected_at、rejected_by 正确写入。
- **AC2** 作者（owner）列表在 status=3 时优先返回人工理由原文。
- **AC3** 无人工理由时回退现有安全分类标签；A3 与 fallback 行为与现有测试一致。
- **AC4** 非 owner 与他人永远拿不到理由（现有 A4 断言不改仍绿）。
- **AC5** owner 的 active 行理由为 null。
- **AC6** 主端点 reason 为空或全空白 → 400，状态不变，不写理由。
- **AC7** approve 后三列被清空；再次驳回写入新值，不继承旧值。
- **AC8** 兼容端点无理由调用不报错，返回 200，理由为 null，展示回退安全分类。
- **AC9** 迁移：H2 schema 初始化通过；0010 与 rollback 在预演脚本下 exit 0；新卷 `init.sql` 建表含三列。
- **AC10** 公共 feed 与非 owner 响应不含人工理由（新增测试明确断言）。
- **AC11** wire 契约不变：`PostPageVo.rejectionReason` 仍存在；`FrontendWireTypeContractTest` 绿。
- **AC12** 后端全量测试绿；前端测试绿（前端只改注释也必须跑并记录）；`git diff --check` 干净。

## 7. Verification commands（Verifier 亲自重跑）

1. `mvn test`（后端全量；记录 passed / failed / skipped、exit code）
2. 前端按 `frontend/package.json` 的 test 脚本执行（如 `npm test -- --run`；记录实际命令与结果）
3. `pwsh -File benchmark/migrations/rehearse-migrations.ps1`（若脚本要求参数或环境，按仓库用法执行并记录）
4. `git rev-parse HEAD`、`git status --short`（证据绑定）
5. 定向复跑：`AdminAuditReasonIntegrationTest`、`PostStatusVisibilityIntegrationTest`

## 8. 证据与签收

- 独立 Implementer 在独立 worktree 实现；独立 Verifier（新会话）重跑全部验证命令，不接受实现方自评或转述日志。
- 证据绑定 HEAD SHA + `git status --short`。
- 人审四问 + 书面签收后才可合并；未签收前 PR 保持 open、不合并。

## 9. 本次需要 owner 签收

Allowed paths、AC1–AC12、Verification commands、Forbidden。签收后契约冻结。
