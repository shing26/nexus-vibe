# Post detail visual alignment evidence (2026-12-22)

Captured against the local live stack (`http://localhost:8080`) from this worktree's frontend
(`shing26/nxsd-post`), Chromium via Playwright, viewport **1280×800**, locale `zh`, light theme,
guest session, fresh favorite storage. The right-rail capture posts live data as served:
first post `2104516266387906562` (reviewed, `5/100`, verdict 已通过, `5` severity 低, 1 comment) and
second **medium** post `2096846916712546305` (reviewed, `4/100`, verdict 需要关注, severity 中).
The reference is `docs/design-samples/sample-nexus-post.png` (1281×801 → resized 1280×800 for the
side-by-side canvas).

**Base note:** the task named master `d1b82a5b` (PR #104) as the base, but GitHub was unreachable
from this environment (`127.0.0.1:31180` refused; direct fetch timed out) and local
`origin/master` ended at `b7c3e5a` (PR #103). The home-alignment branch `shing26/nxvf-home` was
merged locally into this branch (`558c04c`, containing `b2da045`, `67d0da3`, `1a1193d`), which is
the 326-test / 61-file home baseline. This branch was not pushed and no PR was opened from this
offline worktree.

## Images

- `side-by-side-post-detail-1280x800.png` — reference sample (left) next to the live guest
  implementation `impl-post-detail-1280x800.png` (right); both panels 1280×800, canvas 2560×840
  with a 40px label bar.
- `impl-post-detail-1280x800.png` — live guest first screen, `/post/2104516266387906562`.
- `impl-post-detail-fullpage.png` — same live post, full page (1280×1537): comments, composer,
  related posts and the full 「复核闭环」 card below the fold.
- `impl-post-detail-medium-1280x800.png` — live reviewed non-approved post:
  `AI 评审 4/100`, `严重度 中`, loop pill 「待修改」, step meta 「待修改」.
- `impl-post-detail-favorited-1280x800.png` — favorite toggled on: 「已收藏」, gold star,
  `aria-pressed="true"`, localStorage record in `nexus-vibe-favorites`.
- `impl-post-detail-anchor-fixture-1280x800.png` — **fixture-injected evidence state**, not a
  live review row: the live `/agent-logs/.../latest` response was intercepted and given one
  evidence quote that exists verbatim on line 3 of the live post body
  (`System.out.println("release acceptance");`); score/severity/verdict stay the live values.
  Shows the `评审锚定 · L3` badge, yellow anchored line and selected evidence card (`L3`).
- `impl-theatre-after-detail-1280x800.png` — `/theatre` after leaving the detail page (「混乱剧场」).
- `impl-discover-after-detail-1280x800.png` — `/discover` (「社区发现」).

Why the fixture: all 37 live posts were scanned through
`GET /api/v1/agent-logs/post/<id>/latest`; every live review row predates the `evidence`,
`model`, `promptVersion`, `attempts` and `durationMs` columns (all null/absent). The live
screenshots therefore truthfully show no anchored lines / 「未记录」 provenance; anchor
behaviour is additionally covered by `PostDetailPage.visual.test.tsx` (badge, clickable code
line, active line and evidence `aria-pressed`) and by this clearly labelled fixture capture.

## Measured first-screen geometry (guest, 1280×800, live first post)

| Element | Measured |
| --- | --- |
| Main column | x=208, width=740 |
| Right rail | x=964, width=300, top y=173 |
| AI review card | y=173 → 772 (height 599) |
| Re-completion loop card | y=784 → 1010 (height 226); starts at the 800px fold edge, fully visible on scroll/full page |
| Header title | y=173, 「Release acceptance 20260928181847」 |
| Code block | y≈344 → 502, line numbers visible, header `java` + 复制 |
| Comments heading | 「评论 1」 inline with the sentiment chips |
| Shell | `html.className` empty, `body` background `rgb(255, 255, 255)` |

The detail page starts at y=173 because the shared shell renders the live degradation banner
(`ai-review` degraded) and the shared `BackButton` row above every non-home page; the sample
has neither. The rail is sticky at `xl` and shorter than the page, so the loop card remains
reachable; the banner and back button were left untouched as shared shell.

## Spec-by-spec evidence

1. **Light theme + Chinese UI** — `document.documentElement.className` is empty (`""`), body
   background `rgb(255, 255, 255)`; sidebar, navbar, degradation banner, chips, code header,
   comments filter, composer and both rail cards render in Chinese. The light default and
   Chinese shell are inherited from the home batch (`themeStore` default remains `dark: false`);
   no shell component was changed in this round.
2. **Review card** — card title 「AI 评审」 with verdict pill (已通过 / 需要关注), score shown as
   `5/100` / `4/100` (`/100` unified), severity shown both in the header chip (`严重度 低` /
   `严重度 中`) and inside the card (低 / 中 from the review detail), summary
   「3 处发现」 / 「3 处发现 · 需修复后复核」, progress meter, model/calls/raw-log row,
   tabs 回放 / 原始输出 / 修复记录 (underline tabs), three finding sections with colored dots,
   「评审依据」 provenance block + disclaimer 「分数为评审参考，不构成模型准确率声明。」,
   and 「评审历史」 summary `v1 5/100`. Header chips use the home row vocabulary: score
   `AI 评审 <score>/100` (tone by score), severity always present and truthful; unreviewed
   posts render `AI 评审 · 未评审` and `严重度 未定` without any `/100`.
3. **Line anchoring** — live rows carry no evidence, so the live screenshot shows no anchor
   badge; unit tests and the fixture capture show: code header badge 「评审锚定 · L3」, yellow
   anchored line with `#code-anchor-0-3`, click on line sets `data-anchor-active="true"` and
   evidence `aria-pressed="true"` (and clicking evidence selects the line), keyboard
   Enter/Space supported. In the fixture capture after clicking line 3 the highlight background
   is `rgba(255, 236, 150, 0.55)` and evidence is pressed. Existing evidence-jump behaviour is
   preserved.
4. **Review loop** — 「复核闭环」 card with state pill, three steps (submission with
   `v3` when `versionCount` exists, review state + real time or neutral meta, decision), a
   working refresh button `review-refresh` (re-reads post + review queries; toast
   「评审状态已刷新」, measured post-read delta 1), and an edit-and-re-review link for the
   author/admin only. States observed live: approved (`已通过`, 「通过关闭 / 退回再改」 → 已通过)
   and needs changes (`待修改`, 「4/100 · 严重度 中」). There is no queue-depth or “nudge”
   API; no queue position or 催复核 button is fabricated. Reviewing/failed states are
   covered in `PostDetailPage.visual.test.tsx` (`复核中`, `评审失败`, no queue text).
5. **Meta / related / favorite** — author initial avatar + title + mono identity row
   `作者 · 频道 · 时间` (plus `v{n}` for prompt posts) with views/comments; tags from
   `post.tags` render as `#tag` chips when present (live first/medium posts have none; prompt
   posts do); actions inline at the right: like counter, 分享, 收藏. Favorite is operable in
   the row; on click it becomes 「已收藏」 with gold star and `aria-pressed="true"`, writes
   `nexus-vibe-favorites` (device-local, disclosed), clicking again returns to 「收藏」.
   Related posts render below comments, same-channel rows from the existing query, title in
   accent blue, score `/100` tone-coded (e.g. `3/100` red).
6. **Post body rendering** — markdown + `remark-gfm`, fenced code blocks keep syntax
   highlighting (GitHub-light tokens), language header, visible line numbers, copy button
   (`复制` → `已复制`, clipboard contents verified in tests), horizontal scroll and unknown
   language fallback.
7. **Truthful data** — scores are the normalized stored values; unreviewed posts never show
   `/100`; severity comes from the review detail or post (`reviewSeverity` is null on the
   live detail VO, so the recorded review severity is used); missing provenance fields show
   「未记录」 (5 fields on live rows); missing evidence shows 「证据 未记录」; comments show the
   real list count and keyword-heuristic label disclaimer; no invented forks/references or
   counts.

## Shared-component changes (flagged for approval)

These touch files outside the page itself; all changes are additive/optional and existing
defaults/tests are unchanged:

- `frontend/src/components/CodeBlock.tsx` — optional `showLineNumbers` and
  `onAnchorClick`; anchored lines use the sample's yellow fill/rail (Theatre keeps its
  `highlightLines` rail) and are keyboard/click selectable.
- `frontend/src/components/ui/ReviewStepStrip.tsx` — optional `compact` single-row icon strip
  for the 300px rail; default vertical list unchanged and still used by the pending box.
- `frontend/src/components/AiReviewTerminal.tsx` — detail-only component; new optional
  `defaultExpanded`, `compact` and `children`; score/meter/summary layout, findings clamp,
  inline provenance, whitespace/typography and card styling, all conditional branches for the
  rail; default collapsed tests still pass.
- `frontend/src/components/RelatedPosts.tsx`, `CommentSentimentFilter.tsx` — detail-only;
  restyled rows and optional inline heading.
- `frontend/src/i18n/locales/{zh,en}.json` — new keys for findings summary, anchor badge,
  loop states/steps, history and composer hint; zh `post.review.approved` now 「已通过」,
  zh comments heading `评论 {{n}}`, zh placeholder updated to the sample copy. Existing test
  strings in English are unchanged.
- `frontend/src/types/post.ts` — optional `authorAvatar` and `tags` fields.
- New regression tests: `frontend/src/pages/PostDetailPage.visual.test.tsx` (8 tests).

No backend API, review pipeline, seed data or existing module was deleted.

## Guest path verified in the same Playwright run

Home → click first post title → `/post/2104516266387906562` detail loads with review card,
header chips, code block, comments `评论 1`, composer placeholder
「写评论… @ai-agent 召唤 AI 助手复核这段代码」 and related section → favorite on/off →
review refresh button shows toast and triggers a fresh `/posts/:id` read → `/theatre` renders
「混乱剧场」 → `/discover` renders 「社区发现」. Console errors: 0; page errors: 0.
Anchor path (`before`: badge 评审锚定 · L3, no active line; after line click: active line true,
evidence pressed true; click evidence keeps both true) verified in the fixture context with
console/page errors 0.

## Tests, lint, build

`cd frontend && npx vitest run --maxWorkers=1 --reporter=dot`: **334 tests / 62 files**, all
passing (326/61 baseline + 8 new detail visual regression tests in
`PostDetailPage.visual.test.tsx`). A parallel `--maxWorkers=2` run on this machine hit a Node
"Zone Allocation failed - process out of memory" crash, so the final full run was serialized
to one worker. `npm run lint` (oxlint) clean; `npm run build` (`tsc -b && vite build`) clean.
Counts are synced in the root `README.md` badge, Testing section and verification command.
