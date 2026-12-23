package com.nexus.campus.cache;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.nexus.campus.dto.PostPageVo;
import com.nexus.campus.entity.VibePost;
import com.nexus.campus.entity.VibeTag;
import com.nexus.campus.repository.PromptVersionRepository;
import com.nexus.campus.repository.VibePostRepository;
import com.nexus.campus.repository.VibeTagRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.BeanUtils;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import java.io.IOException;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Reproducible cache benchmark. Not part of the ordinary test suite.
 *
 * <pre>
 * mvn -B -Dtest=PostDetailCacheBenchmark -Dbenchmark=true \
 *   -Dbenchmark.output=docs/research/nx-cache-1-benchmark.md \
 *   -Djacoco.skip=true test
 * </pre>
 */
@SpringBootTest(properties = {
        "mybatis-plus.configuration.log-impl=org.apache.ibatis.logging.nologging.NoLoggingImpl"
})
@ActiveProfiles("test")
@EnabledIfSystemProperty(named = "benchmark", matches = "true")
class PostDetailCacheBenchmark {

    private static final int REQUESTS = 20_000;
    private static final int CONCURRENCY = 16;
    private static final int DATASET = 7;

    @Autowired
    private VibePostRepository posts;

    @Autowired
    private VibeTagRepository tags;

    @Autowired
    private PromptVersionRepository versions;

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void compareUncachedAndTwoLevelHotDetailReads() throws Exception {
        List<Long> ids = jdbc.queryForList(
                "SELECT id FROM vibe_post WHERE status = 1 ORDER BY like_count DESC, id LIMIT ?",
                Long.class, DATASET);
        assertFalse(ids.isEmpty(), "benchmark needs seeded active posts");
        long[] workload = workload(ids);

        AtomicInteger uncachedDbLoads = new AtomicInteger();
        Measurement baseline = measure(index -> {
            uncachedDbLoads.incrementAndGet();
            return loadDetails(workload[index]);
        }, workload);
        baseline = baseline.withDbLoads(uncachedDbLoads.get());

        InMemoryRedis redis = new InMemoryRedis();
        StaticListableBeanFactory beans = new StaticListableBeanFactory();
        beans.addBean("stringRedisTemplate", redis);
        ObjectProvider<StringRedisTemplate> provider =
                beans.getBeanProvider(StringRedisTemplate.class);
        ObjectMapper mapper = new ObjectMapper().registerModule(new JavaTimeModule());
        PostDetailCache cache = new PostDetailCache(
                provider, mapper, Duration.ofMinutes(5), Duration.ofSeconds(30),
                10_000, com.github.benmanes.caffeine.cache.Ticker.systemTicker());

        AtomicInteger cachedDbLoads = new AtomicInteger();
        Function<Long, PostPageVo> loader = id -> {
            cachedDbLoads.incrementAndGet();
            return loadDetails(id);
        };
        Measurement cached = measure(index -> cache.get(workload[index], loader), workload);
        cached = cached.withDbLoads(cachedDbLoads.get());

        assertTrue(baseline.dbLoads > cached.dbLoads,
                "cached path should reduce database backsource under the same workload");
        assertTrue(cached.dbLoads > 0 && cached.dbLoads <= ids.size(),
                "single-flight should load each hot id at most once");

        Path output = Path.of(System.getProperty(
                "benchmark.output", "target/nx-cache-1-benchmark.md"));
        writeReport(output, ids.size(), baseline, cached);
        System.out.printf("NX-CACHE-1 benchmark written to %s%n", output.toAbsolutePath());
    }

    private PostPageVo loadDetails(Long id) {
        VibePost post = posts.findWithDetails(id).orElse(null);
        if (post == null || post.getStatus() == null) {
            return null;
        }
        PostPageVo vo = new PostPageVo();
        BeanUtils.copyProperties(post, vo);
        vo.setVersionCount((int) versions.countByPost(id));
        List<VibeTag> postTags = tags.findByPostId(id);
        if (postTags != null) {
            vo.setTags(postTags.stream().map(VibeTag::getName).toArray(String[]::new));
        }
        return vo;
    }

