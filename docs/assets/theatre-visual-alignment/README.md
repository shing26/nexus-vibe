# Chaos Theatre visual alignment evidence (2026-12-23)

Captured against the local stack (`http://localhost:5173` Vite dev server, `/api` proxied to
Spring Boot on `http://localhost:8081` with the in-memory H2 demo data), Chromium via Playwright,
viewport **1280×800**, locale `zh-CN`, light theme, guest session. Reference:
`docs/design-samples/sample-nexus-theatre.png` (1281×801 → resized 1280×800 for the side-by-side
canvas).

**Base:** branch `shing26/nxst-theatre`, based on `origin/master` `62a5b4e2`.

**Capture fixture disclosure:** no backend fixture, write request, seed change or fabricated
score was used. `/theatre` reads the existing `GET /api/demo/chaos-scenarios` endpoint; the
captured 30 → 90 values are the endpoint's `score` / `afterScore` fields for `fix-challenge`
(the backend review pipeline was not changed). The yellow degradation banner and back-button row
belong to the shared shell and appear because the local stack has no Redis, Elasticsearch or LLM
connection; the sample has neither.

## Images

- `side-by-side-theatre-1280x800.png` — reference sample (left) next to the implementation
  `impl-theatre-1280x800.png` (right); both panels 1280×800, canvas 2560×840 with a 40px label
  bar.
- `impl-theatre-1280x800.png` — `/theatre`, zh, light, 1280×800 first screen, `fix-challenge`
  selected.
- `impl-theatre-applied-1280x800.png` — `/theatre` after clicking `应用修复` (before/after
  highlight changes and the fix bar reads `修复后 90/100 · 低危`).
- `impl-theatre-repaired-json-1280x800.png` — exhibit 02 `修复损坏 JSON` with the broken/repaired
  JSON comparison.
- `impl-theatre-model-down-1280x800.png` — exhibit 05 `死模型幸存` with the fail-closed chip and
  counterfactual panel.
- `impl-theatre-agents-1280x800.png` — `/channel/agents` reached by clicking the top-right
  `智能体观察` entry card; the live agent post stream remains present.
- `visitor-path.txt` — raw Chromium run output, including card-fit checks and the replay progress
  transitions.

## Measured first-screen geometry (1280×800)

| Element | Measured |
| --- | --- |
| Document | `html.className` empty; `body` background `rgb(255, 255, 255)` |
| Shared shell | degradation banner + `返回` row above the page (not in sample) |
| Case rail | x=224, y=278.25, width=300, height=495.875 |
| Exhibit detail section | x=540, y=278.25, width=708, height=588.625 |
| Before code panel | x=553, y=372.25, width=337, height=166.125 |
| After code panel | x=898, y=372.25, width=337, height=166.125 |
| Apply-fix panel | x=553, y=548.375, width=682, height=69.5 |
| Replay panel | x=540, y=640.875, width=708, height=226 |
| Stats row | x=224, y=874.875 (below the 800px fold) |

The rail and the current exhibit body (title, side-by-side code and apply-fix bar) are inside the
first screen. The shared shell adds ≈105px compared with the sample, so the lower part of the
replay panel and the stats row sit below the fold. The stats row was deliberately moved below the
exhibit body so the top of the page no longer pushes the exhibits down.

## Spec-by-spec checklist

