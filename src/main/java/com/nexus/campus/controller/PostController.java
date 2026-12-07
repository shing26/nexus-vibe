package com.nexus.campus.controller;

import com.nexus.campus.dto.ApiResponse;
import com.nexus.campus.dto.PageResult;
import com.nexus.campus.dto.PostCreateRequest;
import com.nexus.campus.dto.PostPageVo;
import com.nexus.campus.dto.PostUpdateRequest;
import com.nexus.campus.dto.PostVersionVo;
import com.nexus.campus.exception.BusinessException;
import com.nexus.campus.entity.Channel;
import com.nexus.campus.entity.VibePost;
import com.nexus.campus.security.AdminGuard;
import com.nexus.campus.service.ChannelService;
import com.nexus.campus.service.VibePostService;
import com.nexus.campus.service.LikeCounterService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

import jakarta.validation.Valid;
import jakarta.servlet.http.HttpServletRequest;
import java.util.HashMap;
import java.util.List;
import java.util.Collections;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/posts")
public class PostController {

    @Autowired
    private ChannelService channelService;

    @Autowired
    private VibePostService vibePostService;

    @Autowired
    private LikeCounterService likeCounterService;
 
    @PostMapping("/{id}/pin")
    public ApiResponse<Void> pinPost(@PathVariable Long id,
                                     @RequestAttribute("currentRole") String role) {
        AdminGuard.requireAdmin(role);
        // The service now distinguishes "no such post" from "not pinnable", so the
        // one message that had to cover both is gone.
        vibePostService.pinPost(id);
        return ApiResponse.successMessage("Post pinned.");
    }
 
    @PostMapping("/{id}/unpin")
    public ApiResponse<Void> unpinPost(@PathVariable Long id,
                                       @RequestAttribute("currentRole") String role) {
        AdminGuard.requireAdmin(role);
        vibePostService.unpinPost(id);
        return ApiResponse.successMessage("Post unpinned.");
    }

    @PostMapping
    public ApiResponse<Map<String, Object>> createPost(
            @Valid @RequestBody PostCreateRequest request,
            @RequestAttribute("currentUserId") Long userId) {
        VibePost post = vibePostService.createPost(request, userId);
        Map<String, Object> data = new HashMap<>();
        data.put("postId", post.getId().toString());
        data.put("status", post.getStatus());
        if (post.getStatus() == 2) {
            data.put("auditNotice", "Sensitive pattern detected. Shifting to Firewall Queue.");
        }
        return ApiResponse.success("帖子发布成功。", data);
    }

    @PutMapping("/{id}")
    public ApiResponse<Map<String, Object>> updatePost(
            @PathVariable Long id,
            @Valid @RequestBody PostUpdateRequest request,
            @RequestAttribute("currentUserId") Long userId) {
        VibePost post = vibePostService.updatePost(id, request, userId);
        Map<String, Object> data = new HashMap<>();
        data.put("postId", post.getId().toString());
        return ApiResponse.success("Post updated.", data);
    }

    @PostMapping("/{id}/fork")
    public ApiResponse<Map<String, Object>> forkPrompt(
            @PathVariable Long id,
            @RequestAttribute("currentUserId") Long userId) {
        VibePost fork = vibePostService.forkPrompt(id, userId);
        Map<String, Object> data = new HashMap<>();
        data.put("postId", fork.getId().toString());
        data.put("forkedFromId", id.toString());
        return ApiResponse.success("Template forked.", data);
    }

    @GetMapping("/{id}/versions")
    public ApiResponse<List<PostVersionVo>> getPromptVersions(@PathVariable Long id) {
        return ApiResponse.success(vibePostService.getPromptVersions(id));
    }

    @PostMapping("/{id}/versions/{version}/restore")
    public ApiResponse<Void> restorePromptVersion(
            @PathVariable Long id,
            @PathVariable Integer version,
            @RequestAttribute("currentUserId") Long userId,
            @RequestBody(required = false) Map<String, String> body) {
        String changeNote = body != null ? body.get("changeNote") : null;
        boolean success = vibePostService.restorePromptVersion(id, version, userId, changeNote);
        if (!success) {
            throw BusinessException.notFound("Version not found.");
        }
        return ApiResponse.successMessage("Version restored.");
    }

