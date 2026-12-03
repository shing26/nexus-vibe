package com.nexus.campus.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.Locale;

/**
 * Turns a stored safety review log's {@code result_json} into the label the UI shows.
 *
 * <p>Current rows are a JSON object written by the safety classifier
 * ({@code classification}, {@code confidence}, {@code reason}). Only the
 * {@code classification} field decides the label there: a reason such as
 * "no spam or harmful content" describes a safe verdict and must not be read as a
 * {@code harmful} hit. Older rows were plain text, so those (and anything that does
 * not parse to a JSON object) keep the previous substring fallback, in its original
 * precedence order.</p>
 */
public final class SafetyResultClassifier {

    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();

    private SafetyResultClassifier() {
    }

    /**
     * Classifies one stored result payload.
     *
     * @return {@code "Prompt injection"}, {@code "Harmful content"}, {@code "Spam"} or
     * {@code "Safe"}, or {@code null} when the payload names no class
     */
    public static String classify(String resultJson) {
        if (resultJson == null || resultJson.isBlank()) {
            return null;
        }
        String trimmed = resultJson.trim();
        JsonNode parsed = parse(trimmed);
        if (parsed != null && parsed.isObject()) {
            JsonNode classification = parsed.get("classification");
            return classification != null && classification.isTextual()
                    ? mapClassification(classification.asText())
                    : null;
        }
        return classifyLegacy(trimmed);
    }

    private static JsonNode parse(String json) {
        try {
            return OBJECT_MAPPER.readTree(json);
        } catch (JsonProcessingException e) {
            return null;
        }
    }

    /** Maps a structured class field; hyphens and whitespace runs read as underscores. */
    private static String mapClassification(String raw) {
        String normalized = raw.trim().toLowerCase(Locale.ROOT).replaceAll("[\\s-]+", "_");
        return switch (normalized) {
            case "prompt_injection" -> "Prompt injection";
            case "harmful" -> "Harmful content";
            case "spam" -> "Spam";
            case "safe" -> "Safe";
            default -> null;
        };
    }

    /** The pre-JSON payloads: substring matching, order preserved. */
    private static String classifyLegacy(String raw) {
        String lower = raw.toLowerCase(Locale.ROOT);
        if (lower.contains("prompt injection")) return "Prompt injection";
        if (lower.contains("harmful")) return "Harmful content";
        if (lower.contains("spam")) return "Spam";
        if (lower.contains("safe")) return "Safe";
        return null;
    }
}
