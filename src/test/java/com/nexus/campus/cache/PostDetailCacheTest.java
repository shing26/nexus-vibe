package com.nexus.campus.cache;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.github.benmanes.caffeine.cache.Ticker;
import com.nexus.campus.dto.PostPageVo;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionSynchronizationUtils;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class PostDetailCacheTest {

    private static final Duration POSITIVE_TTL = Duration.ofMinutes(5);
    private static final Duration NEGATIVE_TTL = Duration.ofSeconds(30);

    private final ObjectMapper mapper = new ObjectMapper().registerModule(new JavaTimeModule());

    @Test
    void readsLocalThenRedisThenDatabaseAndBackfillsBothLevels() throws Exception {
        Map<String, String> store = new ConcurrentHashMap<>();
        StringRedisTemplate redis = redisWithStore(store);
        AtomicInteger dbLoads = new AtomicInteger();
        PostDetailCache cache = cache(redis, POSITIVE_TTL, NEGATIVE_TTL, Ticker.systemTicker());

        PostPageVo first = cache.get(7L, id -> {
            dbLoads.incrementAndGet();
            return post(id, "v1");
        });
        assertEquals("v1", first.getTitle());
        assertEquals(1, dbLoads.get());
        assertTrue(store.containsKey(PostDetailCache.REDIS_KEY_PREFIX + "7"));

        String raw = store.get(PostDetailCache.REDIS_KEY_PREFIX + "7");
        store.clear();
        PostPageVo second = cache.get(7L, id -> {
            dbLoads.incrementAndGet();
            return post(id, "db-fallback");
        });
        assertEquals("v1", second.getTitle());
        assertEquals(1, dbLoads.get(), "L1 hit must not touch DB");

        store.put(PostDetailCache.REDIS_KEY_PREFIX + "7", raw);
        PostDetailCache peer = cache(redis, POSITIVE_TTL, NEGATIVE_TTL, Ticker.systemTicker());
        PostPageVo third = peer.get(7L, id -> {
            dbLoads.incrementAndGet();
            return post(id, "db-fallback");
        });
        assertEquals("v1", third.getTitle());
        assertEquals(1, dbLoads.get(), "L2 hit must not touch DB");

        PostPageVo fourth = peer.get(7L, id -> {
            dbLoads.incrementAndGet();
            return post(id, "db-fallback");
        });
        assertEquals("v1", fourth.getTitle());
        assertEquals(1, dbLoads.get(), "L2 hit must backfill L1");
    }

    @Test
    void confirmedMissingIdUsesShortNegativeCacheInBothLevels() throws Exception {
        Map<String, String> store = new ConcurrentHashMap<>();
        StringRedisTemplate redis = redisWithStore(store);
        AtomicInteger dbLoads = new AtomicInteger();
        PostDetailCache cache = cache(redis, POSITIVE_TTL, NEGATIVE_TTL, Ticker.systemTicker());

        assertNull(cache.get(404L, id -> {
            dbLoads.incrementAndGet();
            return null;
        }));
        assertNull(cache.get(404L, id -> {
            dbLoads.incrementAndGet();
            return post(id, "should not load");
        }));
        assertEquals(1, dbLoads.get());
        assertEquals(PostDetailCache.REDIS_MISS, store.get(PostDetailCache.REDIS_KEY_PREFIX + "404"));

        PostDetailCache peer = cache(redis, POSITIVE_TTL, NEGATIVE_TTL, Ticker.systemTicker());
        assertNull(peer.get(404L, id -> {
            dbLoads.incrementAndGet();
            return post(id, "should not load");
        }));
        assertEquals(1, dbLoads.get(), "L2 negative entry must prevent peer DB hit");
    }

    @Test
    void malformedRedisPayloadFallsBackToDatabaseAndRepairsBothLevels() throws Exception {
        List<String> malformedPayloads = List.of(
                "null",
                "{}",
                "",
                "{bad",
                mapper.writeValueAsString(post(999L, "wrong-id")));

        for (String malformed : malformedPayloads) {
            Map<String, String> store = new ConcurrentHashMap<>();
            store.put(PostDetailCache.REDIS_KEY_PREFIX + "7", malformed);
            StringRedisTemplate redis = redisWithStore(store);
            AtomicInteger dbLoads = new AtomicInteger();
            PostDetailCache cache = cache(redis, POSITIVE_TTL, NEGATIVE_TTL, Ticker.systemTicker());

            PostPageVo loaded = cache.get(7L, id -> {
                dbLoads.incrementAndGet();
                return post(id, "repaired");
            });

            assertEquals("repaired", loaded.getTitle(), "payload: " + malformed);
            assertEquals(7L, loaded.getId(), "payload: " + malformed);
            assertEquals(1, dbLoads.get(), "malformed L2 must fall back to DB: " + malformed);
            assertEquals(mapper.writeValueAsString(post(7L, "repaired")),
                    store.get(PostDetailCache.REDIS_KEY_PREFIX + "7"),
                    "DB fallback must repair the L2 value");

            PostPageVo localHit = cache.get(7L, id -> {
                dbLoads.incrementAndGet();
                return post(id, "unexpected");
            });
            assertEquals("repaired", localHit.getTitle());
            assertEquals(1, dbLoads.get(),
                    "repaired value must occupy L1 without an extra DB load: " + malformed);
        }
    }

    @Test
    void concurrentHotRebuildCoalescesToSingleDatabaseLoad() throws Exception {
        StringRedisTemplate redis = redisWithStore(new ConcurrentHashMap<>());
        AtomicInteger dbLoads = new AtomicInteger();
        CountDownLatch entered = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        PostDetailCache cache = cache(redis, POSITIVE_TTL, NEGATIVE_TTL, Ticker.systemTicker());

        int threads = 24;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        try {
            List<Future<PostPageVo>> futures = new ArrayList<>();
            for (int index = 0; index < threads; index++) {
                futures.add(pool.submit(() -> cache.get(99L, id -> {
                    dbLoads.incrementAndGet();
                    entered.countDown();
                    try {
                        assertTrue(release.await(5, TimeUnit.SECONDS));
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                        throw new IllegalStateException(e);
                    }
                    return post(id, "single-flight");
                })));
            }
            assertTrue(entered.await(5, TimeUnit.SECONDS));
            release.countDown();
            for (Future<PostPageVo> future : futures) {
                assertEquals("single-flight", future.get(5, TimeUnit.SECONDS).getTitle());
            }
            assertEquals(1, dbLoads.get(), "single-flight must rebuild once per hot key");
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void evictDeletesRedisAndBroadcastsInvalidation() {
        StringRedisTemplate redis = redisWithStore(new ConcurrentHashMap<>());
        PostDetailCache cache = cache(redis, POSITIVE_TTL, NEGATIVE_TTL, Ticker.systemTicker());
        cache.get(12L, id -> post(id, "v1"));

        cache.evict(12L);

        verify(redis).delete(PostDetailCache.REDIS_KEY_PREFIX + "12");
        verify(redis).convertAndSend(PostDetailCache.INVALIDATION_CHANNEL, "12");
        AtomicInteger reloads = new AtomicInteger();
        assertEquals("fresh", cache.get(12L, id -> {
            reloads.incrementAndGet();
            return post(id, "fresh");
        }).getTitle());
        assertEquals(1, reloads.get(), "evict must drop L1 as well as Redis");
    }

    @Test
    void invalidationWaitsForTransactionCommit() {
        StringRedisTemplate redis = redisWithStore(new ConcurrentHashMap<>());
        PostDetailCache cache = cache(redis, POSITIVE_TTL, NEGATIVE_TTL, Ticker.systemTicker());
        TransactionSynchronizationManager.initSynchronization();
        TransactionSynchronizationManager.setActualTransactionActive(true);
        try {
            cache.evictAfterCommit(13L);
            verify(redis, never()).delete(PostDetailCache.REDIS_KEY_PREFIX + "13");
            verify(redis, never()).convertAndSend(PostDetailCache.INVALIDATION_CHANNEL, "13");

            TransactionSynchronizationUtils.triggerAfterCommit();
            verify(redis).delete(PostDetailCache.REDIS_KEY_PREFIX + "13");
            verify(redis).convertAndSend(PostDetailCache.INVALIDATION_CHANNEL, "13");
        } finally {
            TransactionSynchronizationManager.setActualTransactionActive(false);
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    void broadcastToPeerEvictsLocalCopyWithoutTouchingRedisValue() throws Exception {
        Map<String, String> store = new ConcurrentHashMap<>();
        StringRedisTemplate redis = redisWithStore(store);
        PostDetailCache writer = cache(redis, POSITIVE_TTL, NEGATIVE_TTL, Ticker.systemTicker());
        PostDetailCache reader = cache(redis, POSITIVE_TTL, NEGATIVE_TTL, Ticker.systemTicker());

        writer.get(5L, id -> post(id, "old"));
        assertEquals("old", reader.get(5L, id -> post(id, "unexpected")).getTitle());

        // Simulate the writer's update and pub/sub delivery to reader.
        store.put(PostDetailCache.REDIS_KEY_PREFIX + "5", mapper.writeValueAsString(post(5L, "new")));
        reader.onInvalidation("5");
        assertEquals("new", reader.get(5L, id -> post(id, "unexpected")).getTitle());
    }

    @Test
    void lostBroadcastConvergesByTtl() throws Exception {
        FakeTicker ticker = new FakeTicker();
        Map<String, String> store = new ConcurrentHashMap<>();
        StringRedisTemplate redis = redisWithStore(store);
        PostDetailCache writer = cache(redis, POSITIVE_TTL, NEGATIVE_TTL, ticker);
        PostDetailCache reader = cache(redis, POSITIVE_TTL, NEGATIVE_TTL, ticker);

        writer.get(8L, id -> post(id, "old"));
        assertEquals("old", reader.get(8L, id -> post(id, "unexpected")).getTitle());

        // Writer evicts Redis + publishes, but reader misses the broadcast.
        writer.evict(8L);
        store.put(PostDetailCache.REDIS_KEY_PREFIX + "8",
                mapper.writeValueAsString(post(8L, "new-version-value")));
        assertEquals("old", reader.get(8L, id -> post(id, "unexpected")).getTitle(),
                "stale local entry persists until TTL when broadcast is lost");

        ticker.advance(POSITIVE_TTL.plusMillis(1));
        assertEquals("new-version-value", reader.get(8L, id -> post(id, "unexpected")).getTitle(),
                "positive TTL must bound the lost-broadcast convergence window");
    }

    @Test
    void negativeEntryExpiresAfterNegativeTtl() {
        FakeTicker ticker = new FakeTicker();
        AtomicInteger dbLoads = new AtomicInteger();
        PostDetailCache cache = cache(null, POSITIVE_TTL, NEGATIVE_TTL, ticker);

        assertNull(cache.get(404L, id -> {
            dbLoads.incrementAndGet();
            return null;
        }));
        assertNull(cache.get(404L, id -> {
            dbLoads.incrementAndGet();
            return null;
        }));
        assertEquals(1, dbLoads.get());

        ticker.advance(NEGATIVE_TTL.plusMillis(1));
        assertEquals("created", cache.get(404L, id -> {
            dbLoads.incrementAndGet();
            return post(id, "created");
        }).getTitle());
        assertEquals(2, dbLoads.get());
    }

    @Test
    void returnsDefensiveCopyAndSurvivesUnavailableRedis() throws Exception {
        StringRedisTemplate broken = mock(StringRedisTemplate.class);
        ValueOperations<String, String> ops = mock(ValueOperations.class);
        when(broken.opsForValue()).thenReturn(ops);
        when(ops.get(anyString())).thenThrow(new RuntimeException("redis down"));
        doThrow(new RuntimeException("redis down")).when(ops).set(anyString(), anyString(), any(Duration.class));

        PostDetailCache cache = cache(broken, POSITIVE_TTL, NEGATIVE_TTL, Ticker.systemTicker());
        PostPageVo first = cache.get(1L, id -> post(id, "v1"));
        assertEquals("v1", first.getTitle());
        first.setTitle("mutated");
        first.setLikedByMe(true);

        PostPageVo second = cache.get(1L, id -> post(id, "unexpected"));
        assertEquals("v1", second.getTitle());
        assertNull(second.getLikedByMe());
    }

    private PostDetailCache cache(StringRedisTemplate redis, Duration positive, Duration negative, Ticker ticker) {
        ObjectProvider<StringRedisTemplate> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(redis);
        return new PostDetailCache(provider, mapper, positive, negative, 10_000L, ticker);
    }

    private StringRedisTemplate redisWithStore(Map<String, String> store) {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        @SuppressWarnings("unchecked")
        ValueOperations<String, String> ops = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(ops);
        when(ops.get(anyString())).thenAnswer(invocation -> store.get(invocation.getArgument(0)));
        doAnswer(invocation -> {
            store.put(invocation.getArgument(0), invocation.getArgument(1));
            return null;
        }).when(ops).set(anyString(), anyString(), any(Duration.class));
        when(redis.delete(anyString())).thenAnswer(invocation -> {
            store.remove(invocation.getArgument(0));
            return Boolean.TRUE;
        });
        return redis;
    }

    private PostPageVo post(Long id, String title) {
        PostPageVo vo = new PostPageVo();
        vo.setId(id);
        vo.setTitle(title);
        vo.setStatus(1);
        vo.setTags(new String[]{"cache"});
        return vo;
    }

    private static final class FakeTicker implements Ticker {
        private long nanos;

        @Override
        public long read() {
            return nanos;
        }

        void advance(Duration duration) {
            nanos += duration.toNanos();
        }
    }
}
