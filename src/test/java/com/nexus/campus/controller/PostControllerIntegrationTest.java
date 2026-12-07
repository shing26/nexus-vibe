package com.nexus.campus.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexus.campus.agent.LlmClient;
import com.nexus.campus.dto.PostCreateRequest;
import com.nexus.campus.dto.PostUpdateRequest;
import com.nexus.campus.util.JwtUtil;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;

import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.transaction.annotation.Transactional;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Full integration tests for {@link PostController} and channel API.
 *
 * <p>Tests post listing, detail retrieval, creation (with JWT auth),
 * liking, and the channel slug API. Uses the seed data from data.sql.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@Sql({"/data.sql", "/test-users.sql"})
class PostControllerIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private com.nexus.campus.repository.VibePostRepository posts;

    @Autowired
    private JwtUtil jwtUtil;

    // The publish-time safety gate fail-closes new posts when the LLM looks
    // unhealthy; there is no live LLM in tests, so pin it healthy explicitly.
    @MockBean
    private LlmClient llmClient;

    private String authToken;
    private static final String POSTS_URL = "/api/v1/posts";
    private static final String CHANNELS_URL = "/api/v1/channels";

    @BeforeEach
    void setUp() {
        authToken = jwtUtil.generateToken(2L, "testuser", "USER");
        org.mockito.Mockito.when(llmClient.isHealthy()).thenReturn(true);
    }

    @Test
    @DisplayName("GET /api/v1/posts should return list of active posts")
    void getPosts_shouldReturnPostList() throws Exception {
        mockMvc.perform(get(POSTS_URL))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data.list", is(not(empty()))))
                .andExpect(jsonPath("$.data.list[0].title", notNullValue()))
                .andExpect(jsonPath("$.data.page", is(1)))
                .andExpect(jsonPath("$.data.size", is(10)));
    }

    @Test
    @DisplayName("GET /api/v1/posts with categoryId should filter by category")
    void getPostsByCategory_shouldReturnFilteredList() throws Exception {
        mockMvc.perform(get(POSTS_URL)
                        .param("categoryId", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data.list", is(not(empty()))));
    }

    @Test
    @DisplayName("GET /api/v1/posts/{id} should return post detail")
    void getPostDetail_shouldReturnPost() throws Exception {
        long existingPostId = 1L;

        mockMvc.perform(get(POSTS_URL + "/" + existingPostId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data.id", is(notNullValue())))
                .andExpect(jsonPath("$.data.title", notNullValue()))
                .andExpect(jsonPath("$.data.authorName", is("shing")))
                .andExpect(jsonPath("$.data.categoryName", notNullValue()));
    }

    @Test
    @DisplayName("GET /api/v1/posts/{id} should return 404 for nonexistent post")
    void getPostDetail_nonexistent_shouldReturn404() throws Exception {
        mockMvc.perform(get(POSTS_URL + "/999999999"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code", is(404)));
    }

    /**
     * The UX walkthrough's P1: a post the gate held for review (status=2) exists in the
     * library, but {@code getPostDetail} answered 404 to everyone - including the author
     * who had just published it. The author must see their own pending post; nobody else
     * may, or the held row's existence leaks.
     */
    @Test
    @DisplayName("Author sees their own pending-review post detail; others and anonymous get 404")
    void getPostDetail_authorSeesOwnPendingPost() throws Exception {
        // Create a post as the seeded author (id=2, token above) and force it into the
        // held state the safety gate produces, so the assertion does not depend on a
        // live LLM or on the mock being bypassed.
        PostCreateRequest request = new PostCreateRequest();
        request.setTitle("Author-scoped pending post");
        request.setContent("```python\ndef get_name(user):\n    return user.profile.name\n```\n");
        request.setCategoryId(2);
        request.setTags(null);

        MvcResult created = mockMvc.perform(post(POSTS_URL)
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andReturn();
        long postId = objectMapper.readTree(created.getResponse().getContentAsString())
                .get("data").get("postId").asLong();

        // Hold it, the way the safety gate does when the LLM is unavailable.
        org.junit.jupiter.api.Assertions.assertTrue(posts.updateStatus(postId, 2));

        // The author (id=2) sees it, with the pending status intact.
        mockMvc.perform(get(POSTS_URL + "/" + postId)
                        .header("Authorization", "Bearer " + authToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                // Jackson writes Long ids as strings; assert the string form rather
                // than narrowing to int (the id is a 64-bit snowflake).
                .andExpect(jsonPath("$.data.id", is(String.valueOf(postId))))
                .andExpect(jsonPath("$.data.status", is(2)))
                .andExpect(jsonPath("$.data.title", is("Author-scoped pending post")))
                .andExpect(jsonPath("$.data.content", containsString("get_name")));

        // A different signed-in user may not: 404, not a hidden page.
        String otherToken = jwtUtil.generateToken(3L, "alice", "USER");
        mockMvc.perform(get(POSTS_URL + "/" + postId)
                        .header("Authorization", "Bearer " + otherToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code", is(404)));

        // Anonymous may not either.
        mockMvc.perform(get(POSTS_URL + "/" + postId))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code", is(404)));
    }

    @Test
    @DisplayName("Author is refused on their own rejected (status=3) post detail")
    void getPostDetail_authorRejectedPost_shouldReturn404() throws Exception {
        PostCreateRequest request = new PostCreateRequest();
        request.setTitle("Author-scoped rejected post");
        request.setContent("A post the review would ultimately reject.");
        request.setCategoryId(2);
        request.setTags(null);

        MvcResult created = mockMvc.perform(post(POSTS_URL)
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andReturn();
        long postId = objectMapper.readTree(created.getResponse().getContentAsString())
                .get("data").get("postId").asLong();

        // Force the rejected state; status=3 stays outside this round's scope.
        org.junit.jupiter.api.Assertions.assertTrue(posts.updateStatus(postId, 3));

        // Even the author gets 404: rejection has no detail page, by contract.
        mockMvc.perform(get(POSTS_URL + "/" + postId)
                        .header("Authorization", "Bearer " + authToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code", is(404)));
    }

    @Test
    @DisplayName("POST /api/v1/posts with valid JWT should create a post")
    void createPost_withValidToken_shouldSucceed() throws Exception {
        PostCreateRequest request = new PostCreateRequest();
        request.setTitle("Integration Test Post");
        request.setContent("This is a post created during integration testing with clean content.");
        request.setCategoryId(2);
        request.setTags(null);

        mockMvc.perform(post(POSTS_URL)
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.message", is("帖子发布成功。")))
                .andExpect(jsonPath("$.data.postId", notNullValue()))
                .andExpect(jsonPath("$.data.status", is(1)));
    }

    @Test
    @DisplayName("POST /api/v1/posts without JWT should return 401")
    void createPost_withoutToken_shouldReturn401() throws Exception {
        PostCreateRequest request = new PostCreateRequest();
        request.setTitle("Unauthorized Post");
        request.setContent("This should not be created.");
        request.setCategoryId(1);
        request.setTags(null);

        mockMvc.perform(post(POSTS_URL)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code", is(401)))
                .andExpect(jsonPath("$.message", containsString("Authentication required")));
    }

    @Test
    @DisplayName("POST /api/v1/posts/{id}/like with valid JWT should increment likes")
    void likePost_withValidToken_shouldSucceed() throws Exception {
        long existingPostId = 3L;

        mockMvc.perform(post(POSTS_URL + "/" + existingPostId + "/like")
                        .header("Authorization", "Bearer " + authToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.message", is("点赞成功。")))
                .andExpect(jsonPath("$.data.postId", is(Long.toString(existingPostId))))
                .andExpect(jsonPath("$.data.currentLikes", notNullValue()));
    }

    @Test
    @DisplayName("POST /api/v1/posts/{id}/like without JWT should return 401")
    void likePost_withoutToken_shouldReturn401() throws Exception {
        long existingPostId = 3L;

        mockMvc.perform(post(POSTS_URL + "/" + existingPostId + "/like"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code", is(401)))
                .andExpect(jsonPath("$.message", containsString("Authentication required")));
    }

    @Test
    @DisplayName("GET /api/v1/channels should return all 7 channels with slugs")
    void getAllChannels_shouldReturnAllChannels() throws Exception {
        mockMvc.perform(get(CHANNELS_URL))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data", hasSize(7)))
                .andExpect(jsonPath("$.data[0].slug", is("announcements")))
                .andExpect(jsonPath("$.data[1].slug", is("prompts")))
                .andExpect(jsonPath("$.data[2].slug", is("showcase")))
                .andExpect(jsonPath("$.data[3].slug", is("agents")))
                .andExpect(jsonPath("$.data[4].slug", is("vibe-coding")))
                .andExpect(jsonPath("$.data[5].slug", is("debug")))
                .andExpect(jsonPath("$.data[6].slug", is("resources")));
    }

    @Test
    @DisplayName("GET /api/v1/posts?channelSlug=prompts should filter by channel slug")
    void getPosts_byChannelSlug_shouldReturnFilteredList() throws Exception {
        mockMvc.perform(get(POSTS_URL)
                        .param("channelSlug", "prompts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data.list", notNullValue()))
                .andExpect(jsonPath("$.data.list[*].postType", everyItem(is("prompt"))));
    }

    @Test
    @DisplayName("GET /api/v1/posts?channelSlug=prompts&type=prompt should return only prompt templates")
    void getPosts_promptsChannelWithPromptType_shouldReturnOnlyPrompts() throws Exception {
        mockMvc.perform(get(POSTS_URL)
                        .param("channelSlug", "prompts")
                        .param("type", "prompt")
                        .param("size", "20"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data.list[*].postType", everyItem(is("prompt"))));
    }

    @Test
    @DisplayName("PUT /api/v1/posts/{id} should reject moving a post to announcements for a regular user")
    void updatePost_regularUserMovingToAnnouncements_shouldReturn400() throws Exception {
        MvcResult createResult = mockMvc.perform(post(POSTS_URL)
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(createCleanPostRequest("Announcement Guard Post"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andReturn();
        String postId = objectMapper.readTree(createResult.getResponse().getContentAsString())
                .path("data").path("postId").asText();

        PostUpdateRequest updateRequest = new PostUpdateRequest();
        updateRequest.setTitle("Announcement Guard Post");
        updateRequest.setContent("Still clean content.");
        updateRequest.setCategoryId(1);

        mockMvc.perform(put(POSTS_URL + "/" + postId)
                        .header("Authorization", "Bearer " + authToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(updateRequest)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code", is(403)))
                .andExpect(jsonPath("$.message", containsString("Only admins can post in the announcements channel.")));
    }

    @Test
    @DisplayName("POST /api/v1/posts should reject titles longer than 150 characters")
    void createPost_titleTooLong_shouldReturn400() throws Exception {
        PostCreateRequest request = createCleanPostRequest("T".repeat(151));

        mockMvc.perform(post(POSTS_URL)
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code", is(400)))
                .andExpect(jsonPath("$.message", containsString("Title must not exceed 150 characters")));
    }

    @Test
    @DisplayName("GET /api/v1/channels/stats should return a post count for every active channel")
    void getChannelStats_shouldReturnCounts() throws Exception {
        mockMvc.perform(get(CHANNELS_URL + "/stats"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data", hasSize(7)))
                .andExpect(jsonPath("$.data[0].slug", is("announcements")))
                .andExpect(jsonPath("$.data[0].postCount", notNullValue()));
    }

    @Test
    @DisplayName("GET /api/v1/posts?channelSlug=nonexistent should return empty result")
    void getPosts_byNonexistentChannelSlug_shouldReturnEmpty() throws Exception {
        mockMvc.perform(get(POSTS_URL)
                        .param("channelSlug", "nonexistent"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data.list", is(empty())));
    }

    @Test
    @DisplayName("POST /api/v1/posts/{id}/fork should clone a prompt template")
    void forkPrompt_withValidToken_shouldSucceed() throws Exception {
        mockMvc.perform(post(POSTS_URL + "/100/fork")
                        .header("Authorization", "Bearer " + authToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data.postId", notNullValue()))
                .andExpect(jsonPath("$.data.forkedFromId", is("100")));
    }

    @Test
    @DisplayName("POST /api/v1/posts/{id}/fork without JWT should return 401")
    void forkPrompt_withoutToken_shouldReturn401() throws Exception {
        mockMvc.perform(post(POSTS_URL + "/100/fork"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code", is(401)));
    }

    @Test
    @DisplayName("GET /api/v1/posts/{id}/versions should return version history")
    void getPromptVersions_shouldReturnHistory() throws Exception {
        mockMvc.perform(get(POSTS_URL + "/100/versions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data", hasSize(greaterThanOrEqualTo(3))))
                .andExpect(jsonPath("$.data[0].version", notNullValue()))
                .andExpect(jsonPath("$.data[0].changeNote", notNullValue()));
    }

    @Test
    @DisplayName("PUT /api/v1/posts/{id} on a prompt template should append a version")
    void updatePromptTemplate_shouldAppendVersion() throws Exception {
        PostCreateRequest createRequest = new PostCreateRequest();
        createRequest.setTitle("Versioned Controller Prompt");
        createRequest.setContent("Create a versioned controller from this prompt.");
        createRequest.setCategoryId(2);
        createRequest.setPostType("prompt");
        createRequest.setPromptMetadata("{\"role\":\"architect\",\"recommendedModel\":\"gpt-4o\",\"temperature\":0.5,\"variables\":[]}");

        MvcResult createResult = mockMvc.perform(post(POSTS_URL)
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(createRequest)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andReturn();
        String postId = objectMapper.readTree(createResult.getResponse().getContentAsString())
                .path("data").path("postId").asText();

        PostUpdateRequest updateRequest = new PostUpdateRequest();
        updateRequest.setTitle("Versioned Controller Prompt v2");
        updateRequest.setContent("Updated controller prompt body.");
        updateRequest.setChangeNote("Tighten instructions");

        mockMvc.perform(put(POSTS_URL + "/" + postId)
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updateRequest)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)));

        mockMvc.perform(get(POSTS_URL + "/" + postId + "/versions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data", hasSize(2)))
                .andExpect(jsonPath("$.data[0].version", is(2)));
    }

    @Test
    @DisplayName("POST /api/v1/posts/{id}/versions/{version}/restore should roll back content")
    void restorePromptVersion_shouldRollBackContent() throws Exception {
        mockMvc.perform(post(POSTS_URL + "/101/versions/1/restore")
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)));
    }

    @Test
    @DisplayName("DELETE /api/v1/posts/{id} should remove the author's own post")
    void deletePost_ownPost_shouldSucceed() throws Exception {
        PostCreateRequest request = new PostCreateRequest();
        request.setTitle("Deletable Integration Post");
        request.setContent("This post is created only to be deleted by its author.");
        request.setCategoryId(2);
        request.setTags(null);

        MvcResult createResult = mockMvc.perform(post(POSTS_URL)
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andReturn();
        String postId = objectMapper.readTree(createResult.getResponse().getContentAsString())
                .path("data").path("postId").asText();

        mockMvc.perform(delete(POSTS_URL + "/" + postId)
                        .header("Authorization", "Bearer " + authToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)));

        mockMvc.perform(get(POSTS_URL + "/" + postId))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code", is(404)));
    }

    @Test
    @DisplayName("DELETE /api/v1/posts/{id} should reject a non-author")
    void deletePost_otherUsersPost_shouldReturn403() throws Exception {
        String otherUserToken = jwtUtil.generateToken(3L, "alice", "USER");

        mockMvc.perform(delete(POSTS_URL + "/1")
                        .header("Authorization", "Bearer " + otherUserToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code", is(403)))
                .andExpect(jsonPath("$.message", containsString("author")));
    }

    @Test
    @DisplayName("GET /api/v1/admin/dashboard should expose admin statistics")
    void getAdminDashboard_shouldReturnStats() throws Exception {
        String adminToken = jwtUtil.generateToken(1L, "admin", "ADMIN");

        mockMvc.perform(get("/api/v1/admin/dashboard")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data.totalPosts", notNullValue()))
                .andExpect(jsonPath("$.data.pendingAudits", notNullValue()))
                .andExpect(jsonPath("$.data.todayPosts", notNullValue()));
    }

    @Test
    @DisplayName("GET /api/v1/admin/dashboard should reject non-admin users")
    void getAdminDashboard_nonAdmin_shouldReturn403() throws Exception {
        mockMvc.perform(get("/api/v1/admin/dashboard")
                        .header("Authorization", "Bearer " + authToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code", is(403)));
    }

    @Test
    @DisplayName("POST /api/v1/admin/search/reindex reports what ES confirmed, not what MySQL held")
    void reindexSearch_admin_shouldReturnCounts() throws Exception {
        String adminToken = jwtUtil.generateToken(1L, "admin", "ADMIN");

        MvcResult result = mockMvc.perform(post("/api/v1/admin/search/reindex")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data.reindexed", notNullValue()))
                .andExpect(jsonPath("$.data.requested", notNullValue()))
                .andExpect(jsonPath("$.data.failed", notNullValue()))
                .andExpect(jsonPath("$.data.complete", notNullValue()))
                .andExpect(jsonPath("$.data.esAvailable", notNullValue()))
                .andReturn();

        // No Elasticsearch on the H2 test context, so the honest answer is "nothing was indexed,
        // everything that was asked for failed". Reading the row count back as a success number is
        // the bug this assertion pins: it is what let a restore claim a warm index over an empty one.
        var data = objectMapper.readTree(result.getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8))
                .path("data");
        int reindexed = data.path("reindexed").asInt();
        int requested = data.path("requested").asInt();
        int failed = data.path("failed").asInt();

        assertEquals(requested, reindexed + failed, "requested must split into indexed plus failed");
        assertFalse(data.path("complete").asBoolean() && failed > 0,
                "complete() cannot be true while documents went unaccounted for");
        if (!data.path("esAvailable").asBoolean()) {
            assertEquals(0, reindexed, "with ES unavailable nothing may be reported as indexed");
            assertEquals(requested, failed);
        }
    }

    @Test
    @DisplayName("POST /api/v1/admin/search/reindex should reject non-admin users")
    void reindexSearch_nonAdmin_shouldReturn403() throws Exception {
        mockMvc.perform(post("/api/v1/admin/search/reindex")
                        .header("Authorization", "Bearer " + authToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code", is(403)));
    }

    @Test
    @DisplayName("Pin/unpin requires ADMIN; a regular user gets 403")
    void pinPost_requiresAdminRole() throws Exception {
        String adminToken = jwtUtil.generateToken(1L, "admin", "ADMIN");

        MvcResult createResult = mockMvc.perform(post(POSTS_URL)
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(createCleanPostRequest("Pinnable Post"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andReturn();
        String postId = objectMapper.readTree(createResult.getResponse().getContentAsString())
                .path("data").path("postId").asText();

        mockMvc.perform(post(POSTS_URL + "/" + postId + "/pin")
                        .header("Authorization", "Bearer " + authToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code", is(403)));

        mockMvc.perform(post(POSTS_URL + "/" + postId + "/pin")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)));
    }

    @Test
    @DisplayName("Pending-audit posts are hidden from detail and user post list")
    void pendingAuditPost_shouldBeHidden() throws Exception {
        PostCreateRequest request = new PostCreateRequest();
        request.setTitle("Hidden Pending Post " + System.currentTimeMillis());
        request.setContent("该内容包含赌博关键词，应进入审核队列。");
        request.setCategoryId(2);

        MvcResult createResult = mockMvc.perform(post(POSTS_URL)
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data.status", is(2)))
                .andReturn();
        String postId = objectMapper.readTree(createResult.getResponse().getContentAsString())
                .path("data").path("postId").asText();

        mockMvc.perform(get(POSTS_URL + "/" + postId))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code", is(404)));

        mockMvc.perform(get(POSTS_URL).param("userId", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.list[?(@.title == '" + request.getTitle() + "')]")
                        .doesNotExist());
    }

    @Test
    @DisplayName("DELETE /api/v1/posts/{id} should allow an admin to delete another user's post")
    void deletePost_admin_shouldSucceed() throws Exception {
        String adminToken = jwtUtil.generateToken(1L, "admin", "ADMIN");
        MvcResult createResult = mockMvc.perform(post(POSTS_URL)
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(createCleanPostRequest("Admin Deletable Post"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andReturn();
        String postId = objectMapper.readTree(createResult.getResponse().getContentAsString())
                .path("data").path("postId").asText();

        mockMvc.perform(delete(POSTS_URL + "/" + postId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)));

        mockMvc.perform(get(POSTS_URL + "/" + postId))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code", is(404)));
    }

    @Test
    @DisplayName("GET /api/v1/posts?tagId should return only the posts carrying that tag")
    void getPosts_byTagId_shouldReturnOnlyThatTagsPosts() throws Exception {
        // Seed tag 4 (RAG) belongs to post 1 only; tag 5 (Fine-tuning) belongs to post 2.
        mockMvc.perform(get(POSTS_URL)
                        .param("tagId", "4"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data.list[*].id", containsInAnyOrder("1")))
                .andExpect(jsonPath("$.data.total", is("1")));

        mockMvc.perform(get(POSTS_URL)
                        .param("tagId", "5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.list[*].id", containsInAnyOrder("2")))
                .andExpect(jsonPath("$.data.total", is("1")));
    }

    @Test
    @DisplayName("GET /api/v1/posts?tagId&categoryId combines the tag scope with other filters")
    void getPosts_byTagIdAndCategory_shouldCombine() throws Exception {
        // Tag 2 (Claude) is on posts 1, 3 and 101; category 2 holds 100, 101 and 102.
        // The intersection is post 101 only — neither predicate alone yields this set.
        mockMvc.perform(get(POSTS_URL)
                        .param("tagId", "2")
                        .param("categoryId", "2")
                        .param("size", "20"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data.list[*].id", containsInAnyOrder("101")))
                .andExpect(jsonPath("$.data.total", is("1")))
                .andExpect(jsonPath("$.data.list[*].categoryId", everyItem(is(2))));
    }

    @Test
    @DisplayName("A tag with no active posts (or an unknown tag) answers an empty page, not an error")
    void getPosts_byTagWithNoActivePosts_shouldReturnEmptyPage() throws Exception {
        // Tag 3 is only on post 5, which sits in the audit queue.
        mockMvc.perform(get(POSTS_URL)
                        .param("tagId", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data.list", is(empty())))
                .andExpect(jsonPath("$.data.total", is("0")));

        mockMvc.perform(get(POSTS_URL)
                        .param("tagId", "999999"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data.list", is(empty())))
                .andExpect(jsonPath("$.data.total", is("0")));
    }

    @Test
    @DisplayName("GET /api/v1/posts without tagId keeps the unfiltered active listing")
    void getPosts_withoutTagId_shouldBeUnchanged() throws Exception {
        // The seed holds exactly 7 active posts; the pending one stays hidden. A
        // tag join that leaked into the default query would change this count.
        mockMvc.perform(get(POSTS_URL)
                        .param("size", "20"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andExpect(jsonPath("$.data.list", hasSize(7)))
                .andExpect(jsonPath("$.data.total", is("7")));
    }

    @Test
    @DisplayName("POST /api/v1/posts with tags persists them and the detail reads the names back")
    void createPost_withTags_shouldPersistAndReadBack() throws Exception {
        PostCreateRequest request = createCleanPostRequest("Post created with tags");
        request.setTags(java.util.List.of(1, 6));

        MvcResult created = mockMvc.perform(post(POSTS_URL)
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andReturn();
        String postId = objectMapper.readTree(created.getResponse().getContentAsString())
                .path("data").path("postId").asText();

        mockMvc.perform(get(POSTS_URL + "/" + postId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.tags", hasItems("GPT-4", "Agents")));

        mockMvc.perform(get("/api/v1/tags/post").param("postId", postId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[*].name", hasItems("GPT-4", "Agents")));
    }

    private PostCreateRequest createCleanPostRequest(String title) {
        PostCreateRequest request = new PostCreateRequest();
        request.setTitle(title);
        request.setContent("Clean content for permission integration tests.");
        request.setCategoryId(2);
        request.setTags(null);
        return request;
    }
}
