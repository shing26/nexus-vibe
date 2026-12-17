package com.nexus.campus.dto;

import lombok.Data;

import java.io.Serializable;
import java.time.LocalDateTime;
import java.util.List;

@Data
public class AiReviewDetail implements Serializable {

    private static final long serialVersionUID = 1L;

    private Long postId;

    private String reviewer;

    private Integer score;

    private String severity;

    private Boolean isApproved;

    private String codeQuality;

    private String securityConcerns;

    private String optimizationSuggestions;

    private LocalDateTime reviewedAt;

    /**
     * Wall-clock duration of the review attempt, read from
     * {@code result_json.durationMs}. Null on rows recorded before B8 added the
     * instrumentation, which is why the UI treats it as optional.
     */
    private Integer durationMs;

    /**
     * Provenance recorded under {@code result_json.provenance} by the
     * service-mode reviewer. Null on rows recorded before NV-3; the reader does
     * not substitute a default, and the UI renders "未记录" instead.
     */
    private String model;

    private String promptVersion;

    /**
     * Model attempts the service used for this verdict: 1 normally, 2 when it
     * repaired the first answer. Null on rows that predate provenance.
     */
    private Integer attempts;

    private List<Evidence> evidence;

    private Integer evidenceRejected;

    /**
     * Raw text the model returned for the accepted verdict, when recorded.
     * Seed rows carry it explicitly; older rows stay null and the UI says
     * "not recorded" rather than reconstructing output from the normalized
     * fields.
     */
    private String rawOutput;

    /**
     * Repair trail for the accepted verdict, when recorded. A row can have
     * {@code repair} without {@code rawOutput} (the service knows it retried
     * but did not persist the first answer), so both are optional.
     */
    private RepairRecord repair;

    public record Evidence(String quote, Integer startLine, Integer endLine) {
    }

    public record RepairRecord(Boolean attempted, Integer attempts, String firstAttempt,
                               String error, String resolution) {
    }
}
