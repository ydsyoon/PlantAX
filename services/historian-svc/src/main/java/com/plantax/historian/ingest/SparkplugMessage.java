package com.plantax.historian.ingest;

import java.util.List;
import java.util.Map;

public record SparkplugMessage(
        Type type,
        String edgeNode,
        String device,
        long timestamp,
        Double simClockH,
        boolean historical,
        List<TagSample> samples,
        Map<String, String> units) {

    public enum Type { NBIRTH, NDEATH, DBIRTH, DDEATH, NDATA, DDATA, STATE, UNKNOWN }

    public boolean carriesTagData() {
        return type == Type.DBIRTH || type == Type.DDATA || type == Type.NDATA || type == Type.UNKNOWN;
    }
}
