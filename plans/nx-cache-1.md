# NX-CACHE-1 — hot post detail two-level cache

Status: frozen for implementation
Base: `62a5b4e26737182fb4c16b88248a7fc193a565fd`
Implementation branch: `shing26/nx-cache-1`
Acceptance authority: independent Verifier; Implementer logs are evidence requests, not sign-off.

## Allowed paths

- `plans/nx-cache-1.md`
- `pom.xml`
- `benchmark/cache/**`
- `docs/adr/0027-two-level-hot-post-cache.md`
- `docs/research/nx-cache-1-benchmark.md`
- `src/main/java/com/nexus/campus/cache/**`
- `src/main/java/com/nexus/campus/config/RedisConfig.java`
- `src/main/java/com/nexus/campus/service/PostRankingService.java`
- `src/main/java/com/nexus/campus/service/impl/PostEditService.java`
- `src/main/java/com/nexus/campus/service/impl/VibePostServiceImpl.java`
- `src/main/resources/application.yml`
- `src/main/resources/application-prod.yml`
- `src/test/java/com/nexus/campus/cache/**`
- `src/test/java/com/nexus/campus/service/**`
- `src/test/resources/application-test.yml`

No file outside this list may be changed. The list is deliberately limited to the post-detail
read path, its mutation entry points, cache infrastructure/configuration, tests, benchmark and
decision/evidence documents.

## Acceptance criteria

1. `VibePostService.getPostDetail` is backed by a bounded Caffeine L1 cache and an optional Redis
   L2 cache. A read checks L1, then L2, then the database, and every successful or confirmed-missing
   L2/DB read is backfilled into the lower/upper level as applicable. The hot read path is
   `getPostDetail`; `hot`/ranking and listing endpoints are not cached by this item.
2. Redis is an acceleration/fallback dependency, not a new availability dependency: Redis
   unavailability or a malformed L2 value still falls through to the database. Cached values are
   copied before return so request-scoped fields such as `likedByMe` cannot leak between viewers.
3. Concurrent misses for one post id are coalesced (SingleFlight) with Caffeine's per-key loader;
   a hot rebuild causes one DB lookup rather than one per concurrent request.
4. Confirmed database misses use a bounded negative cache with a short TTL in both levels, so
   repeated reads of a missing id do not become a DB penetration path; failed loads are not cached.
5. Post edit and post delete invalidate the post's L1 and Redis L2 entry and publish a Redis
   Pub/Sub invalidation for peer instances after transaction commit (or immediately when no
   transaction is active). Receiving peers evict their L1 entry. Other post-detail mutations
   (approval/rejection, pin/unpin, restore version, fork) also call the same after-commit
   invalidation; indirect counter updates (view/like/comment) are not invalidated and their
   staleness is bounded by the positive TTL.
6. If an invalidation broadcast is lost, stale local data converges after the positive TTL. The
   configured values and the exact convergence bound are recorded in ADR-0027. TTL expiry never
   deletes or mutates post data.
7. Existing API payloads, authorization/visibility semantics, like Lua logic, drift
   reconciliation, and frontend behavior remain unchanged.
8. Unit/integration tests cover: L1→L2→DB order and backfill; missing-id short TTL; concurrent
   rebuild with one DB load; update invalidation reaching another cache instance; lost broadcast
   converging by TTL; and delete invalidation.
9. A repeatable benchmark compares uncached and two-level cached hot-detail reads at the same
   data volume and concurrency, and records P95, QPS, and DB fallback/load count, machine/runtime
   details, methodology, and negative results. The committed evidence names the command and
   statistics. Redis L2 uses an in-process adapter in the benchmark to keep it self-contained;
   real Redis network latency and Pub/Sub delivery are not measured here.
10. The Maven test suite passes, focused tests pass, and repository verification gates are run
    without deleting or weakening assertions or disabling lint/typecheck. Environment-specific
    gates that cannot run locally (npm absent; one Windows socket-timeout alert-bridge case)
    are recorded as negative results in the evidence document.

## Verification commands

From the repository root unless noted:

```powershell
mvn -B '-Dtest=PostDetailCacheTest,CacheMutationInvalidationTest' '-Djacoco.skip=true' test
mvn -B -Dtest=PostDetailCacheBenchmark -Dbenchmark=true -Dbenchmark.output=docs/research/nx-cache-1-benchmark.md test
mvn -B test
cd frontend; npm run test
cd frontend; npm run lint
cd frontend; npm run build
cd docker/observability/alert-bridge; python -m unittest test_alert_bridge
```

The focused and benchmark commands additionally pass `-Djacoco.skip=true` because a single-class
run falls below the whole-bundle coverage floor; the full `mvn -B test` runs with JaCoCo enabled.

The independent Verifier must rerun the commands itself and bind the result to a HEAD SHA plus
`git status --short`.

## Forbidden

- No Redisson, Bloom filter, new cache server, or replacement of the existing like Lua script.
- No change to Lua files, `DriftReconcileTask`, `LikeSyncTask`, drift math, or reconciliation
  ownership/lease behavior.
- No REST/API contract change, DTO field change, frontend source change, or modification of
  `frontend/vite.config.ts`.
- No deployment, publication, merge, secret commit, history rewrite, or changes outside the
  Allowed paths.
- No fabricated measurement, no cherry-picked failed runs, and no weakening/deleting tests or
  disabling lint/typecheck to obtain green results.
