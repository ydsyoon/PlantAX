package com.plantax.historian.ingest;

public final class Quality {

    public static final short GOOD = 192;
    public static final short UNCERTAIN = 64;
    public static final short BAD = 0;

    private Quality() {
    }

    public static short fromSparkplug(String quality) {
        if (quality == null) {
            return GOOD;
        }
        return switch (quality.trim().toUpperCase()) {
            case "BAD" -> BAD;
            case "UNCERTAIN" -> UNCERTAIN;
            default -> GOOD;
        };
    }
}
