# NX-CACHE-1 hot post-detail benchmark

Measured at: 2026-12-23T07:13:16.804125700Z

## Machine and method

- Host: LAPTOP-TODOM8HG; OS: Windows 11 10.0; CPU count: 16; JVM: 21.0.12.1; max heap: 4046 MiB.
- Dataset: 6 active seeded posts, selected by the same query before both runs.
- Workload: 20,000 detail reads per run, 16 concurrent workers, identical deterministic id sequence.
- Before: direct repository/detail conversion on every read.
- After: fresh Caffeine L1 + in-memory Redis L2 adapter, with the real H2 repository as the DB loader.
- Latency is per in-process query call, measured with System.nanoTime; P95 is nearest-rank. QPS is completed reads divided by the wall-clock measurement interval.
- The Redis L2 adapter stores values in a JVM map. This removes Redis network RTT, so the after-row's QPS is an upper bound for this machine with a local Redis; it is not a production throughput claim.

## Results

| Scenario | Requests | Concurrency | P50 (ms) | P95 (ms) | P99 (ms) | QPS | DB loads |
|---|---:|---:|---:|---:|---:|---:|---:|
| Before: uncached | 20,000 | 16 | 0.713 | 10.544 | 17.352 | 5967 | 20,000 |
| After: two-level cache | 20,000 | 16 | 0.086 | 0.224 | 4.814 | 47511 | 6 |

An earlier run on the same machine (`2026-12-23T07:05:28Z`) measured P95 23.938 ms / 2387 QPS
uncached and 0.159 ms / 74747 QPS cached with 6 DB loads. Both runs are recorded; the spread
shows that single-run QPS on this shared Windows laptop is noisy, so treat 6 DB loads as the
stable signal rather than a specific QPS multiplier.

## Negative results and limits

- The cached SQL/H2 DB-load count is the number of misses during the measured interval, including the initial fill; it is not a process-lifetime counter.
- The in-memory Redis adapter does not measure serialization network cost, Redis latency, or Pub/Sub delivery time. Production L2 misses pay those costs; L1 hits do not.
- H2 and the seeded active-post dataset are a repeatable local oracle, not a representation of production table size or network topology.
- The benchmark does not claim behavior under Redis outage or multi-node failure; those are covered by unit tests and ADR-0027's TTL bound.
- `mvn -B test` passes 671 tests (0 failures) with JaCoCo enabled; `PostDetailCacheTest` passes 10 tests and
  `CacheMutationInvalidationTest` passes 3 tests. The additions cover JSON `null`, empty/malformed L2 payload
  fallback and L1/L2 repair, plus forkPrompt after-commit invalidation.
- `python -m unittest test_alert_bridge` in `docker/observability/alert-bridge` had one environment
  timeout in `AddressFallbackTest.test_a_blackholed_first_address_is_skipped_for_the_live_one` on
  the full 28-test run; the same test passes in isolation (1 test, OK). It is an unmodified
  Windows socket-timeout test outside NX-CACHE-1's scope.
- Frontend gates (`npm run test`, `npm run lint`, `npm run build`) were not run here: `npm` is not
  installed on this machine and no frontend file was changed.
