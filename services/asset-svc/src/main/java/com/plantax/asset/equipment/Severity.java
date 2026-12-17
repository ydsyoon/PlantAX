package com.plantax.asset.equipment;

public enum Severity {
    NORMAL,
    WARNING,
    CRITICAL;

    public boolean isAbnormal() {
        return this != NORMAL;
    }
}
