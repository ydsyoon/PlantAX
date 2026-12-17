package com.plantax.she.permit;

public final class PermitEvents {

    private PermitEvents() {
    }

    public record Created(String permitNo, String equipmentId, WorkType workType) {
    }

    public record Transitioned(String permitNo, PermitStatus from, PermitStatus to) {
    }

    public record RiskRegenerationRequested(String permitNo) {
    }
}
