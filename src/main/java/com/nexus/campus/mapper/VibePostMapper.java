package com.nexus.campus.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.nexus.campus.entity.VibePost;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.LocalDateTime;
import java.util.List;

@Mapper
public interface VibePostMapper extends BaseMapper<VibePost> {

    @Select({"<script>",
            "SELECT p.*, u.nickname as authorName, c.name as categoryName ",
            "FROM vibe_post p ",
            "LEFT JOIN sys_user u ON p.user_id = u.id ",
            "LEFT JOIN vibe_channel c ON p.category_id = c.id ",
            "WHERE p.status = 1 ",
            "AND (LOWER(p.title) LIKE LOWER(CONCAT('%', #{keyword}, '%')) ",
            "OR LOWER(p.content) LIKE LOWER(CONCAT('%', #{keyword}, '%'))) ",
            "ORDER BY p.create_time DESC",
            "</script>"})
    Page<VibePost> selectSearchPage(Page<VibePost> page, @Param("keyword") String keyword);

    @Select({"<script>",
            "SELECT p.*, u.nickname as authorName, c.name as categoryName ",
            "FROM vibe_post p ",
            "LEFT JOIN sys_user u ON p.user_id = u.id ",
            "LEFT JOIN vibe_channel c ON p.category_id = c.id ",
            "WHERE p.status = 1 ",
            "<if test='categoryId != null'> AND p.category_id = #{categoryId} </if>",
            "<if test='postType != null'> AND p.post_type = #{postType} </if>",
            "ORDER BY p.is_pinned DESC, p.create_time DESC",
            "</script>"})
    Page<VibePost> selectPostPage(Page<VibePost> page,
                                  @Param("categoryId") Integer categoryId,
                                  @Param("postType") String postType);

    @Select({"<script>",
            "SELECT p.*, u.nickname as authorName, c.name as categoryName ",
            "FROM vibe_post p ",
            "LEFT JOIN sys_user u ON p.user_id = u.id ",
            "LEFT JOIN vibe_channel c ON p.category_id = c.id ",
            "WHERE p.status = 1 ",
            "<if test='keyword != null and keyword != \"\"'>",
            " AND (LOWER(p.title) LIKE LOWER(CONCAT('%', #{keyword}, '%')) ",
            " OR LOWER(p.content) LIKE LOWER(CONCAT('%', #{keyword}, '%'))) ",
            "</if>",
            "<if test='categoryId != null'> AND p.category_id = #{categoryId} </if>",
            // Tag scope as an EXISTS rather than a JOIN: a post carrying the tag
            // once must appear once, and combining with the other filters and the
            // pagination count keeps the same row shape as the untagged query.
            "<if test='tagId != null'>",
            " AND EXISTS (SELECT 1 FROM vibe_post_tag pt WHERE pt.post_id = p.id AND pt.tag_id = #{tagId}) ",
            "</if>",
            "<if test='postType != null'> AND p.post_type = #{postType} </if>",
            "<if test='language != null and language != \"\"'>",
            " AND (LOWER(p.content) LIKE LOWER(CONCAT('%', '```', #{language}, '%')) ",
            " OR LOWER(COALESCE(p.prompt_metadata, '')) LIKE LOWER(CONCAT('%', #{language}, '%'))) ",
            "</if>",
            "<if test='aiScoreMin != null'>",
            " AND p.ai_reviewed = 1 AND p.ai_review_score * 10 &gt;= #{aiScoreMin} ",
            "</if>",
            "<choose>",
            "<when test='sort == \"hot\"'> ORDER BY p.is_pinned DESC, p.like_count DESC, p.create_time DESC </when>",
            // All-time best of a channel: a total order so paging cannot repeat or skip.
            // Pinning is deliberately ignored: the point is an objective ordering the
            // reader can verify by eye, not a second editorial surface.
            "<when test='sort == \"liked\"'> ORDER BY p.like_count DESC, p.create_time DESC, p.id DESC </when>",
            // AI-curated tab: only reviewed posts; the equality also enables the
            // idx_post_ai_sort fast path (docs/research/mysql-ai-sort-index-explain.md)
            "<when test='sort == \"ai\"'> AND p.ai_reviewed = 1 ORDER BY p.ai_reviewed DESC, p.ai_review_score DESC, p.create_time DESC </when>",
            "<otherwise> ORDER BY p.is_pinned DESC, p.create_time DESC </otherwise>",
            "</choose>",
            "</script>"})
    Page<VibePost> selectFilteredPage(Page<VibePost> page,
                                      @Param("keyword") String keyword,
                                      @Param("categoryId") Integer categoryId,
                                      @Param("tagId") Integer tagId,
                                      @Param("postType") String postType,
                                      @Param("language") String language,
                                      @Param("aiScoreMin") Integer aiScoreMin,
                                      @Param("sort") String sort);

