package com.nexus.campus.cache;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.Expiry;
import com.github.benmanes.caffeine.cache.Ticker;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexus.campus.dto.PostPageVo;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.BeanUtils;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Duration;
import java.util.function.Function;

/**
 * Two-level cache for post detail snapshots.
 *
 * <p>Reads go Caffeine L1 -> Redis L2 -> database and are backfilled on the way
 * back. Caffeine's per-key loader supplies the single-flight guarantee. Redis is
 * optional: a missing or unhealthy L2 degrades to the database without making
 * Redis a new availability dependency.</p>
 */
@Service
public class PostDetailCache {

    public static final String INVALIDATION_CHANNEL = "cache:post:detail:invalidate";
    static final String REDIS_KEY_PREFIX = "cache:post:detail:";
    static final String REDIS_MISS = "__NEXUS_CACHE_MISS__";

    private static final Logger log = LoggerFactory.getLogger(PostDetailCache.class);

    private final Cache<Long, CachedPost> local;
    private final ObjectProvider<StringRedisTemplate> redisProvider;
    private final ObjectMapper objectMapper;
    private final Duration positiveTtl;
    private final Duration negativeTtl;

    @Autowired
    public PostDetailCache(ObjectProvider<StringRedisTemplate> redisProvider,
                           ObjectMapper objectMapper,
                           @Value("${campus.cache.post-detail.ttl:5m}") Duration positiveTtl,
                           @Value("${campus.cache.post-detail.negative-ttl:30s}") Duration negativeTtl,
                           @Value("${campus.cache.post-detail.maximum-size:10000}") long maximumSize) {
        this(redisProvider, objectMapper, positiveTtl, negativeTtl, maximumSize, Ticker.systemTicker());
    }

    PostDetailCache(ObjectProvider<StringRedisTemplate> redisProvider,
                    ObjectMapper objectMapper,
                    Duration positiveTtl,
                    Duration negativeTtl,
                    long maximumSize,
                    Ticker ticker) {
        if (positiveTtl == null || positiveTtl.isZero() || positiveTtl.isNegative()) {
            throw new IllegalArgumentException("post detail cache TTL must be positive");
        }
        if (negativeTtl == null || negativeTtl.isZero() || negativeTtl.isNegative()) {
            throw new IllegalArgumentException("post detail negative TTL must be positive");
        }
        if (maximumSize <= 0) {
            throw new IllegalArgumentException("post detail cache maximum size must be positive");
        }
        this.redisProvider = redisProvider;
        this.objectMapper = objectMapper;
        this.positiveTtl = positiveTtl;
        this.negativeTtl = negativeTtl;
        this.local = Caffeine.newBuilder()
                .maximumSize(maximumSize)
                .ticker(ticker)
                .expireAfter(new Expiry<Long, CachedPost>() {
                    @Override
                    public long expireAfterCreate(Long key, CachedPost value, long currentTime) {
                        return (value.present() ? PostDetailCache.this.positiveTtl
                                : PostDetailCache.this.negativeTtl).toNanos();
                    }

                    @Override
                    public long expireAfterUpdate(Long key, CachedPost value, long currentTime,
                                                  long currentDuration) {
                        return (value.present() ? PostDetailCache.this.positiveTtl
                                : PostDetailCache.this.negativeTtl).toNanos();
                    }

                    @Override
                    public long expireAfterRead(Long key, CachedPost value, long currentTime,
                                                long currentDuration) {
                        return currentDuration;
                    }
                })
                .build();
    }

    /**
     * Read a post detail through L1, L2 and then the supplied database loader.
     * A null database result is cached as a short-lived negative entry.
     */
    public PostPageVo get(Long postId, Function<Long, PostPageVo> databaseLoader) {
        if (postId == null) {
            return null;
        }
        CachedPost cached = local.get(postId, key -> load(key, databaseLoader));
        return cached.present() ? copy(cached.value()) : null;
    }

