package com.nexus.campus.service;

import com.nexus.campus.cache.PostDetailCache;
import com.nexus.campus.dto.PostUpdateRequest;
import com.nexus.campus.entity.VibePost;
import com.nexus.campus.metrics.ProductMetrics;
import com.nexus.campus.repository.AiReviewLogRepository;
import com.nexus.campus.repository.ChannelRepository;
import com.nexus.campus.repository.PromptVersionRepository;
import com.nexus.campus.repository.SysUserRepository;
import com.nexus.campus.repository.VibeCommentRepository;
import com.nexus.campus.repository.VibePostRepository;
import com.nexus.campus.repository.VibeTagRepository;
import com.nexus.campus.service.impl.PostCreationService;
import com.nexus.campus.service.impl.PostEditService;
import com.nexus.campus.service.impl.PostPublishGate;
import com.nexus.campus.service.impl.PromptVersionRecorder;
import com.nexus.campus.service.impl.VibePostServiceImpl;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.*;

class CacheMutationInvalidationTest {

    @Test
    void updatePostInvalidatesPostDetailCache() {
        VibePostRepository posts = mock(VibePostRepository.class);
        SysUserRepository users = mock(SysUserRepository.class);
        ChannelRepository channels = mock(ChannelRepository.class);
        VibeTagRepository tags = mock(VibeTagRepository.class);
        PostSearchService search = mock(PostSearchService.class);
        PromptVersionRecorder versions = mock(PromptVersionRecorder.class);
        PostPublishGate publishGate = mock(PostPublishGate.class);
        PostDetailCache cache = mock(PostDetailCache.class);

        VibePost post = new VibePost();
        post.setId(44L);
        post.setUserId(9L);
        post.setTitle("before");
        post.setContent("body");
        when(posts.findById(44L)).thenReturn(Optional.of(post));
        when(users.findById(9L)).thenReturn(Optional.empty());
        when(posts.update(post)).thenReturn(true);
        when(posts.findWithDetails(44L)).thenReturn(Optional.empty());

        PostEditService service = new PostEditService(
                posts, users, channels, tags, search, versions, publishGate, cache);
        service.updatePost(44L, new PostUpdateRequest(), 9L);

        verify(cache).evictAfterCommit(44L);
    }

    @Test
    void deletePostInvalidatesPostDetailCache() {
        PostDetailCache cache = mock(PostDetailCache.class);
        VibePostRepository posts = mock(VibePostRepository.class);
        VibeTagRepository tags = mock(VibeTagRepository.class);
        SysUserRepository users = mock(SysUserRepository.class);
        PromptVersionRepository versions = mock(PromptVersionRepository.class);
        VibeCommentRepository comments = mock(VibeCommentRepository.class);
        AiReviewLogRepository reviewLogs = mock(AiReviewLogRepository.class);
        PostSearchService search = mock(PostSearchService.class);

        VibePost post = new VibePost();
        post.setId(55L);
        post.setUserId(9L);
        when(posts.findById(55L)).thenReturn(Optional.of(post));
        when(users.findById(9L)).thenReturn(Optional.empty());
        when(posts.delete(55L)).thenReturn(true);

        VibePostServiceImpl service = new VibePostServiceImpl(
                mock(PostCreationService.class),
                mock(PostEditService.class),
                mock(PromptVersionRecorder.class),
                posts,
                tags,
                users,
                versions,
                comments,
                reviewLogs,
                search,
                mock(PostRankingService.class),
                mock(SysMessageService.class),
                mock(ProductMetrics.class),
                cache);

        assertTrue(service.deletePost(55L, 9L));
        verify(cache).evictAfterCommit(55L);
    }

    @Test
    void forkPromptInvalidatesSourcePostDetailAfterCommit() {
        PostDetailCache cache = mock(PostDetailCache.class);
        VibePostRepository posts = mock(VibePostRepository.class);
        VibeTagRepository tags = mock(VibeTagRepository.class);
        SysUserRepository users = mock(SysUserRepository.class);
        PromptVersionRecorder versionRecorder = mock(PromptVersionRecorder.class);

        VibePost source = new VibePost();
        source.setId(77L);
        source.setUserId(10L);
        source.setCategoryId(2);
        source.setTitle("Prompt template");
        source.setContent("Body");
        source.setPostType("prompt");
        source.setStatus(1);
        when(posts.findById(77L)).thenReturn(Optional.of(source));
        when(tags.findByPostId(77L)).thenReturn(List.of());
        when(users.findById(9L)).thenReturn(Optional.empty());

        VibePostServiceImpl service = new VibePostServiceImpl(
                mock(PostCreationService.class),
                mock(PostEditService.class),
                versionRecorder,
                posts,
                tags,
                users,
                mock(PromptVersionRepository.class),
                mock(VibeCommentRepository.class),
                mock(AiReviewLogRepository.class),
                mock(PostSearchService.class),
                mock(PostRankingService.class),
                mock(SysMessageService.class),
                mock(ProductMetrics.class),
                cache);

        service.forkPrompt(77L, 9L);

        verify(cache).evictAfterCommit(77L);
    }
}