    @Select("SELECT p.*, u.nickname as authorName, c.name as categoryName " +
            "FROM vibe_post p " +
            "LEFT JOIN sys_user u ON p.user_id = u.id " +
            "LEFT JOIN vibe_channel c ON p.category_id = c.id " +
            "WHERE p.status = 1 AND p.category_id = #{categoryId} " +
            "ORDER BY p.create_time DESC")
    List<VibePost> selectPostsByCategory(@Param("categoryId") Integer categoryId);

    @Select("SELECT p.*, u.nickname as authorName, c.name as categoryName " +
            "FROM vibe_post p " +
            "LEFT JOIN sys_user u ON p.user_id = u.id " +
            "LEFT JOIN vibe_channel c ON p.category_id = c.id " +
            "WHERE p.id = #{id}")
    VibePost selectPostWithDetails(@Param("id") Long id);

    @Select("SELECT p.*, u.nickname as authorName, c.name as categoryName " +
            "FROM vibe_post p " +
            "LEFT JOIN sys_user u ON p.user_id = u.id " +
            "LEFT JOIN vibe_channel c ON p.category_id = c.id " +
            "WHERE p.status = 1 AND (p.title LIKE CONCAT('%', #{keyword}, '%') OR p.content LIKE CONCAT('%', #{keyword}, '%')) " +
            "ORDER BY p.create_time DESC")
    List<VibePost> searchPosts(@Param("keyword") String keyword);

    @Select("SELECT COUNT(*) FROM vibe_post WHERE status = 1 AND create_time >= CURDATE()")
    int countTodayPosts();

    @Select("SELECT COUNT(*) FROM vibe_post WHERE status = 1 AND category_id = #{categoryId}")
    long countActivePostsByCategory(@Param("categoryId") Integer categoryId);

    @Update("UPDATE vibe_post SET view_count = view_count + 1 WHERE id = #{id}")
    int incrementViewCount(@Param("id") Long id);

    @Select("SELECT p.*, u.nickname as authorName, c.name as categoryName " +
            "FROM vibe_post p " +
            "LEFT JOIN sys_user u ON p.user_id = u.id " +
            "LEFT JOIN vibe_channel c ON p.category_id = c.id " +
            "WHERE p.user_id = #{userId} " +
            "ORDER BY p.create_time DESC")
    List<VibePost> selectPostsByUserId(@Param("userId") Long userId);

    @Select("SELECT p.*, u.nickname as authorName, c.name as categoryName " +
            "FROM vibe_post p " +
            "LEFT JOIN sys_user u ON p.user_id = u.id " +
            "LEFT JOIN vibe_channel c ON p.category_id = c.id " +
            "WHERE p.status = 2 " +
            "ORDER BY p.create_time DESC")
    List<VibePost> selectPendingAuditPosts();

    @Update("UPDATE vibe_post SET like_count = #{count} WHERE id = #{id}")
    int updateLikeCount(@Param("id") Long id, @Param("count") Integer count);

    @Update("UPDATE vibe_post SET like_count = GREATEST(like_count + #{delta}, 0) WHERE id = #{postId}")
    int updateLikeCountDelta(@Param("postId") Long postId, @Param("delta") int delta);

    @Update("UPDATE vibe_post SET comment_count = GREATEST(comment_count - 1, 0) WHERE id = #{postId}")
    int decrementCommentCount(@Param("postId") Long postId);

    @Update("UPDATE vibe_post SET comment_count = " +
            "(SELECT COUNT(*) FROM vibe_comment WHERE post_id = #{postId} AND status = 1) " +
            "WHERE id = #{postId}")
    int recalculateCommentCount(@Param("postId") Long postId);

