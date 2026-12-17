package com.plantax.she.workflow;

import com.plantax.she.permit.PermitStatus;
import java.util.Optional;

public final class PermitMessages {

    public static final String PROCESS_ID = "ptw-process";
    public static final String RISK_ASSESSMENT_JOB = "ptw-risk-assessment";
    public static final String RISK_CONFIRMED = "ptw-risk-confirmed";
    public static final String GAS_TEST_PASSED = "ptw-gas-test-passed";
    public static final String GAS_TEST_REQUIRED = "ptw-gas-test-required";
    public static final String LOTO_VERIFIED = "ptw-loto-verified";
    public static final String APPROVED = "ptw-approved";
    public static final String CLOSED = "ptw-closed";
    public static final String REJECTED = "ptw-rejected";
    public static final String CANCELLED = "ptw-cancelled";

    private PermitMessages() {
    }

    public static Optional<String> forTransition(PermitStatus from, PermitStatus to) {
        if (from == null) {
            return Optional.empty();
        }
        return Optional.ofNullable(switch (to) {
            case GAS_TEST_PENDING -> from == PermitStatus.RISK_ASSESSED ? RISK_CONFIRMED
                    : from == PermitStatus.APPROVAL_PENDING ? GAS_TEST_REQUIRED : null;
            case LOTO_PENDING -> from == PermitStatus.GAS_TEST_PENDING ? GAS_TEST_PASSED : null;
            case APPROVAL_PENDING -> from == PermitStatus.GAS_TEST_PENDING ? GAS_TEST_PASSED
                    : from == PermitStatus.LOTO_PENDING ? LOTO_VERIFIED : null;
            case APPROVED -> APPROVED;
            case CLOSED -> CLOSED;
            case REJECTED -> REJECTED;
            case CANCELLED -> CANCELLED;
            case REQUESTED, RISK_ASSESSED, IN_PROGRESS -> null;
        });
    }
}
