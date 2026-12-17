package com.plantax.she.moc;

public final class MocEvents {

    private MocEvents() {
    }

    public record Created(String mocNo, ChangeType changeType) {
    }

    public record Decided(String mocNo, MocStatus status, boolean applied) {
    }
}
