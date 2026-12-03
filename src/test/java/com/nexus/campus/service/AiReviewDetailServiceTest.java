package com.nexus.campus.service;

import com.nexus.campus.agent.AiReviewLog;
import com.nexus.campus.dto.AiReviewDetail;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * NV-3 read half: the provenance block is optional. A row written before it
 * existed must read as "not recorded", never as a fabricated model, version or
 * attempt count, and malformed payloads must not throw.
 */
class AiReviewDetailServiceTest {

    private final AiReviewDetailService service = new AiReviewDetailService();

    @Test
    @DisplayName("reads model, version, attempts, evidence and rejected count from result_json.provenance")
    void readsProvenance() {
        AiReviewDetail detail = service.toDetail(log("{\"score\":8,\"severity\":\"low\","
                + "\"provenance\":{\"model\":\"claude-x\",\"promptVersion\":\"prompt-v42\","
                + "\"attempts\":2,\"evidence\":[{\"quote\":\"int x = 1;\","
                + "\"startLine\":3,\"endLine\":4}],\"evidenceRejected\":2}}"));

        assertEquals("claude-x", detail.getModel());
        assertEquals("prompt-v42", detail.getPromptVersion());
        assertEquals(2, detail.getAttempts().intValue());
        assertEquals(2, detail.getEvidenceRejected().intValue());
        assertEquals(1, detail.getEvidence().size());
        AiReviewDetail.Evidence evidence = detail.getEvidence().get(0);
        assertEquals("int x = 1;", evidence.quote());
        assertEquals(3, evidence.startLine().intValue());
        assertEquals(4, evidence.endLine().intValue());
    }

    @Test
    @DisplayName("an old row without provenance returns null fields and an empty evidence list")
    void legacyRowHasNoProvenance() {
        AiReviewDetail detail = service.toDetail(log("{\"score\":8,\"severity\":\"low\"}"));

        assertNull(detail.getModel());
        assertNull(detail.getPromptVersion());
        assertNull(detail.getAttempts());
        assertNull(detail.getEvidenceRejected());
        assertTrue(detail.getEvidence().isEmpty());
    }

    @Test
    @DisplayName("malformed JSON does not throw and reports no provenance")
    void malformedJsonHasNoProvenance() {
        AiReviewDetail detail = service.toDetail(log("not-json"));

        assertNull(detail.getModel());
        assertNull(detail.getPromptVersion());
        assertNull(detail.getAttempts());
        assertNull(detail.getEvidenceRejected());
        assertTrue(detail.getEvidence().isEmpty());
    }

    @Test
    @DisplayName("wrongly typed provenance fields are ignored rather than coerced")
    void wrongTypesAreIgnored() {
        AiReviewDetail detail = service.toDetail(log("{\"provenance\":{"
                + "\"model\":123,\"promptVersion\":true,\"attempts\":\"two\","
                + "\"evidence\":\"not-an-array\",\"evidenceRejected\":false}}"));

        assertNull(detail.getModel());
        assertNull(detail.getPromptVersion());
        assertNull(detail.getAttempts());
        assertNull(detail.getEvidenceRejected());
        assertTrue(detail.getEvidence().isEmpty());
    }

    @Test
    @DisplayName("evidence without line numbers keeps them null instead of inventing zero")
    void evidenceWithoutLinesKeepsNulls() {
        AiReviewDetail detail = service.toDetail(log("{\"provenance\":{"
                + "\"evidence\":[{\"quote\":\"verbatim\"}]}}"));

        assertEquals(1, detail.getEvidence().size());
        assertNull(detail.getEvidence().get(0).startLine());
        assertNull(detail.getEvidence().get(0).endLine());
    }

    private static AiReviewLog log(String resultJson) {
        AiReviewLog log = new AiReviewLog();
        log.setPostId(42L);
        log.setReviewer("ai-service");
        log.setResultJson(resultJson);
        log.setSeverity("low");
        log.setIsApproved(1);
        return log;
    }
}
