# Home visual alignment evidence (2026-12-22, P1 fix round)

Captured against the local live stack (`http://localhost:8080`) from this worktree's frontend
(`shing26/nxvf-home`, merged with `origin/master` at `b7c3e5a`), Chromium via Playwright,
viewport **1280×800**, locale `zh`, light theme, fresh favorite storage.

The main side-by-sides show the **returning-visitor** state (`localStorage`
`nexus.home.hero.visitedAt` set), which is the state the reference sample depicts: the compact
「从这里开始」 strip above the two entry cards. A separate first-visit capture shows the expanded
guide still leaves 3 post rows and the full right rail inside the same 1280×800 first screen.

## Images

- `side-by-side-home-1280x800.png` — reference sample (`docs/design-samples/sample-nexus-home.png`,
  resized 1281×801 → 1280×800) next to the logged-in implementation (`impl-home-auth-1280x800.png`).
  Both panels are 1280×800 (canvas 2560×840 including the 40px label bar).
- `side-by-side-home-guest-1280x800.png` — reference sample next to the guest implementation
  (`impl-home-guest-1280x800.png`).
- `side-by-side-home-first-visit-1280x800.png` — reference sample next to the first-visit
  implementation (`impl-home-first-visit-1280x800.png`, expanded guide).
- `impl-home-auth-1280x800.png` — logged-in returning state: blue 发布 button, blue avatar + name,
  full 「我的」 group and 维护工具.
- `impl-home-guest-1280x800.png` — guest returning state, fresh favorites (收藏 button in each row).
- `impl-home-first-visit-1280x800.png` — first visit: expanded 「从这里开始」 guide.
- `impl-post-detail-1280x800.png` — post detail reached by clicking the first post title from home.
- `impl-theatre-1280x800.png` — Chaos Theatre reached from the 混沌剧场 entry card.

## Measured first-screen geometry (returning state, 1280×800)

| Element | Measured |
| --- | --- |
| Main column | x=208, width=740 |
| Right rail | x=964, width=300, y=126.9, height=643.8 (ends y≈770.6, fully inside 800) |
| 「从这里开始」 strip | y=126.9, height=71.9 |
| First-visit expanded guide | y=126.9, height=129.6 |
| Post rows (returning) | y=406.3 / 502.4 / 598.5, each ≈96px tall; row 3 ends y≈693.6 |
| Post rows (first visit) | y=464.0 / 560.1 / 656.3; row 3 ends y≈751.4 |

## Spec-by-spec evidence

0. **P1 fix round (2026-12-22)** — only the two verifier-failed P1 items changed; all
   screenshots and side-by-sides here were recaptured after them. (a) The left community rail
   is back to the contract's **nine** entries — the master-merged 「社区发现」 row moved out
   of the rail into the home entry zone (collapsed-strip quick link and the existing Discover
   guide card), so `/discover` stays reachable without adding a tenth community row.
   (b) Every home row now carries a severity chip: rows with a recorded verdict keep the real
   tone and value, while the live feed's null-severity / unreviewed rows show the neutral
   light capsule 「严重度 未定」 (`Severity` + `pending` in English) beside `AI 评审 5/100`
   or `AI 评审 · 未评审`; no score or severity is invented.

