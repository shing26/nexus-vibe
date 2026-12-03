package com.nexus.campus.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexus.campus.agent.AiReviewLog;
import com.nexus.campus.entity.VibePost;
import com.nexus.campus.repository.AiReviewLogRepository;
import com.nexus.campus.repository.VibePostRepository;
import com.nexus.campus.util.JwtUtil;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The admin's rejection reason used to be discarded; the author only ever saw the
 * safety classifier's label. This test pins the contract in
 * {@code docs/plans/nexus-reject-reason-20261203.md} (AC1-AC8, AC10): the reason,
 * time and operator are stored, the owner sees the stored reason first, the
 * safety classification remains the fallback, approve clears the columns, and no
 * public or non-owner surface carries the text.
 *
 * <p>Fixture: seeded post 5 is a pending post owned by user 3, which makes it the
 * row the admin page would audit.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@Sql({"/data.sql", "/test-users.sql"})
class AdminAuditReasonIntegrationTest {

    private static final String AUDIT_URL = "/api/v1/admin/audit";
    private static final String COMPAT_REJECT_URL = "/api/v1/admin/audit/posts/{id}/reject";
    private static final String POSTS_URL = "/api/v1/posts";

    private static final long ADMIN_ID = 1L;
    private static final long OWNER_ID = 3L;
    private static final long OTHER_USER_ID = 2L;
    private static final long PENDING_POST_ID = 5L;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JwtUtil jwtUtil;

    @Autowired
    private VibePostRepository postRepository;

    @Autowired
    private AiReviewLogRepository reviewLogRepository;

    // ---------------------------------------------------------------- AC1

    @Test
    @DisplayName("AC1: the primary endpoint stores the trimmed reason, time and operator")
    void rejectWithReason_storesReasonTimestampAndOperator() throws Exception {
        rejectWithReason(PENDING_POST_ID, "  含未标注的广告链接  ");

        VibePost stored = storedPost(PENDING_POST_ID);
        assertThat(stored.getStatus()).isEqualTo(3);
        assertThat(stored.getRejectReason()).isEqualTo("含未标注的广告链接");
        assertThat(stored.getRejectedAt()).isNotNull();
        assertThat(stored.getRejectedBy()).isEqualTo(ADMIN_ID);
    }

    // ---------------------------------------------------------------- AC2 / AC4 / AC10

    @Test
    @DisplayName("AC2 + AC4 + AC10: the owner sees the stored reason; nobody else can")
    void ownerSeesTheStoredReason_publicAndOtherReadersDoNot() throws Exception {
        rejectWithReason(PENDING_POST_ID, "Please add a source link.");

        JsonNode owner = data(get(POSTS_URL)
                .param("userId", String.valueOf(OWNER_ID))
                .param("size", "20")
                .header("Authorization", bearer(OWNER_ID)));
        assertThat(reasonOf(owner, PENDING_POST_ID)).isEqualTo("Please add a source link.");

        JsonNode otherUser = data(get(POSTS_URL)
                .param("userId", String.valueOf(OWNER_ID))
                .param("size", "20")
                .header("Authorization", bearer(OTHER_USER_ID)));
        assertThat(ids(otherUser)).doesNotContain(PENDING_POST_ID);
        assertEveryRowHasNullReason(otherUser);

        JsonNode feed = data(get(POSTS_URL).param("size", "50"));
        assertThat(ids(feed)).doesNotContain(PENDING_POST_ID);
        assertEveryRowHasNullReason(feed);
    }

