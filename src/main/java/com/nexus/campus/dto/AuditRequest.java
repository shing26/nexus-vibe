package com.nexus.campus.dto;

import lombok.Data;

import java.io.Serializable;

@Data
public class AuditRequest implements Serializable {

    private static final long serialVersionUID = 1L;

    private String action;

    /**
     * Admin's free-text rejection reason. Required by the primary audit endpoint
     * (after trim, at most 500 characters); optional on the compatibility
     * endpoint, where blank means "no reason" and the author view falls back to
     * the safety classification.
     */
    private String reason;
}
