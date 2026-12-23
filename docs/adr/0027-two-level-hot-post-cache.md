# 0027 — Two-level cache for hot post detail

Status: **Accepted for implementation — 2026-12-23.** Frozen contract:
`plans/nx-cache-1.md`, based on `master` `62a5b4e26737182fb4c16b88248a7fc193a565fd`.

## Context

`GET /api/v1/posts/{id}` is the main read path of the forum. Before this decision it
always read the post join, its tag relation, and prompt-version count from the
database, then converted the row into a response view on every request. That is the
right source of truth, but repeated reads of the same hot post amplified database work
and let a burst of concurrent misses multiply the same query.

The application already has Redis for runtime coordination and like state, but Redis
is an external dependency and must not become the only way to read a post. A local
cache without a shared invalidation path would also drift independently across
instances. The solution needs bounded memory, a short convergence bound, and an
explicit failure mode.

## Decision

Add a bounded **Caffeine L1 + Redis L2** cache around
`VibePostService.getPostDetail`:

1. A request checks Caffeine first, then Redis, then the database. A positive or
   confirmed-missing database result is written back to Redis and L1. A Redis value is
   written back to L1. Redis failure or malformed data falls through to the database
   rather than failing the read.
2. Caffeine's atomic `get(key, loader)` supplies **single-flight** for concurrent
   misses of one post id. There is no Redisson lock or second cache library.
3. Missing post ids use a **30-second negative TTL** in both levels. Failed database
   loads are not cached. A short negative TTL prevents repeated penetration without
   making a newly-created id appear missing for the positive TTL.
4. Positive entries use a **5-minute TTL** by default. The TTL is configured under
   `campus.cache.post-detail.*` and can be changed with
   `CACHE_POST_DETAIL_TTL`, `CACHE_POST_DETAIL_NEGATIVE_TTL`, and
   `CACHE_POST_DETAIL_MAXIMUM_SIZE`.
5. Post edit and delete paths invalidate L1, delete the Redis key, and publish the
   post id on `cache:post:detail:invalidate` after the surrounding transaction
   commits. A listener on every Redis-enabled instance removes the corresponding L1
   entry. When no transaction is active, invalidation happens immediately.
6. The L1 maximum size is 10,000 entries by default. The response value is copied on
   every return so request-scoped mutations such as `likedByMe` cannot leak between
   viewers or alter the cached object.

### Broadcast-loss convergence

The authoritative invalidation is the Redis delete plus Pub/Sub event. Redis Pub/Sub
is intentionally fire-and-forget, so a disconnected instance can miss the event. In
that case its stale L1 entry remains visible for at most the positive TTL: **5 minutes
from the last local write under the defaults, plus scheduler/GC delay**. If Redis
itself is unreachable during a delete, its stale key likewise expires by the Redis
positive TTL. This is the accepted convergence bound; no attempt is made to turn
Pub/Sub into a durable outbox.

## Verification

`PostDetailCacheTest` covers read order/backfill, negative TTL, single-flight, peer
invalidation, and the lost-broadcast TTL convergence window.
`CacheMutationInvalidationTest` covers update and delete entry points.

The component benchmark in `PostDetailCacheBenchmark` runs the same 20,000-request,
16-worker sequence over the same six seeded active posts in both modes and writes
`docs/research/nx-cache-1-benchmark.md`. It uses the real H2 repository as the database
loader and an in-memory Redis L2 adapter, so its QPS is an upper bound without Redis
network time, not a production throughput claim.
The same document records two measured runs, the full-suite result (669 tests), and the
environment-specific checks that could not be run on this machine.

## Rejected

- **Redisson or a distributed lock.** The requirement is a cache rebuild, not a
  cluster-wide lock protocol. Caffeine already gives per-key load coalescing for one
  process and the TTL bounds cross-process convergence.
- **Bloom filter.** The post id has a direct primary-key existence check. A
  Bloom filter would add a second probabilistic source of false negatives and an
  operational reset problem for a path that a 30-second negative entry already covers.
- **Only Redis caching.** It preserves database protection but pays a network hop on
  every repeated read and makes a local outage visible. L1 is the hot path; L2 is the
  shared fallback.
- **Only local caching.** Instances would not share Redis backfills or invalidation,
  and memory would grow independently with no cross-node contract.
- **Persistent Pub/Sub outbox.** It would make every post write depend on a second
  delivery system and increase mutation latency; the 5-minute convergence window is
  the intentional fail-safe.

## Consequences and limits

- A view increment (`incrementView`) intentionally does not invalidate the detail
  entry. The displayed view count can lag by up to the positive TTL; the database
  counter remains exact and the cache never loses increments. Like/comment counters
  are likewise read from the database-derived snapshot and can lag within the same
  window unless the post update/delete invalidation path is invoked.
- Redis remains optional for correctness. With Redis disabled, L1 plus database
  fallback works, but cross-instance invalidation is unavailable and the TTL is the
  only convergence mechanism.
- The benchmark's in-memory L2 deliberately cannot prove Redis network latency or
  Pub/Sub delivery. Those remain production limitations to measure in a deployment
  drill; this change makes no deployment or merge decision.
