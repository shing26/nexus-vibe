package com.nexus.campus.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.io.Serializable;
import java.time.LocalDateTime;

@Data
@TableName("vibe_post")
public class VibePost implements Serializable {

    private static final long serialVersionUID = 1L;

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long userId;

    private Integer categoryId;

    private String title;

    private String content;

    private String summary;

    private Integer viewCount;

    private Integer likeCount;

    private Integer commentCount;

    private Integer status;

    /**
     * 0 = normal, 1 = pinned
     */
    private Integer isPinned;

    /**
     * Last admin rejection only. Free text (≤500 chars, trimmed), the moment it
     * happened, and the admin who did it. Deliberately not named
     * {@code rejectionReason}: {@code BeanUtils.copyProperties} matches by name,
     * so a field with the DTO's name would leak the reason into the public feed.
     * Cleared when the post is approved.
     */
    private String rejectReason;
    private LocalDateTime rejectedAt;
    private Long rejectedBy;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;

    /**
     * JSON array of detected code snippets
     */
    private String codeSnippets;

    /**
     * 0 = not reviewed, 1 = reviewed, 2 = in progress
     */
    private Integer aiReviewed;

    /**
     * AI review score (0-100)
     */
    private Integer aiReviewScore;

    /**
     * Estimated token count of the post content
     */
    private Integer tokenCount;

    @TableField(exist = false)
    private String authorName;

    private String postType;

    private String promptMetadata;

    private Long forkedFromId;

    /** Review-lease claim state for the AI pipeline (ADR-0005). */
    private java.time.LocalDateTime reviewLockUntil;
    private String reviewOwner;
    private Integer reviewAttempts;

    @TableField(exist = false)
    private String categoryName;

    @TableField(exist = false)
    private Integer versionCount;
}