    @Insert("INSERT IGNORE INTO vibe_post_like (post_id, user_id) VALUES (#{postId}, #{userId})")
    int insertPostLike(@Param("postId") Long postId, @Param("userId") Long userId);

    @Delete("DELETE FROM vibe_post_like WHERE post_id = #{postId} AND user_id = #{userId}")
    int deletePostLike(@Param("postId") Long postId, @Param("userId") Long userId);

    @Select("SELECT COUNT(*) FROM vibe_post_like WHERE post_id = #{postId} AND user_id = #{userId}")
    int countPostLike(@Param("postId") Long postId, @Param("userId") Long userId);

    @Select("SELECT COUNT(*) FROM vibe_post_like WHERE post_id = #{postId}")
    long countPostLikes(@Param("postId") Long postId);

    @Select("SELECT p.*, u.nickname as authorName, c.name as categoryName " +
            "FROM vibe_post p " +
            "LEFT JOIN sys_user u ON p.user_id = u.id " +
            "LEFT JOIN vibe_channel c ON p.category_id = c.id " +
            "WHERE p.status = 1 " +
            "ORDER BY p.like_count DESC, p.create_time DESC " +
            "LIMIT #{limit}")
    List<VibePost> selectTopLikedPosts(@Param("limit") int limit);

    // "Waiting for an answer": the newest active posts nobody has replied to.
    // comment_count is maintained by VibeCommentServiceImpl.recalculateCommentCount,
    // so a post leaves this list on the next query after its first comment.
    @Select("SELECT p.*, u.nickname as authorName, c.name as categoryName " +
            "FROM vibe_post p " +
            "LEFT JOIN sys_user u ON p.user_id = u.id " +
            "LEFT JOIN vibe_channel c ON p.category_id = c.id " +
            "WHERE p.status = 1 AND p.comment_count = 0 " +
            "ORDER BY p.create_time DESC, p.id DESC " +
            "LIMIT #{limit}")
    List<VibePost> selectUnansweredPosts(@Param("limit") int limit);

    @Select({"<script>",
            "SELECT p.*, u.nickname as authorName, c.name as categoryName ",
            "FROM vibe_post p ",
            "LEFT JOIN sys_user u ON p.user_id = u.id ",
            "LEFT JOIN vibe_channel c ON p.category_id = c.id ",
            "WHERE p.id IN ",
            "<foreach item='id' collection='ids' open='(' separator=',' close=')'>#{id}</foreach> ",
            "</script>"})
    List<VibePost> selectByIdsOrdered(@Param("ids") List<Long> ids);

    @Select("SELECT p.*, u.nickname as authorName, c.name as categoryName " +
            "FROM vibe_post p " +
            "LEFT JOIN sys_user u ON p.user_id = u.id " +
            "LEFT JOIN vibe_channel c ON p.category_id = c.id " +
            "WHERE p.status = 1 AND p.category_id = #{categoryId} " +
            "ORDER BY p.create_time DESC")
    List<VibePost> selectActivePostsByCategory(@Param("categoryId") Integer categoryId);

    @Select("SELECT p.*, u.nickname as authorName, c.name as categoryName " +
            "FROM vibe_post p " +
            "LEFT JOIN sys_user u ON p.user_id = u.id " +
            "LEFT JOIN vibe_channel c ON p.category_id = c.id " +
            "WHERE p.status = 1 " +
            "ORDER BY p.is_pinned DESC, p.create_time DESC")
    List<VibePost> selectActivePostsOrdered();

    @Select("SELECT p.*, u.nickname as authorName, c.name as categoryName " +
            "FROM vibe_post p " +
            "LEFT JOIN sys_user u ON p.user_id = u.id " +
            "LEFT JOIN vibe_channel c ON p.category_id = c.id " +
            "WHERE p.status = 1 AND p.is_pinned = 1 " +
            "ORDER BY p.create_time DESC")
    List<VibePost> selectPinnedPosts();

    @Select("SELECT p.*, u.nickname as authorName, c.name as categoryName " +
            "FROM vibe_post p " +
            "LEFT JOIN sys_user u ON p.user_id = u.id " +
            "LEFT JOIN vibe_channel c ON p.category_id = c.id " +
            "WHERE p.status = 1 " +
            "ORDER BY p.is_pinned DESC, p.create_time DESC")
    List<VibePost> selectActivePostsPinnedFirst();

