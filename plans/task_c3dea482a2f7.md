# Nexus 改版 P0 — 实现契约

Task ID: `task_c3dea482a2f7`
Status: **已冻结（2026-12-17，任务下发时由协调者书面给定）。**
Worktree: `D:/orca/workspaces/nexus-vibe/nexus-p0`
Branch: `shing26/nexus-p0` (based on `master`)

## Allowed paths

```
plans/task_c3dea482a2f7.md
src/main/java/com/nexus/campus/**
src/main/resources/**
src/test/java/com/nexus/campus/**
ai-service/src/main/**
ai-service/src/test/**
ai-service/openapi/**
frontend/src/**
frontend/vite.config.ts
frontend/index.html
docker/nginx/**
docker-compose*.yml
README.md            # only test count badge / Testing section if counts change
```

## Deliverables (only 1–5)

1. Unify the score scale to 0–100 across API, badges/verdict stamps, a11y labels,
   search filters, theatre scores and labels; remove `/10` and `60+` old-scale copy.
2. Add an AI review card to post detail: verdict stamp, findings list, and three
   switchable tabs (replay / raw output / repair record), with seed posts first and
   findings anchored to code lines where evidence exists.
3. Disable TanStack devtools for demo/production and remove the translation floating ball.
4. Serve the frontend production build as static files instead of the Vite dev server;
   local verification must not expose `/@vite/client` or `/src/main.tsx`.
5. Clean seed data: remove duplicate posts, make view/like counts credible or clearly
   labelled as seed/demo, and fix review-activity ordering and status contradictions.

## Acceptance criteria

1. Grep of UI copy and a11y labels finds zero occurrences of `/ 10` and `60+` old-scale wording.
2. Seed-post API returns no duplicate titles.
3. The same post never appears in review activity as both approved and blocked.
4. Any seed post detail page shows the AI review card and all three tabs switch; screenshot recorded.
5. Production build served locally: homepage HTML contains neither `/@vite/client` nor
   `/src/main.tsx`; curl + grep output recorded.
6. All repository baseline build/test commands pass; commands and outputs recorded verbatim.
7. Forum skeleton remains intact; homepage screenshot recorded.

## Verification commands

```bash
mvn -B test
cd frontend && npm run test
cd frontend && npm run lint
cd frontend && npm run build
cd docker/observability/alert-bridge && python -m unittest test_alert_bridge
```

## Forbidden

- Only deliverables 1–5; do not start the second/third-batch identity, P1, or innovation work.
- Do not merge into `master`, deploy, publish, spend Bolts, force-push, or alter the README demo link.
- Do not add new dependencies without stopping and reporting to Shing.
- Do not put credentials in the repository.
- Do not delete or weaken failing tests to make CI pass.
- Implementer does not self-adjudicate final acceptance; evidence goes to the coordinator for an
  independent verifier session.
