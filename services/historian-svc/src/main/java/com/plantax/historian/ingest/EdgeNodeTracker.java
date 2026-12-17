package com.plantax.historian.ingest;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

@Component
public class EdgeNodeTracker {

    private static final Logger log = LoggerFactory.getLogger(EdgeNodeTracker.class);

    private final Map<String, Boolean> online = new ConcurrentHashMap<>();
    private final MeterRegistry meterRegistry;

    public EdgeNodeTracker(MeterRegistry meterRegistry) {
        this.meterRegistry = meterRegistry;
    }

    public void onMessage(SparkplugMessage message) {
        String node = message.edgeNode() == null ? "unknown" : message.edgeNode();
        switch (message.type()) {
            case NBIRTH, DBIRTH, DDATA, NDATA -> mark(node, true, message.type());
            case NDEATH -> mark(node, false, message.type());
            default -> {
            }
        }
    }

    public Map<String, Boolean> nodes() {
        return Map.copyOf(online);
    }

    private void mark(String node, boolean isOnline, SparkplugMessage.Type type) {
        Boolean previous = online.put(node, isOnline);
        if (previous == null) {
            Gauge.builder("plantax.historian.edge.online", online, map -> Boolean.TRUE.equals(map.get(node)) ? 1 : 0)
                    .tag("edge", node)
                    .register(meterRegistry);
        }
        if (previous == null || previous != isOnline) {
            log.info("Edge node {} is {} ({})", node, isOnline ? "ONLINE" : "OFFLINE", type);
        }
    }
}
