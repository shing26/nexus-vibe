package com.nexus.campus.dto;

import lombok.Data;

import java.io.Serializable;
import java.time.LocalDateTime;

@Data
public class PostPageVo implements Serializable {

    private static final long serialVersionUID = 1L;

    private Long id;
    private Long userId;
    private String authorName;
    private String authorAvatar;
    private Integer categoryId;
    private String categoryName;
    private String title;
    private String content;
    private String summary;
    private Integer viewCount;
    private Integer likeCount;
    private Integer commentCount;
    private Integer status;
    private Integer aiReviewed;
    private Integer aiReviewScore;

    /** 0 = normal, 1 = pinned; copied from {@link com.nexus.campus.entity.VibePost}. */
    private Integer isPinned;

    /**
     * Severity verdict from the post's latest code-review-agent row:
     * critical, high, low, or null when the review has not completed or the
     * list path did not batch-load it. Filled by the list conversion only;
     * the detail page shows the full verdict through the review terminal.
     */
    private String reviewSeverity;
    private LocalDateTime createTime;
    private String[] tags;
    
    /** Safety check severity from ai_review_log: critical, high, low, none, or null */
    private String safetySeverity;
    
    /** LLM classification: Prompt injection, Harmful content, Spam, Safe, or null */
    private String safetyClassification;
    
    /** Whether the safety check approved the post: 1 = clean/approved, 0 = flagged, null = unchecked */
    private Integer safetyIsApproved;

    private String postType;

    private String promptMetadata;

    private Long forkedFromId;

    private Integer versionCount;

    /** Whether the current (optional) viewer has liked this post; null when anonymous */
    private Boolean likedByMe;

    /**
     * Why the author's own rejected post was held. The admin's stored reason wins;
     * when none was stored, the latest safety classification (Prompt injection,
     * Harmful content, Spam, Safe) or "Content policy check". Populated only on the
     * owner view and only for a rejected row; always null for everyone else and for
     * active rows.
     */
    private String rejectionReason;
}