    private Measurement measure(IndexedQuery query, long[] workload) throws Exception {
        long[] latencies = new long[workload.length];
        AtomicInteger cursor = new AtomicInteger();
        CountDownLatch ready = new CountDownLatch(CONCURRENCY);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(CONCURRENCY);
        try {
            List<Future<?>> futures = new ArrayList<>();
            for (int worker = 0; worker < CONCURRENCY; worker++) {
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    start.await();
                    while (true) {
                        int index = cursor.getAndIncrement();
                        if (index >= workload.length) {
                            return null;
                        }
                        long begin = System.nanoTime();
                        PostPageVo result = query.run(index);
                        latencies[index] = System.nanoTime() - begin;
                        if (result == null) {
                            throw new IllegalStateException("benchmark query returned null");
                        }
                    }
                }));
            }
            assertTrue(ready.await(10, java.util.concurrent.TimeUnit.SECONDS));
            long wallStart = System.nanoTime();
            start.countDown();
            for (Future<?> future : futures) {
                future.get();
            }
            long wallNanos = System.nanoTime() - wallStart;
            return Measurement.of(latencies, wallNanos);
        } finally {
            pool.shutdownNow();
        }
    }

    private long[] workload(List<Long> ids) {
        long[] sequence = new long[REQUESTS];
        Random random = new Random(264L);
        for (int index = 0; index < sequence.length; index++) {
            sequence[index] = ids.get(random.nextInt(ids.size()));
        }
        return sequence;
    }

    private void writeReport(Path output, int datasetSize, Measurement baseline, Measurement cached)
            throws IOException {
        Path parent = output.toAbsolutePath().getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }
        String text = """
                # NX-CACHE-1 hot post-detail benchmark

                Measured at: %s

                ## Machine and method

                - Host: %s; OS: %s %s; CPU count: %d; JVM: %s; max heap: %.0f MiB.
                - Dataset: %d active seeded posts, selected by the same query before both runs.
                - Workload: %,d detail reads per run, %d concurrent workers, identical deterministic id sequence.
                - Before: direct repository/detail conversion on every read.
                - After: fresh Caffeine L1 + in-memory Redis L2 adapter, with the real H2 repository as the DB loader.
                - Latency is per in-process query call, measured with System.nanoTime; P95 is nearest-rank. QPS is completed reads divided by the wall-clock measurement interval.
                - The Redis L2 adapter stores values in a JVM map. This removes Redis network RTT, so the after-row's QPS is an upper bound for this machine with a local Redis; it is not a production throughput claim.

                ## Results

                | Scenario | Requests | Concurrency | P50 (ms) | P95 (ms) | P99 (ms) | QPS | DB loads |
                |---|---:|---:|---:|---:|---:|---:|---:|
                | Before: uncached | %,d | %d | %.3f | %.3f | %.3f | %.0f | %,d |
                | After: two-level cache | %,d | %d | %.3f | %.3f | %.3f | %.0f | %,d |

                ## Negative results and limits

                - The cached SQL/H2 DB-load count is the number of misses during the measured interval, including the initial fill; it is not a process-lifetime counter.
                - The in-memory Redis adapter does not measure serialization network cost, Redis latency, or Pub/Sub delivery time. Production L2 misses pay those costs; L1 hits do not.
                - H2 and the seeded active-post dataset are a repeatable local oracle, not a representation of production table size or network topology.
                - The benchmark does not claim behavior under Redis outage or multi-node failure; those are covered by unit tests and ADR-0027's TTL bound.
                """.formatted(
                Instant.now(),
                System.getenv().getOrDefault("COMPUTERNAME", "unknown"),
                System.getProperty("os.name"),
                System.getProperty("os.version"),
                Runtime.getRuntime().availableProcessors(),
                System.getProperty("java.version"),
                Runtime.getRuntime().maxMemory() / 1024.0 / 1024.0,
                datasetSize,
                baseline.requests,
                CONCURRENCY,
                baseline.requests, CONCURRENCY,
                baseline.p50Ms, baseline.p95Ms, baseline.p99Ms, baseline.qps, baseline.dbLoads,
                cached.requests, CONCURRENCY,
                cached.p50Ms, cached.p95Ms, cached.p99Ms, cached.qps, cached.dbLoads);
        Files.writeString(output, text, StandardCharsets.UTF_8);
    }

    @FunctionalInterface
    private interface IndexedQuery {
        PostPageVo run(int index) throws Exception;
    }

    private record Measurement(long requests, double p50Ms, double p95Ms, double p99Ms,
                               double qps, long dbLoads) {
        static Measurement of(long[] latencies, long wallNanos) {
            long[] sorted = latencies.clone();
            Arrays.sort(sorted);
            return new Measurement(
                    sorted.length,
                    percentile(sorted, 0.50),
                    percentile(sorted, 0.95),
                    percentile(sorted, 0.99),
                    sorted.length / (wallNanos / 1_000_000_000.0),
                    0);
        }

        private static double percentile(long[] sorted, double percentile) {
            int index = Math.min(sorted.length - 1,
                    Math.max(0, (int) Math.ceil(percentile * sorted.length) - 1));
            return sorted[index] / 1_000_000.0;
        }

        Measurement withDbLoads(long loads) {
            return new Measurement(requests, p50Ms, p95Ms, p99Ms, qps, loads);
        }
    }

    /**
     * Minimal two-level adapter used only by this benchmark. It deliberately
     * avoids a network round-trip so the run is deterministic and self-contained.
     */
    private static final class InMemoryRedis extends StringRedisTemplate {
        private final Map<String, String> store = new ConcurrentHashMap<>();
        private final ValueOperations<String, String> values =
                (ValueOperations<String, String>) Proxy.newProxyInstance(
                        ValueOperations.class.getClassLoader(),
                        new Class<?>[]{ValueOperations.class},
                        (proxy, method, args) -> switch (method.getName()) {
                            case "get" -> store.get((String) args[0]);
                            case "set" -> {
                                store.put((String) args[0], (String) args[1]);
                                yield null;
                            }
                            default -> throw new UnsupportedOperationException(method.getName());
                        });

        @Override
        public ValueOperations<String, String> opsForValue() {
            return values;
        }

        @Override
        public Boolean delete(String key) {
            return store.remove(key) != null;
        }

        @Override
        public Long convertAndSend(String channel, Object message) {
            return 0L;
        }
    }
}