1. **Light theme, blue primary** — `document.documentElement.className` empty, body background
   `rgb(255, 255, 255)`; blue 发布 button and blue avatar visible in the logged-in side-by-side.
   `frontend/src/stores/themeStore.ts` defaults `dark: false`; the navbar toggle still switches to
   dark. This is a shell-wide default change (explained in PR #104).
2. **Chinese UI** — sidebar, navbar placeholder, banner, entry strip/cards, tabs, post chips and all
   three right-rail card titles render in Chinese (see both returning side-by-sides); only proper
   nouns and seed titles keep their original form.
3. **Post feed as main body** — at 1280×800 the first screen shows the filter tabs
   (热门 / 最新 / AI 验证 / 急诊 / Prompt), the ranking note, and 3 post rows (the public hot feed
   has 3 rows on this stack). Each row: coloured avatar block, title, `AI 评审 5/100` (or
   `AI 评审 · 未评审`) chip, **an always-present severity chip**, `作者 · 频道 · 时间`,
   like/comment/view counts and the favorite button. On the live feed all three rows have a
   null `reviewSeverity`, so all three render the neutral light pill 「严重度 未定」
   (`border-vibe-border bg-vibe-surface text-vibe-muted`): confirmed in the capture report row
   text (`… 5/100 | 已校验 | 严重度 | 未定 …`, `… 未评审 | 严重度 | 未定 …`). A row with a
   recorded severity renders its real value and tone (低/中/高/严重).
4. **Left navigation** — 社区, **exactly the nine contract entries**: 社区公告 / Prompt 工坊 /
   作品展示 / Agent 实战 / Vibe Coding / 代码急诊室 / 资源聚合 / 标签 / 服务状态与最近评审
   (amber dot); 我的 (signed in): 创作物库 / 投稿流程 / 我的帖子 / 草稿 / 消息 / 设置 / 维护工具.
   Guest state: no 我的 group, no errors. Navbar shows 发布 + avatar when signed in. The master
   `/discover` entry moved out of the community rail: it is the 社区发现 quick link in the
   「从这里开始」 collapsed strip (and the Discover card in the expanded guide), and `/discover`
   still renders its page without errors. Sidebar regression test asserts the community group
   has 8 links + the status details = 9 entries and no Discover row; the layout test asserts the
   collapsed-strip 社区发现 link points at `/discover`.
5. **Right column (three cards, all fully visible)** —
   - 本周精选: top 3 reviewed posts by `score*10 + min(200, (likes + 2*comments)*5)`, each with
     `/100` (live: 7/100, 7/100, 7/100 from the public feed).
   - 热门标签: `#tag` + post count from `/tags/usage` (live: #Claude 7, #Open Source 6, #Agents 2,
     #GPT-4 2, #Fine-tuning 1, #RAG 1).
   - 社区规则 (`CommunityRulesCard` merged from master): 6 rule items + footer +
     「查看完整规则 →」 linking to `COMMUNITY_RULES_URL` (`docs/community-rules.md`).
6. **Degradation banner** — live stack reports `ai-review` degraded: the yellow banner shows the
   Chinese copy about queueing, ordered review after recovery and no silent pass, queue count
   (`排队中 0 篇` on this stack), `已发布帖子不受影响`, and a close button. When
   `/status/capabilities` returns `[]` the banner (and its wrapper) renders nothing.
   **Queue-count source caveat**: no public queue-depth endpoint exists and this round may not
   change the API, so the count scans the public feed for posts whose `status` is pending or whose
   `aiReviewed` marker is reviewing/failed; `0` is what the current public feed reports.
7. **START HERE entry zone** — returning visitor gets the collapsed 「从这里开始」 strip (quick
   links 读帖子流 / 看 AI 失败 / 发带代码的帖子 / 社区发现 → `/discover` + 欢迎回来 + 展开)
   directly above the featured review card and the 混沌剧场 card (`5 个场景`); first visit opens
   the compact guide (读帖子流 / Discover → `/discover` / 看 AI 失败 / 发带代码的帖子, mission
   links and 智能体观察 → `/channel/agents`). The fourth collapsed link stays on one line and
   the strip height is unchanged (71.9px). Both states keep tabs + 3 rows on the 1280×800 first screen (`data-collapsed`
   is `false` on first visit, `true` for returning visitors; `hero-expand` ↔ `hero-collapse`).
   The stored `nexus.home.hero.visitedAt` marks the return visit; collapse/expand is per-visit.
8. **Scores `/100`, favorite in-row** — score chips, showcase card, weekly rail, favorites card and
   post detail all print `/100`. The favorite button sits in each row; clicking moves it from 收藏
   (outline star) to 已收藏 (gold star, `aria-pressed="true"`), writes the localStorage record shown
   in the capture report, and toggles back to 收藏. **Favorites are device-local** (localStorage
   `nexus-vibe-favorites`): the backend has no favorite field and this round must not change the
   API. The merged `FavoritesCard` renders below the feed (empty state → saved item with remove).

## Guest path verified in the same Playwright run

Home first screen shows the feed → click first post title → `/post/2104516266387906562` detail
loads (`impl-post-detail-1280x800.png`) → back home → 混沌剧场 entry navigates to `/theatre`
(「混乱剧场」 renders, `impl-theatre-1280x800.png`) → `/discover` renders. Favorite toggle verified
in both directions (`收藏` → `已收藏` with `aria-pressed="true"` and the localStorage record →
`收藏` with `aria-pressed="false"`). Console errors: 0; page errors: 0.

## Tests

`npx vitest run --maxWorkers=2` (run with `--maxWorkers=2` because the default worker pool hits
this machine's memory ceiling): **326 tests / 61 files**, all passing, including the merged
NX-GRAFT-2 graft tests (`HomePage.graft.test.tsx`, `PostCard.graft.test.tsx`,
`PostDetailPage.graft.test.tsx`, `TheatrePage.graft.test.tsx`, etc.), the home layout, row,
and store tests, and the two P1 regression tests: `Sidebar.test.tsx` (community group is
exactly nine entries and no Discover row) and `PostCard.home.test.tsx` (null severity →
neutral 「严重度 未定」/ `Severity pending` chip, unreviewed row keeps chip + 未评审 credential,
recorded severity keeps its real value). `npm run lint` and `npm run build` are clean.