    @GetMapping
    public ApiResponse<PageResult<PostPageVo>> getPosts(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) Integer categoryId,
            @RequestParam(required = false) Integer tagId,
            @RequestParam(required = false) String channelSlug,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Long userId,
            @RequestParam(defaultValue = "false") boolean hot,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String language,
            @RequestParam(required = false) Integer aiScoreMin,
            @RequestParam(required = false) String sort,
            HttpServletRequest request) {
        boolean hasScope = (channelSlug != null && !channelSlug.isEmpty())
                || categoryId != null || tagId != null;
        if ("liked".equals(sort) && !hasScope) {
            // "Most liked" is a scoped ordering. Without a channel, category or tag
            // scope it has no meaning, and silently falling back to `latest` would
            // answer a different question than the one the caller asked.
            throw BusinessException.badRequest(
                    "sort=liked requires a channelSlug, categoryId or tagId; it has no global ordering.");
        }
        if (hot && tagId == null) {
            List<PostPageVo> hotPosts = vibePostService.getHotPosts(size);
            fillLikedByMe(hotPosts, request);
            return ApiResponse.success(PageResult.of(page, size, hotPosts.size(), hotPosts));
        }
        PageResult<PostPageVo> result;
        Integer resolvedCategoryId = categoryId;
        if (channelSlug != null && !channelSlug.isEmpty()) {
            Channel channel = channelService.getBySlug(channelSlug);
            if (channel == null) {
                return ApiResponse.success(PageResult.of(page, size, 0, Collections.emptyList()));
            }
            resolvedCategoryId = channel.getId();
        }
        boolean hasExtraFilters = (language != null && !language.isEmpty())
                || aiScoreMin != null
                || tagId != null
                || (sort != null && !sort.isEmpty() && !"latest".equals(sort))
                || (keyword != null && !keyword.isEmpty() && resolvedCategoryId != null);
        if (tagId != null) {
            // A tag is a scope of its own: combine it with every other filter the
            // filtered query already understands instead of treating it as free text.
            // A tag no active post carries answers an empty page, not an error.
            result = vibePostService.filterPosts(page, size, keyword, resolvedCategoryId, tagId,
                    language, aiScoreMin, type, sort);
        } else if (userId != null) {
            // The JWT filter fills this best-effort on public GETs, so a valid token for
            // the profile's owner opens the owner view; everyone else gets the public one.
            Object attr = request.getAttribute("currentUserId");
            boolean ownerView = attr instanceof Long currentUserId && currentUserId.equals(userId);
            result = vibePostService.getPostsByUserId(userId, page, size, ownerView);
        } else if (hasExtraFilters) {
            result = vibePostService.filterPosts(page, size, keyword, resolvedCategoryId, tagId,
                    language, aiScoreMin, type, sort);
        } else if (keyword != null && !keyword.isEmpty()) {
            result = vibePostService.searchPosts(keyword, page, size);
        } else if (resolvedCategoryId != null) {
            result = vibePostService.getPostsByCategory(resolvedCategoryId, page, size, type);
        } else {
            result = vibePostService.getActivePosts(page, size, type);
        }
        fillLikedByMe(result.getList(), request);
        return ApiResponse.success(result);
    }

    /**
     * Recent active posts nobody has replied to yet. Public like the feed, and an
     * empty list is a normal answer rather than an error: most of the time there may
     * be nothing waiting. {@code channelId} optionally scopes the list to one
     * channel; without it the answer is the site-wide list, unchanged.
     */
    @GetMapping("/unanswered")
    public ApiResponse<List<PostPageVo>> getUnansweredPosts(
            @RequestParam(defaultValue = "" + VibePostService.DEFAULT_UNANSWERED_SIZE) int size,
            @RequestParam(required = false) Long channelId) {
        return ApiResponse.success(vibePostService.getUnansweredPosts(size, channelId));
    }

    @GetMapping("/hot")
    public ApiResponse<List<PostPageVo>> getHotPosts(
            @RequestParam(defaultValue = "10") int limit,
            HttpServletRequest request) {
        List<PostPageVo> posts = vibePostService.getHotPosts(limit);
        fillLikedByMe(posts, request);
        return ApiResponse.success(posts);
    }

    @GetMapping("/{id}")
    public ApiResponse<PostPageVo> getPostDetail(@PathVariable Long id, HttpServletRequest request) {
        vibePostService.incrementView(id);
        Object viewerAttr = request.getAttribute("currentUserId");
        Long viewerId = viewerAttr instanceof Long currentUserId ? currentUserId : null;
        PostPageVo post = vibePostService.getPostDetail(id, viewerId);
        if (post == null) {
            throw BusinessException.notFound("Post not found.");
        }
        fillLikedByMe(Collections.singletonList(post), request);
        return ApiResponse.success(post);
    }

    /**
     * Stamps each VO with the viewer's like state. The JWT filter parses the
     * token best-effort on public GETs; the attribute is absent when
     * anonymous, leaving likedByMe null rather than a false "not liked".
     */
    private void fillLikedByMe(List<PostPageVo> posts, HttpServletRequest request) {
        Object attr = request.getAttribute("currentUserId");
        if (!(attr instanceof Long currentUserId)) {
            return;
        }
        for (PostPageVo post : posts) {
            try {
                post.setLikedByMe(likeCounterService.isLiked(post.getId(), currentUserId));
            } catch (Exception e) {
                // Redis hiccup must not break the listing; client falls back to local state
            }
        }
    }

    @PostMapping("/{id}/like")
    public ApiResponse<Map<String, Object>> likePost(
            @PathVariable Long id,
            @RequestAttribute("currentUserId") Long userId) {
        long currentLikes = likeCounterService.likePost(id, userId);
        Map<String, Object> data = new HashMap<>();
        data.put("postId", id.toString());
        data.put("currentLikes", currentLikes);
        return ApiResponse.success("点赞成功。", data);
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Void> deletePost(
            @PathVariable Long id,
            @RequestAttribute("currentUserId") Long userId) {
        boolean success = vibePostService.deletePost(id, userId);
        if (!success) {
            throw BusinessException.notFound("Post not found.");
        }
        return ApiResponse.successMessage("Post deleted.");
    }
}


