# B6-NX — submit tags on create and filter posts by tag

Status: implemented; backend and frontend gates green; open for review (PR #93)
Base: `94d223b21c3caeeca37878f322d01db7ed70b1e8`

## Scope

Close the gap between "a tag field exists" and "tags work":

- The create page parsed a comma-separated string into a local draft field but never put it in the
  `POST /api/v1/posts` body, so tags were silently lost. It now resolves names (case-insensitive,
  trimmed, empty items ignored) against `GET /api/v1/tags` and submits ids; an unmatched name is
  named in an inline error and blocks the submit instead of being dropped.
- `GET /api/v1/posts` now accepts an optional integer `tagId`. With it, only published posts
  carrying that tag are returned; it composes with `categoryId`, keyword, type, language, score,
  sort and paging. An unknown tag, or a tag whose only posts are held, answers an empty page with
  `200`. Without `tagId` every branch behaves as before.
- `/tags` chips link to `/search?tagId=<id>` instead of free-text `q=<name>`; `/search` reads
  `tagId`, sends it to `/posts`, includes it in the query key, and clears it with the other
  filters.

The edit page is deliberately untouched: the backend still replaces tags only when a request
carries `tags`, so editing a body keeps the existing associations.

## Acceptance

1. Create page submits `tags: number[]` (only when non-empty) resolved from existing tag names.
2. Any unmatched name blocks submission with an inline error that names every unmatched tag.
3. `GET /api/v1/posts?tagId=` filters to that tag, combines with other filters, and answers an
   empty 200 page for unknown/held-only tags; omitting `tagId` is unchanged.
4. `TagsPage` chips link to `/search?tagId=<id>`; `SearchPage` queries `/posts` with `tagId`,
   including when it is the only filter.
5. No change to `PostCreateRequest`, no SQL string concatenation, no migration, no new dependency.

## Files

Backend: `PostController`, `VibePostService`/`VibePostServiceImpl`, `VibePostRepository`/
`MyBatisVibePostRepository`, `VibePostMapper`.

Frontend: `CreatePostPage`, `TagsPage`, `SearchPage`, `zh.json`/`en.json` (one error string), and
the three new page tests.

Tests: `PostControllerIntegrationTest` extended with tag filter, combined-filter, empty-page,
unchanged-default and create-with-tags cases.

## Rejected

- **Resolving names on the server** (e.g. a `tagNames` request field): would widen the create
  request contract, which the frozen contract forbids. The directory endpoint already publishes
  id/name pairs, so the client resolves against it.
- **Name matching with a new backend lookup endpoint**: unnecessary surface; `GET /api/v1/tags`
  already returns every active tag.
- **A JOIN in `selectFilteredPage`**: an `EXISTS` subquery keeps the row and count shape identical
  when combined with existing conditions and cannot duplicate a post that carries the tag once.
- **Treating `hot=true` as compatible with `tagId`**: the hot list is site-wide and would answer a
  different question. With `tagId` present the filtered path wins.