    @Select("SELECT COUNT(*) FROM vibe_post WHERE user_id = #{userId} AND status = 1")
    long countActivePostsByUserId(@Param("userId") Long userId);

    @Select("SELECT COALESCE(SUM(like_count), 0) FROM vibe_post WHERE user_id = #{userId} AND status = 1")
    long sumLikeCountByUserId(@Param("userId") Long userId);

    @Select("SELECT COUNT(*) FROM vibe_post WHERE user_id = #{userId} AND status = 1 AND forked_from_id IS NOT NULL")
    long countForksByUserId(@Param("userId") Long userId);

    @Select("SELECT p.*, u.nickname as authorName, c.name as categoryName " +
            "FROM vibe_post p " +
            "LEFT JOIN sys_user u ON p.user_id = u.id " +
            "LEFT JOIN vibe_channel c ON p.category_id = c.id " +
            "WHERE p.user_id = #{userId} AND p.status = 1 " +
            "ORDER BY p.create_time DESC, p.id DESC LIMIT 10")
    List<VibePost> selectLatestActivePostsByUserId(@Param("userId") Long userId);

    @Update("UPDATE vibe_post SET is_pinned = 1 WHERE id = #{id}")
    int pinPost(@Param("id") Long id);

    @Update("UPDATE vibe_post SET is_pinned = 0 WHERE id = #{id}")
    int unpinPost(@Param("id") Long id);
    @Update("UPDATE vibe_post SET status = #{status} WHERE id = #{id}")
    int updatePostStatus(@Param("id") Long id, @Param("status") Integer status);

    // Used when a listener/publisher disagreement makes an earlier REVIEWING
    // marker stale. Scoped to REVIEWING so a completed review (DONE) or a
    // terminal FAILED is never reset by this correction.
    @Update("UPDATE vibe_post SET ai_reviewed = #{targetStatus}, review_owner = NULL, review_lock_until = NULL " +
            "WHERE id = #{id} AND ai_reviewed = 2")
    int clearReviewingIfInState(@Param("id") Long id, @Param("targetStatus") int targetStatus);

    @Update("UPDATE vibe_post SET status = 1 " +
            "WHERE id = #{id} AND status = 2 " +
            "AND 'pending-llm' = (SELECT l.severity FROM ai_review_log l " +
            "                     WHERE l.post_id = #{id} " +
            "                       AND l.reviewer = 'safety-check-agent' " +
            "                     ORDER BY l.id DESC LIMIT 1)")
    int restoreActiveAfterSafetyRecovery(@Param("id") Long id);

    // Atomic lease claim (ADR-0005): wins iff no live lock exists and the
    // attempt budget is not exhausted. Returns 1 row claimed, 0 otherwise.
    // Expiry is judged by the DB clock (NOW()) so nodes with skewed local
    // clocks cannot re-claim a live lease early.
    @Update("UPDATE vibe_post " +
            "SET review_lock_until = #{lockUntil}, review_owner = #{owner}, " +
            "    review_attempts = review_attempts + 1 " +
            "WHERE id = #{id} " +
            "AND (review_lock_until IS NULL OR review_lock_until < NOW()) " +
            "AND review_attempts < #{maxAttempts}")
    int tryClaimReview(@Param("id") Long id,
                       @Param("lockUntil") LocalDateTime lockUntil,
                       @Param("owner") String owner,
                       @Param("maxAttempts") int maxAttempts);

    @Select("SELECT review_attempts FROM vibe_post WHERE id = #{id}")
    Integer selectReviewAttempts(@Param("id") Long id);

    // Release the lease after a review attempt has finished (success or
    // failure). Scoped to the owner so a stale worker from a previous cycle
    // can never free a lock it does not hold. Without this, a post edited
    // inside the lease window is silently skipped (claim lost) and only the
    // 5-minute reconcile task can recover it.
    @Update("UPDATE vibe_post " +
            "SET review_lock_until = NULL, review_owner = NULL " +
            "WHERE id = #{id} AND review_owner = #{owner}")
    int releaseReviewLease(@Param("id") Long id, @Param("owner") String owner);