    @Test
    @DisplayName("AC10: an active row that still carries a stored reason does not serialise it")
    void publicFeed_neverSerialisesAStoredReasonOnAnActiveRow() throws Exception {
        // Simulates a row the columns were not cleared on (or a manual DB edit). The DTO
        // must not carry the text just because the entity has it: the entity field is
        // named rejectReason, not rejectionReason, and only the owner view maps it.
        long activeId = 301L;
        VibePost active = new VibePost();
        active.setId(activeId);
        active.setUserId(OWNER_ID);
        active.setCategoryId(4);
        active.setTitle("Active post with a stale rejection column");
        active.setContent("Public feed read for the reject-reason leak test.");
        active.setSummary("Public feed read.");
        active.setViewCount(0);
        active.setLikeCount(0);
        active.setCommentCount(0);
        active.setStatus(1);
        active.setIsPinned(0);
        active.setRejectReason("must never reach the feed");
        active.setRejectedAt(LocalDateTime.now());
        active.setRejectedBy(ADMIN_ID);
        postRepository.insert(active);

        JsonNode feed = data(get(POSTS_URL).param("size", "50"));
        JsonNode row = rowOf(feed, activeId);
        assertThat(row).as("the active row is in the public feed").isNotNull();
        assertThat(row.has("rejectionReason")).isTrue();
        assertThat(row.get("rejectionReason").isNull()).isTrue();
    }

    // ---------------------------------------------------------------- AC3 / AC8

    @Test
    @DisplayName("AC3 + AC8: a body-less compatibility reject stores null and falls back")
    void compatRejectWithoutABody_storesNullAndFallsBackToTheSafetyClass() throws Exception {
        insertSafetyLog(PENDING_POST_ID, "spam detected in generated content");

        mockMvc.perform(post(COMPAT_REJECT_URL, PENDING_POST_ID)
                        .header("Authorization", adminBearer()))
                .andExpect(status().isOk());

        VibePost stored = storedPost(PENDING_POST_ID);
        assertThat(stored.getStatus()).isEqualTo(3);
        assertThat(stored.getRejectReason()).isNull();
        assertThat(stored.getRejectedAt()).isNotNull();
        assertThat(stored.getRejectedBy()).isEqualTo(ADMIN_ID);

        JsonNode owner = data(get(POSTS_URL)
                .param("userId", String.valueOf(OWNER_ID))
                .param("size", "20")
                .header("Authorization", bearer(OWNER_ID)));
        assertThat(reasonOf(owner, PENDING_POST_ID)).isEqualTo("Spam");
    }

    // ---------------------------------------------------------------- AC6

