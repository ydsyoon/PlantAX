package com.plantax.asset.anomaly;

import com.plantax.asset.equipment.Equipment;
import com.plantax.asset.equipment.EquipmentRepository;
import com.plantax.asset.equipment.Severity;
import com.plantax.asset.workorder.WorkOrder;
import com.plantax.asset.workorder.WorkOrderService;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

@Service
public class AnomalyService {

    private static final Logger log = LoggerFactory.getLogger(AnomalyService.class);

    private final AnomalyEventRepository anomalies;
    private final EquipmentRepository equipment;
    private final WorkOrderService workOrders;
    private final JsonMapper json;
    private final Clock clock;

    public AnomalyService(AnomalyEventRepository anomalies, EquipmentRepository equipment, WorkOrderService workOrders,
            JsonMapper json, Clock clock) {
        this.anomalies = anomalies;
        this.equipment = equipment;
        this.workOrders = workOrders;
        this.json = json;
        this.clock = clock;
    }

    @Transactional
    public Optional<WorkOrder> ingest(AnomalyMessage message) {
        if (message.equipmentId() == null || message.severity() == null || message.score() == null) {
            log.warn("Ignoring incomplete asset.anomaly message {}", message);
            return Optional.empty();
        }
        String eventId = message.eventId() == null ? UUID.randomUUID().toString() : message.eventId();
        if (anomalies.existsByEventId(eventId)) {
            return Optional.empty();
        }
        Instant now = clock.instant();
        Instant ts = message.ts() == null ? now : Instant.ofEpochMilli(message.ts());
        AnomalyEvent event = new AnomalyEvent(eventId, message.equipmentId(), ts, message.simClockH(), message.score(),
                message.threshold(), message.severity(), message.rulHours(),
                json.writeValueAsString(message.contributionsOrEmpty()), message.modelVersion(), now);
        Optional<Equipment> target = equipment.findById(message.equipmentId());
        Optional<WorkOrder> created = Optional.empty();
        if (target.isPresent()) {
            target.get().updateHealth(message.score(), message.severity(), message.rulHours(), ts);
            if (message.severity().isAbnormal()
                    && requiresWorkOrder(message.severity(), workOrders.hasOpenPredictiveOrder(message.equipmentId()))) {
                WorkOrder order = workOrders.createPredictive(target.get(), eventId, message);
                event.linkWorkOrder(order.getWoNo());
                created = Optional.of(order);
            }
        } else {
            log.warn("asset.anomaly for unknown equipment {}", message.equipmentId());
        }
        anomalies.save(event);
        return created;
    }

    public static boolean requiresWorkOrder(Severity severity, boolean openPredictiveOrderExists) {
        return severity.isAbnormal() && !openPredictiveOrderExists;
    }
}
