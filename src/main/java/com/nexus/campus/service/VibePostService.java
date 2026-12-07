package com.nexus.campus.service;

import com.nexus.campus.dto.PostCreateRequest;
import com.nexus.campus.dto.PostPageVo;
import com.nexus.campus.dto.PageResult;
import com.nexus.campus.dto.PostUpdateRequest;
import com.nexus.campus.dto.PostVersionVo;
import com.nexus.campus.entity.VibePost;

import java.util.List;

public interface VibePostService {

    /** Default page the "waiting for an answer" panel asks for. */
    int DEFAULT_UNANSWERED_SIZE = 5;

    /** Hard ceiling, so the panel can never become a second feed. */
    int MAX_UNANSWERED_SIZE = 20;

    VibePost createPost(PostCreateRequest request, Long userId);

    VibePost updatePost(Long postId, PostUpdateRequest request, Long userId);

    VibePost forkPrompt(Long postId, Long userId);

    List<PostVersionVo> getPromptVersions(Long postId);

    boolean restorePromptVersion(Long postId, Integer version, Long userId, String changeNote);

    boolean deletePost(Long postId, Long userId);

    List<PostPageVo> getPendingAuditPosts();

    boolean approvePost(Long postId);

    /**
     * Rejects the post and stores the last rejection. {@code reason} may be null
     * (the compatibility endpoint has no body), in which case the column is
     * cleared and the author's view falls back to the safety classification.
     * {@code operatorId} is the admin who performed the rejection.
     */
    boolean rejectPost(Long postId, String reason, Long operatorId);

    PageResult<PostPageVo> getActivePosts(int page, int size);

    PageResult<PostPageVo> getActivePosts(int page, int size, String type);

    PageResult<PostPageVo> getPostsByCategory(Integer categoryId, int page, int size);

    PageResult<PostPageVo> getPostsByCategory(Integer categoryId, int page, int size, String type);

    PageResult<PostPageVo> searchPosts(String keyword, int page, int size);

    PageResult<PostPageVo> filterPosts(int page, int size, String keyword, Integer categoryId,
                                       Integer tagId, String language, Integer aiScoreMin,
                                       String type, String sort);

    List<PostPageVo> getHotPosts(int limit);

    /**
     * Recent active posts with no visible comments, newest first. {@code size} is
     * clamped to {@code 1..MAX_UNANSWERED_SIZE}; an empty result is a normal answer.
     * A non-null {@code channelId} scopes the list to that channel; {@code null}
     * keeps the site-wide list, exactly as before the parameter existed.
     */
    List<PostPageVo> getUnansweredPosts(int size, Long channelId);

    /**
     * Detail read. {@code viewerId} is the signed-in user, or null for anonymous.
     * The author may read their own pending-review post; everyone else only sees
     * active posts, so the existence of a held row never leaks.
     */
    PostPageVo getPostDetail(Long id, Long viewerId);

    boolean incrementView(Long postId);

    /**
     * Same listing, but when {@code ownerView} is true the caller has already proved the
     * requester is {@code userId}, so held rows are returned and a rejected row explains
     * itself. A false flag is the public view: active rows only, no reason.
     */
    PageResult<PostPageVo> getPostsByUserId(Long userId, int page, int size, boolean ownerView);

    /** Throws 404 when the post is absent and 409 when it is not pinnable. */
    void pinPost(Long postId);

    void unpinPost(Long postId);
}