    @Test
    @DisplayName("AC6: a blank or missing reason is 400 and leaves the post untouched")
    void blankReason_is400AndDoesNotChangeThePost() throws Exception {
        String[] bodies = {
                "{\"action\":\"REJECTED\",\"reason\":\"\"}",
                "{\"action\":\"REJECTED\",\"reason\":\"   \"}",
                "{\"action\":\"REJECTED\"}"
        };
        for (String body : bodies) {
            mockMvc.perform(post(AUDIT_URL + "/" + PENDING_POST_ID)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body)
                            .header("Authorization", adminBearer()))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value(400));
        }

        VibePost stored = storedPost(PENDING_POST_ID);
        assertThat(stored.getStatus()).isEqualTo(2);
        assertThat(stored.getRejectReason()).isNull();
        assertThat(stored.getRejectedAt()).isNull();
        assertThat(stored.getRejectedBy()).isNull();
    }

    // ---------------------------------------------------------------- AC5 / AC7

    @Test
    @DisplayName("AC7: approve clears all three columns, and a new reject does not inherit")
    void approveClearsTheRejection_andANewRejectStartsFresh() throws Exception {
        rejectWithReason(PENDING_POST_ID, "First reason");
        assertThat(storedPost(PENDING_POST_ID).getRejectReason()).isEqualTo("First reason");

        mockMvc.perform(post(AUDIT_URL + "/" + PENDING_POST_ID)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"APPROVED\"}")
                        .header("Authorization", adminBearer()))
                .andExpect(status().isOk());

        VibePost approved = storedPost(PENDING_POST_ID);
        assertThat(approved.getStatus()).isEqualTo(1);
        assertThat(approved.getRejectReason()).isNull();
        assertThat(approved.getRejectedAt()).isNull();
        assertThat(approved.getRejectedBy()).isNull();

        // AC5: an active row carries no reason even in the owner's own view.
        JsonNode owner = data(get(POSTS_URL)
                .param("userId", String.valueOf(OWNER_ID))
                .param("size", "20")
                .header("Authorization", bearer(OWNER_ID)));
        assertThat(reasonOf(owner, PENDING_POST_ID)).isNull();

        rejectWithReason(PENDING_POST_ID, "Second reason");
        VibePost rejectedAgain = storedPost(PENDING_POST_ID);
        assertThat(rejectedAgain.getRejectReason()).isEqualTo("Second reason");
        assertThat(rejectedAgain.getRejectedBy()).isEqualTo(ADMIN_ID);
    }

    @Test
    @DisplayName("AC7: a later body-less compatibility reject clears an earlier stored reason")
    void compatRejectWithoutABody_clearsAPreviousReason() throws Exception {
        rejectWithReason(PENDING_POST_ID, "This must not survive");
        assertThat(storedPost(PENDING_POST_ID).getRejectReason()).isEqualTo("This must not survive");

        mockMvc.perform(post(COMPAT_REJECT_URL, PENDING_POST_ID)
                        .header("Authorization", adminBearer()))
                .andExpect(status().isOk());

        VibePost stored = storedPost(PENDING_POST_ID);
        assertThat(stored.getRejectReason()).isNull();
        assertThat(stored.getRejectedAt()).isNotNull();
    }

    // ---------------------------------------------------------------- helpers

    private void rejectWithReason(long postId, String reason) throws Exception {
        mockMvc.perform(post(AUDIT_URL + "/" + postId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                java.util.Map.of("action", "REJECTED", "reason", reason)))
                        .header("Authorization", adminBearer()))
                .andExpect(status().isOk());
    }

    private VibePost storedPost(long postId) {
        return postRepository.findById(postId).orElseThrow();
    }

    private void insertSafetyLog(long postId, String resultJson) {
        AiReviewLog log = new AiReviewLog();
        log.setPostId(postId);
        log.setReviewer("safety-check-agent");
        log.setResultJson(resultJson);
        log.setSeverity("high");
        log.setIsApproved(0);
        reviewLogRepository.insert(log);
    }

    private String adminBearer() {
        return "Bearer " + jwtUtil.generateToken(ADMIN_ID, "admin", "ADMIN");
    }

    private String bearer(long userId) {
        return "Bearer " + jwtUtil.generateToken(userId, "user" + userId, "USER");
    }

    private JsonNode data(MockHttpServletRequestBuilder request) throws Exception {
        MvcResult result = mockMvc.perform(request)
                .andExpect(status().isOk())
                .andReturn();
        JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
        assertThat(body.get("code").asInt()).as("envelope code: %s", body).isEqualTo(200);
        return body.get("data");
    }

    private List<Long> ids(JsonNode data) {
        List<Long> ids = new ArrayList<>();
        data.get("list").forEach(row -> ids.add(Long.parseLong(row.get("id").asText())));
        return ids;
    }

    private String reasonOf(JsonNode data, long postId) {
        JsonNode row = rowOf(data, postId);
        assertThat(row).as("post %s is in the listing", postId).isNotNull();
        assertThat(row.has("rejectionReason"))
                .as("the nullable field is declared on every row")
                .isTrue();
        JsonNode reason = row.get("rejectionReason");
        return reason.isNull() ? null : reason.asText();
    }

    private JsonNode rowOf(JsonNode data, long postId) {
        for (JsonNode row : data.get("list")) {
            if (Long.parseLong(row.get("id").asText()) == postId) {
                return row;
            }
        }
        return null;
    }

    private void assertEveryRowHasNullReason(JsonNode data) {
        for (JsonNode row : data.get("list")) {
            assertThat(row.has("rejectionReason"))
                    .as("row %s declares rejectionReason", row.get("id").asText())
                    .isTrue();
            assertThat(row.get("rejectionReason").isNull())
                    .as("row %s leaks no rejection reason", row.get("id").asText())
                    .isTrue();
        }
    }
}
