# 契约 — Nexus README 前端测试文件数 36→40（N5，冻结 v1.0，纯文档）

## 基线
仓库 shing26/nexus-vibe，base = master `2d5466f1`（2026-12-06 核实）。
事实：`README.md:575-576` 写「Frontend **197 tests / 36 files**」，而在 base 上实测 `frontend/src` 下 `*.test.ts(x)` 共 **40** 个文件（`git ls-files frontend/src | grep -cE '\.test\.(ts|tsx)$'` → 40），`npm run test` 实测 197 tests。36 是历史遗留。

## Allowed paths
- `README.md`（只改 `36 files` 这个数字）
- `plans/design-n5-readme-files.md`（契约原样 + 实施记录）

## Acceptance criteria
- **AC1**：README 中「197 tests / 36 files」改为「197 tests / 40 files」。197 不变（测试数没变）。
- **AC2**：README 其它内容一字不改；不碰代码。
- **AC3**：文件数用命令实测（40），PR 里贴命令与输出。

## Verification commands
```
git ls-files frontend/src | grep -cE '\.test\.(ts|tsx)$'   # 期望 40
cd frontend && npm ci && npm run test                        # 期望 197 tests
git diff --name-only 2d5466f1...HEAD                         # 只允许 README.md + plans/design-n5-readme-files.md
```

## Forbidden
- 改数字以外的任何内容；改代码/测试/配置；合并、关闭 PR。

## 说明
纯文档改动，按项目规则不走完整验收链路；仍由独立核对确认「数字=实测」后交 owner 签收合并。

---

# 实施记录（N5）

## 1. 工作区与基线

- 独立 worktree：`D:/orca/workspaces/nexus-vibe/nx-readme-files`，分支 `shing26/nx-readme-files`。
- 起点 `git rev-parse HEAD` = `2d5466f1241d7b0acbbe130bc882b164ef5ffa55`（即 base master `2d5466f1`）。
- 起点 `git status --short` =（空），干净。

## 2. 实测（命令与原始输出）

### 2.1 测试文件数

```
$ git ls-files frontend/src | grep -cE '\.test\.(ts|tsx)$'
40
```

### 2.2 前端测试套件

`npm ci` 已在本 worktree 完成（336 packages）。随后：

```
$ cd frontend && npm run test
> frontend@0.0.0 test
> vitest run

 RUN  v5.0.1 D:/orca/workspaces/nexus-vibe/nx-readme-files/frontend

 Test Files  40 passed (40)
      Tests  197 passed (197)
   Start at  02:59:36
   Duration  136.02s (environment 60%, setup 19%, import 12%, tests 6%, transform 4%)
```

结论：**40 个测试文件 / 197 tests**，与契约一致；197 不需要变。

## 3. 改动

`README.md` 唯一一处：把 `36 files` 改为 `40 files`（`git diff` 仅该行）：

```diff
 corpus renders the direct path's fixtures (2026-11-28). Frontend **197 tests /
-36 files**: the severity chip on topic rows (a reviewed row shows the reviewer's severity
+40 files**: the severity chip on topic rows (a reviewed row shows the reviewer's severity
```

## 4. 门禁核对

```
$ git ls-files frontend/src | grep -cE '\.test\.(ts|tsx)$'
40
$ cd frontend && npm run test
Test Files  40 passed (40)
     Tests  197 passed (197)
$ git diff --name-only 2d5466f1...HEAD
README.md
plans/design-n5-readme-files.md
```

三条均符合契约：数字 40、197 tests、diff 仅两个 Allowed 文件。