    /**
     * Invalidate on this node, delete the shared Redis value and tell peers to
     * drop their local copy. A failed broadcast is bounded by the positive TTL.
     */
    public void evict(Long postId) {
        if (postId == null) {
            return;
        }
        local.invalidate(postId);
        StringRedisTemplate redis = redis();
        if (redis == null) {
            return;
        }
        try {
            redis.delete(redisKey(postId));
        } catch (Exception e) {
            log.warn("[NEXUS-CACHE] Redis delete failed for post {}: {}", postId, e.getMessage());
        }
        try {
            redis.convertAndSend(INVALIDATION_CHANNEL, postId.toString());
        } catch (Exception e) {
            log.warn("[NEXUS-CACHE] invalidation broadcast failed for post {}: {}", postId, e.getMessage());
        }
    }

    /**
     * Register invalidation for after commit when a transaction is active. This
     * prevents a concurrent miss from refilling the cache from an uncommitted
     * stale row during the write transaction.
     */
    public void evictAfterCommit(Long postId) {
        if (postId == null) {
            return;
        }
        if (TransactionSynchronizationManager.isActualTransactionActive()
                && TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    evict(postId);
                }
            });
            return;
        }
        evict(postId);
    }

    /** Entry point for the Redis Pub/Sub listener. */
    public void onInvalidation(String postIdText) {
        try {
            local.invalidate(Long.parseLong(postIdText));
        } catch (Exception e) {
            log.warn("[NEXUS-CACHE] ignored malformed invalidation payload '{}': {}", postIdText, e.getMessage());
        }
    }

    private CachedPost load(Long postId, Function<Long, PostPageVo> databaseLoader) {
        CachedPost fromRedis = readRedis(postId);
        if (fromRedis != null) {
            return fromRedis;
        }
        PostPageVo fromDatabase = databaseLoader.apply(postId);
        CachedPost loaded = fromDatabase == null ? CachedPost.missing() : CachedPost.hit(fromDatabase);
        writeRedis(postId, loaded);
        return loaded;
    }

    private CachedPost readRedis(Long postId) {
        StringRedisTemplate redis = redis();
        if (redis == null) {
            return null;
        }
        String key = redisKey(postId);
        try {
            String value = redis.opsForValue().get(key);
            if (value == null) {
                return null;
            }
            if (REDIS_MISS.equals(value)) {
                return CachedPost.missing();
            }
            PostPageVo payload = objectMapper.readValue(value, PostPageVo.class);
            if (!isValidPayload(postId, payload)) {
                throw new IllegalArgumentException("incomplete post detail payload");
            }
            return CachedPost.hit(payload);
        } catch (Exception e) {
            log.warn("[NEXUS-CACHE] Redis read failed for post {}: {}", postId, e.getMessage());
            try {
                redis.delete(key);
            } catch (Exception ignored) {
                // The database fallback below is still the safe read path.
            }
            return null;
        }
    }

    private boolean isValidPayload(Long postId, PostPageVo payload) {
        return payload != null
                && postId.equals(payload.getId())
                && payload.getStatus() != null;
    }

    private void writeRedis(Long postId, CachedPost cached) {
        StringRedisTemplate redis = redis();
        if (redis == null) {
            return;
        }
        try {
            String value = cached.present()
                    ? objectMapper.writeValueAsString(cached.value())
                    : REDIS_MISS;
            Duration ttl = cached.present() ? positiveTtl : negativeTtl;
            redis.opsForValue().set(redisKey(postId), value, ttl);
        } catch (Exception e) {
            log.warn("[NEXUS-CACHE] Redis write failed for post {}: {}", postId, e.getMessage());
        }
    }

    private StringRedisTemplate redis() {
        return redisProvider != null ? redisProvider.getIfAvailable() : null;
    }

    private String redisKey(Long postId) {
        return REDIS_KEY_PREFIX + postId;
    }

    private PostPageVo copy(PostPageVo source) {
        PostPageVo target = new PostPageVo();
        BeanUtils.copyProperties(source, target);
        if (source.getTags() != null) {
            target.setTags(source.getTags().clone());
        }
        return target;
    }

    private record CachedPost(PostPageVo value, boolean present) {
        static CachedPost hit(PostPageVo value) {
            return new CachedPost(value, true);
        }

        static CachedPost missing() {
            return new CachedPost(null, false);
        }
    }
}
