# Publish page visual alignment evidence (2026-12-22)

Captured against the local live stack (`http://localhost:8080` via this worktree's built SPA
served by `vite preview` with `/api` proxied to the stack), Chromium via Playwright, viewport
**1280×800**, locale `zh`, light theme. Reference: `docs/design-samples/sample-nexus-publish.png`
(1281×801 → resized 1280×800 for the side-by-side canvas).

**Base:** branch `shing26/nxsd-b2-pages`, based on frozen baseline `00a6fdfe` (PR #104 home +
PR #105 post detail).

**Capture fixture disclosure:** `/post/new` is wrapped by the existing shared `AuthGuard`, which
redirects signed-out visitors to `/login`. To render the page for the screenshot the capture seeds
the app's own persisted auth key (`nexus-vibe-auth`, user `testuser`) in `localStorage` and answers
the shell's unread-count poll (`/api/v1/messages/unread/count`) locally with `{count: 0}`. No write
request is made and no account, token or seed data is fabricated on the server. The form fields
(title, content, change note) were typed into the real page to exercise the local pre-check; the
pre-check score is computed locally from that text (78/100), not a stored AI verdict.

## Images

- `side-by-side-publish-1280x800.png` — reference sample (left) next to the implementation
  `impl-publish-1280x800.png` (right); both panels 1280×800, canvas 2560×840 with a 40px label bar.
- `impl-publish-1280x800.png` — `/post/new`, zh, light, 1280×800 first screen with the typed
  sample-scenario input.

## Measured first-screen geometry (1280×800)

| Element | Measured |
| --- | --- |
| Shell | `html.className` empty, `body` background `rgb(255, 255, 255)` |
| Degradation banner | y≈62–110, shared shell (`ai-review` degraded from live `/status/capabilities`) |
| Back button row | y≈130, shared shell (`BackButton` on every non-home route) |
| Composer card | x=224, width=708 |
| Right rail | x=948, width=300 |
| Pre-check banner | x=224, y=692, width=708, height=119 (starts inside the 800px first screen) |
| Pre-check text (live) | `发布预检 预计分 78/100 … 涉资门禁警告 检出涉资动作 退款，未声明人工门禁超时策略 … 模型不可用时排队评审，不静默放行` |

The sample has no degradation banner or back-button row; both belong to the shared shell and were
left untouched (same decision as the home and post-detail batches). Because they add ≈105px above
the page, the composer was compacted so the pre-check banner still begins on the first screen; the
footer action row sits just below the fold.

## Spec-by-spec evidence

1. **Light theme + Chinese UI** — `document.documentElement.className` is empty and body background
   is `rgb(255, 255, 255)`; the title, hint, channel/tag labels, prompt config row, editor tabs,
   pre-check, rail cards and buttons all render in Chinese.
2. **Header and template selector** — heading 「发布帖子」 with the three-step hint
   「1 选模板 → 2 写内容 → 3 预检发布」; four template buttons in the sample order
   (Agent 复盘 / 代码求助 / Prompt 分享 / 作品展示), active state is the accent-filled pill.
   Covered by `CreatePostPage.visual.test.tsx`.
3. **Title, channel, tag tokens** — full-width title field; 「频道」 select; 「标签」 renders the
   parsed names as `#name ×` chips and removing a chip updates the underlying tag string. The raw
   comma-separated input remains editable for the existing tag-resolution contract.
4. **Prompt config row** — 「Prompt 配置」 + model select + temperature + context + 高级 action;
   the functional prompt template fields (post-type toggle, role, variables, worked example
   input/output) remain rendered below the pre-check so the `promptMetadata` / worked-example
   contracts are preserved, not hidden or removed.
5. **Editor tabs and status** — 编辑 / 预览 segmented control; right-side status shows the real
   local draft autosave time + character count after a draft is saved, otherwise the real token
   estimate (`~172 tokens` in the capture, because no draft was saved).
6. **Change note and version hint** — 「本版变更说明」 input with placeholder and 「将发布为 v{n}」
   chip derived from the stored draft's `versionCount` (v1 for a new post; never invented as v4).
7. **Publish pre-check + funds gate** — yellow warning banner (`bg-vibe-warning/15`) with
   「发布预检 预计分 <local score>/100」, honest caption that it is a local estimate, evidence-hint
   line counting the real warning checks, red funds line listing the real matched words, a local
   「跑预检」 button that re-runs the local evaluation and stamps the time, the right-side
   「模型不可用时排队评审，不静默放行」 note, and a compact ledger of the five real check statuses
   (title/body/code-or-prompt/safety/funds). No request is made; warnings use `role="status"`, not
   `role="alert"`. Covered by `CreatePostPage.precheck.test.tsx` and
   `CreatePostPage.visual.test.tsx`.
8. **Footer** — 「发布后进入 AI 评审队列，评审通过才进帖子流」 on the left; 保存草稿 and 发布帖子
   actions on the right; validation errors still take over `role="alert"` and persist until the
   next submit.
9. **Right rail** — 「我的」 (草稿箱 with the real device-local draft count, 创作物库 / 投稿流程 /
   消息 shown as neutral `—` because this page has no truthful source for them), 「账号」,
   「维护工具（管理员可见）」 and 「本地草稿」 cards. Counts in the sample (3 / 12 / 2 / 5) are not
   reproduced because the page has no API for them; no number is invented.
10. **Guest notice** — a blue banner with 登录 / 注册 links renders only when signed out; it is
    covered by tests. It is not in the screenshot because the AuthGuard fixture is signed in.

## What this capture cannot prove

- A signed-out visitor opening `/post/new` is redirected to `/login` by the existing shared
  `AuthGuard`; the screenshot therefore uses the local auth-persistence fixture described above.
  The sample's guest publish screen is not reachable in the current routing.
- No post was published and no backend write occurred during capture.
- The pre-check score is a local heuristic; the actual AI review only happens after publishing.
- Right-rail creation/flow/message counts are not wired to APIs and render neutral `—`.