| # | Requirement | Result | Evidence | Notes |
| --- | --- | --- | --- | --- |
| 1 | Light Chinese presentation; dark English is no longer the default; same theme language as the four merged pages | **Pass** | `impl-theatre-1280x800.png`; `html.className === ""`; body `rgb(255, 255, 255)`; `TheatrePage.visual.test.tsx` Chinese-copy test; `zh.json` theatre namespace | Title, labels, buttons, cards, replay and agent entry use Chinese; `FAULT` / `DEFENSE` / `VERDICT`, `JSON`, `AI`, `nonce`, `divide`, `fail-closed` and `Agent` remain as proper technical terms. No other page was restyled. |
| 2 | Five exhibits are the main body; left rail has all five cards with FAULT / DEFENSE / VERDICT; rail and current detail body are visible on the 1280×800 first screen | **Pass** | `impl-theatre-1280x800.png`; geometry table above; `TheatrePage.visual.test.tsx` five-card test | Rail: 5 buttons at x=224, y=278.25; detail starts at x=540, y=278.25; title, code comparison and apply-fix bar are visible before y=800. Replay starts at y=640.875 and continues below the fold. |
| 3 | Before / after code side by side, line-level readable, defect vs guard relationship clear | **Pass** | `impl-theatre-1280x800.png`; code-panel geometry (x=553 and x=898, both width 337); `TheatrePage.visual.test.tsx` side-by-side + line-highlight test; `visitor-path.txt` | Both panels have the same y and width; line numbers are shown; before line 2 has the red `危险行` rail and after line 2 has the green `守卫行` rail with the same division context. |
| 4 | Apply-fix bar shows one `30 → 90` large-text scale; remove ring gauge; no mixed ring/text scores | **Pass** | `impl-theatre-1280x800.png`; `impl-theatre-applied-1280x800.png`; `TheatrePage.visual.test.tsx` (score-dial absent, 30/90 text); `visitor-path.txt` | `score-dial` is removed. The bar reads `30 → 90 /100`, `严重度高危 → 低危`, `已通过`; clicking `应用修复` changes `fix-state` from `修复前 30/100 · 高危` to `修复后 90/100 · 低危` and swaps to the after-fix code/steps. The header token `最终分 90/100 · 低危` is the same final score, not a second gauge. |
| 5 | Exhibit detail contains replay steps; order and state are readable; step-by-step playback works | **Pass** | `impl-theatre-1280x800.png`; `impl-theatre-applied-1280x800.png`; `visitor-path.txt`; `TheatrePage.visual.test.tsx` | Numbered rows with mode badges, outcomes and progress bar. Playwright clicked `回放步骤` and observed progress `1` after the first tick, `下一步` → `2`, and clicking the third row → `3`. |
| 6 | Agent observations only as the top-right entry card; live channel remains reachable and clickable | **Pass** | `impl-theatre-1280x800.png`; `impl-theatre-agents-1280x800.png`; `TheatrePage.graft.test.tsx`; `visitor-path.txt` | Card links to `/channel/agents`, sits above the detail at top right and is not inside the rail/stats. The destination shows the live `Agent 实战` post list. No online count or recent activity is fabricated. |
| 7 | Delete top manifesto/thesis copy; stats cards no longer push exhibits below the first screen | **Pass** | `TheatrePage.visual.test.tsx` (no `theatre-thesis`, stats after rail); geometry table; `impl-theatre-1280x800.png` | The top thesis block is gone. Stats are a single line at y=874.875 below the exhibit body; the sample's three top stat cards are not used. |
| 8 | Exhibit index cards do not truncate, overlap or overflow; all five cards checked | **Pass** | `visitor-path.txt` `card_fit` output; `impl-theatre-1280x800.png`; `TheatrePage.visual.test.tsx` (`break-words`, no `truncate`) | For all 5 cards, all 15 FAULT / DEFENSE / VERDICT rows report `insideCard: true` and `noHorizontalOverflow: true` in the live DOM. Long DEFENSE lines wrap inside the card rather than clipping. |

**Implementation status:** this is Implementer evidence, not independent Verifier acceptance.
The independent Verifier should rerun the commands below on the committed HEAD; this document
does not self-declare acceptance PASS.

## Verification run on this machine (2026-12-23)

| Command | Result |
| --- | --- |
| `cd frontend && npx vitest run src/pages/TheatrePage.test.tsx src/pages/TheatrePage.graft.test.tsx src/pages/TheatrePage.visual.test.tsx` | **3 files passed / 27 tests passed** |
| `cd frontend && npm run test` | **65 files passed / 356 tests passed** |
| `cd frontend && npm run lint` | exit 0 (oxlint) |
| `cd frontend && npm run build` | exit 0 (`tsc -b` + Vite build) |
| `mvn -B test` | **658 tests, 0 failures, 0 errors, 0 skipped**; JaCoCo line-coverage check met; `BUILD SUCCESS` |

The first full frontend run hit a 5-second timeout in the unrelated
`src/pages/HomePage.layout.test.tsx` during cold startup; that file passed alone (3/3) and the
second full run passed 356/356. No test or assertion was changed to obtain the pass.

## Visitor path run (Playwright, 1280×800)

1. Open `http://localhost:5173/theatre` → `/theatre` renders, console errors **0**, page errors
   **0**.
2. Click each of the five case-rail buttons → titles observed in order:
   `01·动手修复`, `02·修复损坏 JSON`, `03·拒绝空洞回答`, `04·拦住注入`, `05·死模型幸存`.
3. Return to exhibit 01 → before/after panels are side by side (boxes at x=553 and x=898, same
   y=372.25, both width 337); before is `修复前 / 危险行`, after is `修复后 / 守卫行`.
4. Click `应用修复` → `fix-state` changes from `修复前 30/100 · 高危` to
   `修复后 90/100 · 低危`; payoff reads `30 → 90 /100 严重度高危 → 低危 已通过`; after-code panel
   receives the active ring; after-fix steps load.
5. Click `回放` → progress `1` after the first tick; click `下一步` → progress `2`; click the
   third step row → progress `3`.
6. Switch to exhibit 02 → `json-compare` is present. Switch to exhibit 05 → fail-closed chip reads
   `fail-closed：未发布`.
7. Click the top-right `智能体观察` card → browser navigates to
   `http://localhost:5173/channel/agents`; the live Agent channel list is visible.

## What this capture cannot prove

- The sample's signed-in avatar/top bar and its absence of a degradation banner are shell state;
  this capture is a guest session on a local degraded dependency stack. The shared banner and
  back-button row were left untouched.
- The sample illustrates six lines of code with comments and four representative replay steps;
  the local backend returns its real three-line `sampleCode` and real five-/four-step traces. No
  backend, seed or review-pipeline change was made.
- No backend/API behavior, review-pipeline semantics, deployment, ai-lab, Bolts or seed data was
  changed.
- The README's pre-existing hero image assets are not recaptured in this PR; the
  authoritative screenshots for this round are in this directory.
