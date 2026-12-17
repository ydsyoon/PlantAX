package com.plantax.asset.equipment;

import com.plantax.asset.anomaly.AnomalyEventRepository;
import com.plantax.asset.anomaly.AnomalyView;
import com.plantax.asset.workorder.WorkOrder;
import com.plantax.asset.workorder.WorkOrderRepository;
import com.plantax.asset.workorder.WorkOrderStatus;
import com.plantax.common.web.ApiException;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

@Service
@Transactional(readOnly = true)
public class EquipmentService {

    private final EquipmentRepository equipment;
    private final MaintainableItemRepository items;
    private final WorkOrderRepository workOrders;
    private final AnomalyEventRepository anomalies;
    private final JsonMapper json;
    private final Clock clock;

    public EquipmentService(EquipmentRepository equipment, MaintainableItemRepository items, WorkOrderRepository workOrders,
            AnomalyEventRepository anomalies, JsonMapper json, Clock clock) {
        this.equipment = equipment;
        this.items = items;
        this.workOrders = workOrders;
        this.anomalies = anomalies;
        this.json = json;
        this.clock = clock;
    }

    public List<EquipmentViews.Summary> list() {
        return equipment.findAllByOrderByIdAsc().stream().map(EquipmentViews::summary).toList();
    }

    public EquipmentViews.Detail detail(String id) {
        Equipment found = require(id);
        List<EquipmentViews.Item> itemViews = items.findByEquipmentIdOrderBySubunitAscIdAsc(id).stream()
                .map(item -> new EquipmentViews.Item(item.getSubunit(), item.getItemCode(), item.getName()))
                .toList();
        List<String> open = workOrders.findByEquipmentIdAndStatusInOrderByCreatedAtDesc(id, WorkOrderStatus.openStatuses())
                .stream().map(WorkOrder::getWoNo).toList();
        return new EquipmentViews.Detail(found.getId(), found.getName(), found.getIso14224Class(), found.getClassName(),
                found.getUnitId(), found.getCriticality(), found.getStatus(), EquipmentViews.health(found),
                found.getManufacturer(), found.getModel(), found.getLocation(), found.getStandbyFor(),
                found.getCommissionedAt(), itemViews, open);
    }

    public List<AnomalyView> anomalies(String id, int hours) {
        require(id);
        int window = Math.max(1, Math.min(hours, 24 * 90));
        return anomalies.findByEquipmentIdAndTsGreaterThanEqualOrderByTsAsc(id, clock.instant().minus(Duration.ofHours(window)))
                .stream().map(event -> AnomalyView.of(event, json)).toList();
    }

    public Equipment require(String id) {
        return equipment.findById(id).orElseThrow(() -> ApiException.notFound("Equipment", id));
    }
}
