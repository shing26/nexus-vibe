package com.nexus.campus.agent;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;

@Mapper
public interface AiReviewLogMapper extends BaseMapper<AiReviewLog> {
    
    /**
     * Fetch the latest safety-check review log for a given post.
     * Only returns logs from the safety-check-agent reviewer.
     */
    @Select("SELECT * FROM ai_review_log " +
            "WHERE post_id = #{postId} AND reviewer = 'safety-check-agent' " +
            "ORDER BY created_at DESC LIMIT 1")
    AiReviewLog selectLatestSafetyLogByPostId(@Param("postId") Long postId);

    /**
     * Fetch the latest review log for a post, from the reviewer that
     * owns its type: prompt posts read {@code prompt-review-agent}, everything
     * else reads {@code code-review-agent}. A prompt post whose only rows are
     * legacy code-review rows keeps reading them, so data recorded before the
     * prompt reviewer shipped is not orphaned. The two reviewer populations are
     * never mixed in one post's result.
     * Uses id DESC as a tie-breaker for legacy rows with identical timestamps.
     */
    @Select("SELECT l.* FROM ai_review_log l " +
            "WHERE l.post_id = #{postId} " +
            "  AND l.reviewer = CASE " +
            "    WHEN EXISTS (SELECT 1 FROM vibe_post p WHERE p.id = #{postId} AND p.post_type = 'prompt') " +
            "     AND EXISTS (SELECT 1 FROM ai_review_log pr WHERE pr.post_id = #{postId} AND pr.reviewer = 'prompt-review-agent') " +
            "    THEN 'prompt-review-agent' ELSE 'code-review-agent' END " +
            "ORDER BY l.created_at DESC, l.id DESC LIMIT 1")
    AiReviewLog selectLatestCodeReviewByPostId(@Param("postId") Long postId);

    /**
     * Fetch the public review history for a post, newest first: completed rows
     * from the reviewer that owns the post's type (see
     * {@link #selectLatestCodeReviewByPostId}). The selection is made in SQL so
     * a prompt post with prompt-review rows never also returns its legacy
     * code-review rows.
     */
    @Select("SELECT l.* FROM ai_review_log l " +
            "WHERE l.post_id = #{postId} " +
            "  AND l.result_json IS NOT NULL " +
            "  AND l.reviewer = CASE " +
            "    WHEN EXISTS (SELECT 1 FROM vibe_post p WHERE p.id = #{postId} AND p.post_type = 'prompt') " +
            "     AND EXISTS (SELECT 1 FROM ai_review_log pr WHERE pr.post_id = #{postId} AND pr.reviewer = 'prompt-review-agent') " +
            "    THEN 'prompt-review-agent' ELSE 'code-review-agent' END " +
            "ORDER BY l.id DESC LIMIT 20")
    List<AiReviewLog> selectReviewHistoryByPostId(@Param("postId") Long postId);

    /**
     * Latest review log per post for a whole page of posts, in one query.
     * The reviewer follows the post's type (prompt posts prefer
     * {@code prompt-review-agent}, falling back to legacy code rows only when
     * no prompt row exists). The anti-join (same shape as the pending-recheck
     * queries above) keeps this readable on any MySQL the stack might run; a
     * feed list calls this once, never once per row.
     */
    @Select("<script>SELECT l.* FROM ai_review_log l " +
            "INNER JOIN vibe_post p ON p.id = l.post_id " +
            "LEFT JOIN ai_review_log newer " +
            "  ON newer.post_id = l.post_id " +
            " AND newer.reviewer = l.reviewer " +
            " AND newer.comment_id IS NULL " +
            " AND (newer.created_at &gt; l.created_at " +
            "      OR (newer.created_at = l.created_at AND newer.id &gt; l.id)) " +
            "WHERE l.comment_id IS NULL " +
            "  AND l.post_id IN " +
            "  <foreach item='id' collection='postIds' open='(' separator=',' close=')'>#{id}</foreach> " +
            "  AND l.reviewer = CASE " +
            "    WHEN p.post_type = 'prompt' " +
            "     AND EXISTS (SELECT 1 FROM ai_review_log pr WHERE pr.post_id = l.post_id AND pr.comment_id IS NULL AND pr.reviewer = 'prompt-review-agent') " +
            "    THEN 'prompt-review-agent' ELSE 'code-review-agent' END " +
            " AND newer.id IS NULL</script>")
    List<AiReviewLog> selectLatestCodeReviewByPostIds(@Param("postIds") Collection<Long> postIds);

    /**
     * Fetch review logs for a user's active posts, newest first, from the
     * reviewer that owns each post's type (prompt posts prefer
     * {@code prompt-review-agent}, falling back to a legacy code row only when
     * no prompt row exists). Callers keep the first row per post to derive the
     * latest review score.
     */
    @Select("SELECT l.* FROM ai_review_log l " +
            "INNER JOIN vibe_post p ON p.id = l.post_id " +
            "WHERE p.user_id = #{userId} AND p.status = 1 " +
            "  AND l.reviewer = CASE " +
            "    WHEN p.post_type = 'prompt' " +
            "     AND EXISTS (SELECT 1 FROM ai_review_log pr WHERE pr.post_id = l.post_id AND pr.reviewer = 'prompt-review-agent') " +
            "    THEN 'prompt-review-agent' ELSE 'code-review-agent' END " +
            "ORDER BY l.created_at DESC, l.id DESC")
    List<AiReviewLog> selectLatestCodeReviewLogsByUserId(@Param("userId") Long userId);

