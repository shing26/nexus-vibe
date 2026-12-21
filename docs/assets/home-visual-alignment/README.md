# Home visual alignment evidence (2026-12-21)

Captured against the local live stack (`http://localhost:8080`) from the worktree frontend on
`shing26/nxvf-home`, Chromium via Playwright, viewport **1280×800**, locale `zh`, light theme,
first visit (no `nexus.home.hero.visitedAt`), fresh favorite storage.

## Images

- `side-by-side-home-1280x800.png` — reference sample (`docs/design-samples/sample-nexus-home.png`,
  resized 1281×801 → 1280×800) next to the logged-in implementation (`impl-home-auth-1280x800.png`).
  Both panels are 1280×800.
- `side-by-side-home-guest-1280x800.png` — reference sample next to the guest implementation
  (`impl-home-guest-1280x800.png`).
- `impl-home-auth-1280x800.png` — logged-in state: blue 发布 button, blue avatar + name, full
  「我的」 group and 维护工具.
- `impl-home-guest-1280x800.png` — guest state (favorite clicked on the first row: 收藏 → 已收藏).
- `impl-post-detail-1280x800.png` — post detail reached by clicking the first post title from home.

## Spec-by-spec evidence

1. **Light theme, blue primary** — `document.documentElement.className` empty, body background
   `rgb(255, 255, 255)`; blue 发布 button and blue avatar visible in `impl-home-auth-1280x800.png`.
   `frontend/src/stores/themeStore.ts` now defaults `dark: false`; the navbar toggle still switches
   to dark. This is a shell-wide default change (explained in the PR).
2. **Chinese UI** — sidebar, navbar placeholder, banner, entry strip/cards, tabs, post chips and all
   three rail card titles render in Chinese (see both side-by-sides); only proper nouns
   (`Prompt`, `AI`, `Showcase…` seed title) stay in their original form.
3. **Post feed as main body** — at 1280×800 the first screen shows the filter tabs
   (热门 / 最新 / AI 验证 / 急诊 / Prompt) and 3 post rows (hot feed has 3 public rows on this
   stack). Each row: coloured avatar block, title, `AI 评审 5/100` (or `AI 评审 · 未评审`) chip,
   severity chip where the review recorded one, `作者 · 频道 · 时间`, like/comment/view counts and
   the favorite button.
4. **Left navigation** — 社区: 社区公告 / Prompt 工坊 / 作品展示 / Agent 实战 / Vibe Coding /
   代码急诊室 / 资源聚合 / 标签 / 服务状态与最近评审 (amber dot); 我的 (signed in): 创作物库 /
   投稿流程 / 我的帖子 / 草稿 / 消息 / 设置 / 维护工具. Guest state: no 我的 group, no errors.
   Navbar shows 发布 + avatar when signed in, 注册 when guest.
5. **Right column** — 本周精选 (top 3 reviewed posts by `score*10 + min(200, (likes + 2*comments)*5)`,
   each with `/100`), 热门标签 (`#tag` + post count from `/tags/usage`), 社区规则 (4 rules +
   「查看完整规则 →」 to `docs/community-rules.md`). Rail starts at x=964 and is 300px wide, matching
   the sample.
6. **Degradation banner** — live stack reports `ai-review` degraded: yellow banner shows the
   Chinese copy about queueing and ordered review without silent pass, queue count
   (`排队中 0 篇` on this stack), `已发布帖子不受影响`, and a close button. When
   `/status/capabilities` returns `[]` the banner (and its wrapper) renders nothing.
   **Queue-count source caveat**: no public queue-depth endpoint exists and this round may not
   change the API, so the count scans the public feed for posts whose `status` is pending or whose
   `aiReviewed` marker is reviewing/failed; `0` is what the current public feed reports.
7. **START HERE entry zone** — collapsed 「从这里开始」 strip (quick links 读帖子流 / 看 AI 失败 /
   发带代码的帖子 + 展开) + featured review card + 混沌剧场 entry card (`5 个场景`). The feed's first
   row starts at y≈406, so all three plus tabs and 3 rows fit in 1280×800. 展开 keeps the full guide
   (three start paths, four missions, 智能体观察 → `/channel/agents`); a stored
   `nexus.home.hero.visitedAt` marks returning visitors (欢迎回来) and every new visit starts collapsed.
8. **Scores `/100`, favorite in-row** — score chips, showcase card, weekly rail and post detail all
   print `/100`. The favorite button sits in each row; clicking moves it from 收藏 (outline star) to
   已收藏 (gold star, `aria-pressed="true"`). **Favorites are device-local** (localStorage
   `nexus-vibe-favorites`): the backend has no favorite field and this round must not change the API.

## Guest path verified in the same Playwright run

Home first screen shows the feed → click first post title → `/post/2104516266387906562` detail
loads (`impl-post-detail-1280x800.png`) → back home → 混沌剧场 entry navigates to `/theatre`
(「混乱剧场」 renders). Favorites click verified before the screenshot (`收藏` → `已收藏`,
`localStorage` record written). Console errors: 0; page errors: 0.
