package com.plantax.she.ppe;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/she/ppe")
@Tag(name = "PPE", description = "PPE 비전 위반 이벤트")
public class PpeController {

    private final PpeService service;

    public PpeController(PpeService service) {
        this.service = service;
    }

    @GetMapping("/violations")
    @Operation(summary = "PPE 위반 이벤트")
    public List<PpeService.PpeView> violations(@RequestParam(defaultValue = "24") int hours) {
        return service.recent(hours);
    }

    @GetMapping("/heatmap")
    @Operation(summary = "구역별 반복 위반 히트맵 (기본 최근 30일)")
    public List<PpeViolationRepository.ZoneCount> heatmap(@RequestParam(defaultValue = "30") int days) {
        return service.heatmap(days);
    }
}
