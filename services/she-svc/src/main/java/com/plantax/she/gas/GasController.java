package com.plantax.she.gas;

import com.plantax.common.web.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/she/gas")
@Tag(name = "Gas detection", description = "가스감지기 실시간 값과 1차·2차 경보")
public class GasController {

    private final GasMonitoringService service;

    public GasController(GasMonitoringService service) {
        this.service = service;
    }

    @GetMapping("/detectors")
    @Operation(summary = "가스감지기 현재값과 경보 단계")
    public List<GasViews.DetectorView> detectors() {
        return service.detectors();
    }

    @GetMapping("/alarms")
    @Operation(summary = "가스 경보 (active=true면 미해제 경보만)")
    public List<GasViews.AlarmView> alarms(@RequestParam(required = false) Boolean active) {
        return service.alarms(active);
    }

    @PostMapping("/alarms/{id}/ack")
    @Operation(summary = "가스 경보 확인")
    public GasViews.AlarmView acknowledge(@PathVariable String id) {
        return service.acknowledge(id, CurrentUser.get());
    }
}
