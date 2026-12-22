# Community discover page visual alignment evidence (2026-12-22)

Captured against the local live stack (`http://localhost:8080` via this worktree's built SPA
served by `vite preview` with `/api` proxied to the stack), Chromium via Playwright, viewport
**1280×800**, locale `zh`, light theme, guest session, empty favorite storage. Reference:
`docs/design-samples/sample-nexus-discover.png` (1281×801 → resized 1280×800 for the side-by-side
canvas).

**Base:** branch `shing26/nxsd-b2-pages`, based on frozen baseline `00a6fdfe` (PR #104 home +
PR #105 post detail).

## Images

- `side-by-side-discover-1280x800.png` — reference sample (left) next to the implementation
  `impl-discover-1280x800.png` (right); both panels 1280×800, canvas 2560×840 with a 40px label bar.
- `impl-discover-1280x800.png` — `/discover`, zh, light, 1280×800 first screen, live data.
- `impl-discover-after-back-1280x800.png` — `/discover` after returning from a leaderboard post
  detail (visitor path check).

## Live data shown (no fixtures, no invented values)

- Leaderboard (`GET /api/v1/posts?hot=true&size=5&page=1&type=all`): the live endpoint returns
  **3** posts — `Release acceptance 20260928181847` (reviewed `5/100`, hot response has
  `reviewSeverity: null` → neutral 「严重度 未定」), `Prompt patterns for reliable structured output
  from LLMs` (unreviewed → 「AI 评审 · 未评审」), `Tailwind UI Prompt Architect` (unreviewed).
  Likes/comments are the returned `likeCount` / `commentCount` (1/1, 1/0, 0/0).
- Topics (`GET /api/v1/tags/usage`): 7 tags with real post counts (Claude 7, Open Source 6,
  Agents 2, GPT-4 2, Fine-tuning 1, RAG 1, Stable Diffusion 1). The live payload carries no
  weekly-gain field, so rows show the neutral 「N 帖」 and no invented 「本周 +N」.
- Help (`GET /api/v1/posts/unanswered?size=6`): 6 real unanswered posts, all with
  `aiReviewed: 0` → 「待评审」.
- Active this week: the live feed's newest post is 2026-09-28, older than the 7-day window, so
  the honest empty copy 「最近 7 天没有发帖作者」 is shown instead of fake members.
- Demo card: `GET /api/v1/showcase` returned the recorded showcase
  `Showcase: reviewing an unbounded cache with a stampede window` (`3/100`, normalised via
  `normalizeReviewScore`), plus the theatre entry.
- Rules card: four sample rules plus the link to `docs/community-rules.md`.

## Measured first-screen geometry (1280×800)

| Element | Measured |
| --- | --- |
| Shell | `html.className` empty, `body` background `rgb(255, 255, 255)` |
| Page heading | 「社区发现」, right-side 「本周 · 全频道」 |
| Leaderboard card | x=224, y=222, width=708, height=216 |
| Topics card | x=224, y=453, width=708, height=174 |
| Help card | x=224, y=643, width=708, height=378 |
| Right rail | x=948, width=300 |
| Active card | x=948, y=222, width=300, height=70 |
| Demo card | x=948, y=308, width=300, height=200 |
| Rules card | x=948, y=524, width=300, height=205 |

The shared shell's degradation banner (`ai-review` degraded from live `/status/capabilities`) and
`BackButton` row remain above the page, as on home/post-detail; the sample has neither. They add
≈105px, so the help card starts near the fold while the sample's help card is fully visible.

## Spec-by-spec evidence

1. **Light theme + Chinese UI** — `html.className` empty, body background `rgb(255, 255, 255)`;
   heading, nav, cards, status pills, demo pill/body, rules and favorites are in Chinese (the
   sample's `Read-only demo` pill is kept verbatim).
2. **Layout per sample** — two-column layout (main 708px + right rail 300px), 「社区发现」 heading
   with 「本周 · 全频道」 filter label, 「本周热帖」 card with rank numbers, title, author ·
   channel line, score chip, like/comment counts and per-row 收藏 button; 「话题」 pills in a
   two-column grid with counts and 「全部标签 →」; 「求助问答」 with status pills, title,
   author · channel line, 收藏 button and 「+ 提问题」 button; right rail 「本周活跃」, dark
   「公开演示」 card with the `Read-only demo` pill and 「进入演示 →」, and 「社区规则」 card.
3. **Chip vocabulary matches home/detail** — score chips use the shared label 「AI 评审」 and
   `/100` via `normalizeReviewScore`; reviewed rows use the shared score tone thresholds
   (≥80 success, ≥60 warning, else danger); unreviewed rows render the neutral
   「AI 评审 · 未评审」 with no `/100`; the severity chip is always present (`严重度 <level>` from
   the returned `reviewSeverity`, or neutral 「严重度 未定」 when the field is null/unknown).
   Covered by `DiscoverPage.visual.test.tsx`.
4. **NX-GRAFT-2 P2 fixed** — the leaderboard copy is now the sample/backend-aligned gravity-decay
   wording 「按重力衰减排序：新帖占优，点赞与评论顶起，老帖自然下沉」 instead of the old
   「按点赞数排序的公开帖子」, matching the `/posts?hot=true` gravity-decay ranking the page
   actually requests. `DiscoverPage.visual.test.tsx` asserts both the copy and the `hot=true`
   request parameter.
5. **Data honesty / neutral empty states** — no fake rows or counts; sections show neutral empty
   copy (active this week is empty on the live stack, as explained above); help status derives from
   returned `status`/`aiReviewed`; favorites use the existing device-local store and never claim
   server sync. Topic weekly gains render only when the endpoint supplies a numeric `weeklyGain`.
6. **Interaction** — 收藏 toggles `aria-pressed`, writes `nexus-vibe-favorites` and switches to
   「已收藏」; leaderboard/help/topic links navigate to `/post/:id`, `/search?tagId=:id`,
   `/post/new` and `/theatre`; sections keep loading/error/empty states with retry.

## Visitor path run (Playwright, live stack)

`/` (home) → `/discover` → click first leaderboard item → `/post/2104516266387906562` (post
detail) → browser back → `/discover` (re-rendered, screenshot
`impl-discover-after-back-1280x800.png`). Console errors: **0**; page errors: **0**. The same run
also confirmed the live score/severity chip text and empty active-week state.

## What this capture cannot prove

- The sample shows 5 hot posts, weekly topic gains, active members with comment counts and a
  signed-in avatar; the live stack simply does not return those fields/rows, so the implementation
  truthfully shows fewer rows, neutral topic counts and the empty active state.
- The shared degradation banner and back-button row are not in the sample and were left untouched.
- No backend, API, review pipeline or seed data was changed in this round.
