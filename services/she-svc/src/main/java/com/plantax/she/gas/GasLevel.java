package com.plantax.she.gas;

public enum GasLevel {
    NORMAL,
    FIRST,
    SECOND;

    public GasLevel max(GasLevel other) {
        return other.ordinal() > ordinal() ? other : this;
    }
}
