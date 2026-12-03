package com.nexus.campus.ai.api.dto;

import java.util.List;

public record ReviewResponse(
        int score,
        String severity,
        String quality,
        String security,
        String suggestions,
        boolean approved,
        String resultJson,
        String model,
        Usage usage,
        long latencyMs,
        boolean repaired,
        List<Evidence> evidence,
        int evidenceRejected,
        String promptVersion) {

    /**
     * Keeps callers compiled against the pre-provenance shape; the controller
     * fills promptVersion from the live PromptFactory before the response leaves
     * the service. Jackson still uses the canonical constructor.
     */
    public ReviewResponse(int score, String severity, String quality, String security,
                          String suggestions, boolean approved, String resultJson,
                          String model, Usage usage, long latencyMs, boolean repaired,
                          List<Evidence> evidence, int evidenceRejected) {
        this(score, severity, quality, security, suggestions, approved, resultJson,
                model, usage, latencyMs, repaired, evidence, evidenceRejected, null);
    }

    /**
     * Stamps the prompt version that produced this answer. The version describes
     * the prompt text, so only the controller that owns PromptFactory may set it.
     */
    public ReviewResponse withPromptVersion(String version) {
        return new ReviewResponse(score, severity, quality, security, suggestions, approved,
                resultJson, model, usage, latencyMs, repaired, evidence, evidenceRejected,
                version);
    }

    public record Usage(int promptTokens, int completionTokens) {
    }

    public record Evidence(String quote, int startLine, int endLine) {
    }
}
