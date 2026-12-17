package com.plantax.asset.equipment;

import com.plantax.asset.anomaly.AnomalyView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/asset/equipment")
@Tag(name = "Equipment", description = "ISO 14224 설비마스터")
public class EquipmentController {

    private final EquipmentService service;

    public EquipmentController(EquipmentService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "설비 목록과 건전성")
    public List<EquipmentViews.Summary> list() {
        return service.list();
    }

    @GetMapping("/{id}")
    @Operation(summary = "설비 상세와 유지보수 항목")
    public EquipmentViews.Detail detail(@PathVariable String id) {
        return service.detail(id);
    }

    @GetMapping("/{id}/anomalies")
    @Operation(summary = "asset.anomaly 수신 이력")
    public List<AnomalyView> anomalies(@PathVariable String id, @RequestParam(defaultValue = "24") int hours) {
        return service.anomalies(id, hours);
    }
}
