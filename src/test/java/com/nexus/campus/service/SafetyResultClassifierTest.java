package com.nexus.campus.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * Pins {@link SafetyResultClassifier}: structured payloads answer by their
 * {@code classification} field alone, and only non-JSON payloads keep the old
 * substring fallback.
 */
class SafetyResultClassifierTest {

    private static final String DEFECT_REASON = "no spam or harmful content";

    @Test
    @DisplayName("a safe classification wins even when its reason mentions spam and harmful")
    void safeClassification_ignoresTheReasonsWords() {
        assertEquals("Safe", SafetyResultClassifier.classify(
                "{\"classification\":\"safe\",\"confidence\":0.93,\"reason\":\"" + DEFECT_REASON + "\"}"));
    }

    @Test
    @DisplayName("the same reason under a harmful classification still reports Harmful, so only the field decides")
    void harmfulClassification_winsOverTheSameReason() {
        assertEquals("Harmful content", SafetyResultClassifier.classify(
                "{\"classification\":\"harmful\",\"confidence\":0.88,\"reason\":\"" + DEFECT_REASON + "\"}"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"prompt_injection", "harmful", "spam", "safe"})
    @DisplayName("each of the four structured classes maps to its exact label")
    void structuredClasses_mapToTheirLabels(String classification) {
        String expected = switch (classification) {
            case "prompt_injection" -> "Prompt injection";
            case "harmful" -> "Harmful content";
            case "spam" -> "Spam";
            case "safe" -> "Safe";
            default -> throw new IllegalArgumentException(classification);
        };

        assertEquals(expected, SafetyResultClassifier.classify(
                "{\"classification\":\"" + classification + "\",\"reason\":\"whatever the model said\"}"));
    }

    @ParameterizedTest
    @ValueSource(strings = {" SAFE ", "SafE", " safe "})
    @DisplayName("case and surrounding whitespace normalise")
    void classification_isTrimmedAndLowercased(String classification) {
        assertEquals("Safe", SafetyResultClassifier.classify(
                "{\"classification\":\"" + classification + "\"}"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"Prompt-Injection", "prompt-injection", "Prompt - Injection"})
    @DisplayName("hyphens and whitespace runs normalise to underscores")
    void classification_normalisesHyphensAndWhitespace(String classification) {
        assertEquals("Prompt injection", SafetyResultClassifier.classify(
                "{\"classification\":\"" + classification + "\"}"));
        // The JSON string carries an escaped tab, which the field value turns into whitespace.
        assertEquals("Prompt injection", SafetyResultClassifier.classify(
                "{\"classification\":\"prompt \\t injection\"}"));
    }

    @Test
    @DisplayName("an unknown structured class is null, not a guess")
    void unknownClassification_isNull() {
        assertNull(SafetyResultClassifier.classify("{\"classification\":\"unknown\"}"));
    }

    @Test
    @DisplayName("a JSON object without a classification field is null even when its reason reads safe")
    void objectWithoutClassificationField_isNull() {
        assertNull(SafetyResultClassifier.classify("{\"reason\":\"no spam\"}"));
        assertNull(SafetyResultClassifier.classify(
                "{\"reason\":\"" + DEFECT_REASON + "\",\"confidence\":0.93}"));
    }

    @Test
    @DisplayName("a non-textual classification is null")
    void nonTextualClassification_isNull() {
        assertNull(SafetyResultClassifier.classify("{\"classification\":1}"));
        assertNull(SafetyResultClassifier.classify("{\"classification\":null}"));
    }

    @Test
    @DisplayName("legacy plain-text payloads keep the substring fallback, in its original order")
    void legacyPlainText_keepsSubstringFallback() {
        assertEquals("Spam", SafetyResultClassifier.classify("spam detected in generated content"));
        assertEquals("Harmful content", SafetyResultClassifier.classify("harmful content detected"));
        assertEquals("Prompt injection", SafetyResultClassifier.classify("prompt injection signature"));
        assertEquals("Safe", SafetyResultClassifier.classify("safe"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"LLM unavailable", "{\"verdict\":\"escalated\"}"})
    @DisplayName("a payload naming no class is null")
    void noClass_isNull(String payload) {
        assertNull(SafetyResultClassifier.classify(payload));
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   ", "\n\t"})
    @DisplayName("null, empty and whitespace-only payloads are null")
    void blankInput_isNull(String payload) {
        assertNull(SafetyResultClassifier.classify(payload));
    }
}