    // Budget-exhausted sweep (P2): a worker that crashed after its final
    // claim leaves the post REVIEWING with attempts == max — the claim
    // refuses forever, so only this sweep can retire it. Lease expiry is
    // judged by the DB clock to avoid racing an in-flight final attempt.
    @Select("SELECT p.* FROM vibe_post p " +
            "WHERE p.ai_reviewed = 2 " +
            "AND p.review_attempts >= #{maxAttempts} " +
            "AND (p.review_lock_until IS NULL OR p.review_lock_until < NOW()) " +
            "ORDER BY p.create_time LIMIT #{limit}")
    List<VibePost> selectReviewingBudgetExhausted(@Param("maxAttempts") int maxAttempts,
                                                  @Param("limit") int limit);

    @Select("SELECT p.* FROM vibe_post p WHERE p.id > #{cursor} ORDER BY p.id LIMIT #{limit}")
    List<VibePost> selectPostWindow(@Param("cursor") long cursor, @Param("limit") int limit);

    @Select("SELECT user_id FROM vibe_post_like WHERE post_id = #{postId}")
    List<Long> selectUserIdsByPostId(@Param("postId") Long postId);

    // Stale = in a retryable ai_reviewed state, older than the stale window,
    // AND with no review attempt logged inside that window (ai_review_log is
    // written on every attempt). Without the NOT EXISTS guard a post whose
    // create_time predates the window would be re-triggered every cycle
    // forever, because create_time never advances.
    @Select("SELECT p.* FROM vibe_post p " +
            "WHERE p.ai_reviewed = #{status} AND p.create_time < #{before} " +
            "AND p.review_attempts < #{maxAttempts} " +
            "AND NOT EXISTS (SELECT 1 FROM ai_review_log l " +
            "WHERE l.post_id = p.id AND l.reviewer = 'code-review-agent' " +
            "AND l.created_at >= #{before}) " +
            "ORDER BY p.create_time LIMIT #{limit}")
    List<VibePost> selectStaleAiReviewPosts(@Param("status") int status,
                                            @Param("before") LocalDateTime before,
                                            @Param("maxAttempts") int maxAttempts,
                                            @Param("limit") int limit);

    @Select("SELECT p.* FROM vibe_post p " +
            "WHERE p.status = 2 AND EXISTS (SELECT 1 FROM ai_review_log l " +
            "WHERE l.post_id = p.id AND l.reviewer = 'safety-check-agent' " +
            "AND l.severity = 'pending-llm' AND l.created_at < #{before} " +
            "AND l.id = (SELECT MAX(l2.id) FROM ai_review_log l2 " +
            "WHERE l2.post_id = p.id AND l2.reviewer = 'safety-check-agent')) " +
            "ORDER BY p.create_time LIMIT #{limit}")
    List<VibePost> selectPostsPendingSafetyRecheck(@Param("before") LocalDateTime before,
                                                   @Param("limit") int limit);

    // Backlog gauge (ai_review_pending_posts): rows still in a non-terminal review state, i.e.
    // REVIEWING (2) or FAILED-awaiting-retry (3). Unlike the selects above this one has no stale
    // window and no batch limit, because the gauge feeds an alert on absolute backlog size.
    @Select("SELECT COUNT(*) FROM vibe_post WHERE ai_reviewed IN (2, 3)")
    long countReviewsAwaitingWork();

    // Safety backlog gauge (safety_pending_posts): posts the fail-closed path is holding in the
    // audit queue, i.e. status = PENDING_REVIEW whose latest safety log is a "pending-llm" marker.
    // Same shape as the reconcile select above and deliberately without its stale window, because
    // the gauge answers "how much is moderation not answering right now" rather than "what is due
    // for another attempt". Before this existed the review side had a number and the safety side
    // had none, which is the wrong way round: ADR-0004's fail-closed state is the one an operator
    // most needs to see accumulating.
    @Select("SELECT COUNT(*) FROM vibe_post p WHERE p.status = 2 " +
            "AND EXISTS (SELECT 1 FROM ai_review_log l " +
            "WHERE l.post_id = p.id AND l.reviewer = 'safety-check-agent' " +
            "AND l.severity = 'pending-llm' " +
            "AND l.id = (SELECT MAX(l2.id) FROM ai_review_log l2 " +
            "WHERE l2.post_id = p.id AND l2.reviewer = 'safety-check-agent'))")
    long countSafetyPendingPosts();
}