    /**
     * Latest post-level review row per post, newest first, for the public
     * review ticker. A post that was blocked and later approved must appear
     * once, with its current verdict, never twice with contradictory states.
     * Comment-safety rows carry a comment_id and are excluded: the ticker is
     * the post review feed.
     */
    @Select("SELECT l.* FROM ai_review_log l " +
            "LEFT JOIN ai_review_log newer " +
            "  ON newer.post_id = l.post_id " +
            " AND newer.comment_id IS NULL " +
            " AND (newer.created_at > l.created_at " +
            "      OR (newer.created_at = l.created_at AND newer.id > l.id)) " +
            "WHERE l.comment_id IS NULL AND newer.id IS NULL " +
            "ORDER BY l.created_at DESC, l.id DESC LIMIT #{limit}")
    List<AiReviewLog> selectTicker(@Param("limit") int limit);

    /**
     * Comment ids whose LATEST comment-safety log row is a pending-llm marker
     * older than the staleness bound, on a comment that is still visible.
     * The anti-join instead of a window function keeps this readable on any
     * MySQL the stack might run, and the comment join is what retires markers
     * on comments that were since deleted, hidden, or audited.
     */
    @Select("SELECT l.comment_id FROM ai_review_log l " +
            "INNER JOIN vibe_comment c ON c.id = l.comment_id AND c.status = 1 " +
            "LEFT JOIN ai_review_log newer " +
            "  ON newer.comment_id = l.comment_id " +
            " AND newer.reviewer = 'comment-safety-agent' " +
            " AND (newer.created_at > l.created_at " +
            "      OR (newer.created_at = l.created_at AND newer.id > l.id)) " +
            "WHERE l.reviewer = 'comment-safety-agent' " +
            "  AND l.severity = 'pending-llm' " +
            "  AND l.created_at < #{staleBefore} " +
            "  AND newer.id IS NULL " +
            "LIMIT #{limit}")
    List<Long> selectCommentIdsPendingSafetyRecheck(@Param("staleBefore") LocalDateTime staleBefore,
                                                    @Param("limit") int limit);

    /** Same population as {@link #selectCommentIdsPendingSafetyRecheck}, without the staleness bound, for the backlog gauge. */
    @Select("SELECT COUNT(DISTINCT l.comment_id) FROM ai_review_log l " +
            "INNER JOIN vibe_comment c ON c.id = l.comment_id AND c.status = 1 " +
            "LEFT JOIN ai_review_log newer " +
            "  ON newer.comment_id = l.comment_id " +
            " AND newer.reviewer = 'comment-safety-agent' " +
            " AND (newer.created_at > l.created_at " +
            "      OR (newer.created_at = l.created_at AND newer.id > l.id)) " +
            "WHERE l.reviewer = 'comment-safety-agent' " +
            "  AND l.severity = 'pending-llm' " +
            "  AND newer.id IS NULL")
    long countCommentsPendingSafetyRecheck();

    /**
     * Placeholder replies (agent-authored comments) whose LATEST mention-agent
     * row is a pending-llm marker older than the staleness bound. ADR-0018:
     * these are answered by replacing the placeholder in place, so the query
     * keys on the placeholder's own id — joined against the agent account and
     * still visible, exactly what the replacement will update.
     */
    @Select("SELECT l.comment_id FROM ai_review_log l " +
            "INNER JOIN vibe_comment c ON c.id = l.comment_id AND c.status = 1 AND c.user_id = 999 " +
            "LEFT JOIN ai_review_log newer " +
            "  ON newer.comment_id = l.comment_id " +
            " AND newer.reviewer = 'mention-agent' " +
            " AND (newer.created_at > l.created_at " +
            "      OR (newer.created_at = l.created_at AND newer.id > l.id)) " +
            "WHERE l.reviewer = 'mention-agent' " +
            "  AND l.severity = 'pending-llm' " +
            "  AND l.created_at < #{staleBefore} " +
            "  AND newer.id IS NULL " +
            "LIMIT #{limit}")
    List<Long> selectCommentIdsPendingMentionReplacement(@Param("staleBefore") LocalDateTime staleBefore,
                                                         @Param("limit") int limit);

    /** Same population as {@link #selectCommentIdsPendingMentionReplacement}, without the staleness bound, for the backlog gauge. */
    @Select("SELECT COUNT(DISTINCT l.comment_id) FROM ai_review_log l " +
            "INNER JOIN vibe_comment c ON c.id = l.comment_id AND c.status = 1 AND c.user_id = 999 " +
            "LEFT JOIN ai_review_log newer " +
            "  ON newer.comment_id = l.comment_id " +
            " AND newer.reviewer = 'mention-agent' " +
            " AND (newer.created_at > l.created_at " +
            "      OR (newer.created_at = l.created_at AND newer.id > l.id)) " +
            "WHERE l.reviewer = 'mention-agent' " +
            "  AND l.severity = 'pending-llm' " +
            "  AND newer.id IS NULL")
    long countPendingMentionReplacements();
}
