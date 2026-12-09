package com.nexus.campus.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexus.campus.util.JwtUtil;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Pinning is an admin toggle on the existing endpoint; this is the wire proof
 * the SPA needs: a pinned row's list entry says so, and an ordinary row does
 * not.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@Sql({"/data.sql", "/test-users.sql"})
class PinnedPostIntegrationTest {

    private static final String POSTS_URL = "/api/v1/posts";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JwtUtil jwtUtil;

    @Test
    @DisplayName("A pinned post is returned with isPinned = 1 while other rows stay at 0")
    void pinPost_shouldSurfaceIsPinnedInTheList() throws Exception {
        String adminToken = jwtUtil.generateToken(1L, "admin", "ADMIN");

        mockMvc.perform(post(POSTS_URL + "/1/pin")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)));

        MvcResult result = mockMvc.perform(get(POSTS_URL).param("size", "20"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code", is(200)))
                .andReturn();

        JsonNode list = objectMapper.readTree(result.getResponse().getContentAsString())
                .path("data").path("list");

        JsonNode pinned = findById(list, "1");
        assertThat(pinned).as("post 1 is in the list").isNotNull();
        assertThat(pinned.path("isPinned").asInt()).isEqualTo(1);

        JsonNode unpinned = findById(list, "2");
        assertThat(unpinned).as("post 2 is in the list").isNotNull();
        assertThat(unpinned.hasNonNull("isPinned") ? unpinned.path("isPinned").asInt() : 0)
                .isEqualTo(0);
    }

    private JsonNode findById(JsonNode list, String id) {
        for (JsonNode row : list) {
            if (id.equals(row.path("id").asText())) {
                return row;
            }
        }
        return null;
    }
}
