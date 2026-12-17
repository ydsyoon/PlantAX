package com.plantax.asset.workorder;

import com.plantax.common.web.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/asset/work-orders")
@Tag(name = "Work orders", description = "작업오더 라이프사이클")
public class WorkOrderController {

    private final WorkOrderService service;

    public WorkOrderController(WorkOrderService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "작업오더 목록 (status는 쉼표 구분 다중 값 허용)")
    public List<WorkOrderViews.WorkOrderView> list(@RequestParam(required = false) String status,
            @RequestParam(required = false) String equipmentId) {
        return service.list(status, equipmentId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "작업오더 생성 (DRAFT)")
    public WorkOrderViews.WorkOrderView create(@Valid @RequestBody WorkOrderViews.CreateRequest request) {
        return service.create(request, CurrentUser.get());
    }

    @GetMapping("/{woNo}")
    @Operation(summary = "작업오더 상세와 이력")
    public WorkOrderViews.WorkOrderView detail(@PathVariable String woNo) {
        return service.detail(woNo);
    }

    @PostMapping("/{woNo}/transition")
    @Operation(summary = "작업오더 상태 전이")
    public WorkOrderViews.WorkOrderView transition(@PathVariable String woNo,
            @Valid @RequestBody WorkOrderViews.TransitionRequest request) {
        return service.transition(woNo, request.action(), request.comment(), CurrentUser.get());
    }
}
