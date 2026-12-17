package com.plantax.she.moc;

import com.plantax.common.web.CurrentUser;
import com.plantax.she.permit.PermitViews;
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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/she/mocs")
@Tag(name = "MOC", description = "PSM 변경관리")
public class MocController {

    private final MocService service;

    public MocController(MocService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "변경관리 목록")
    public List<MocService.MocView> list() {
        return service.list();
    }

    @GetMapping("/{id}")
    @Operation(summary = "변경관리 상세 (id 또는 mocNo)")
    public MocService.MocView detail(@PathVariable String id) {
        return service.detail(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "변경관리 요청")
    public MocService.MocView create(@Valid @RequestBody MocService.CreateRequest request) {
        return service.create(request, CurrentUser.get());
    }

    @PostMapping("/{id}/approve")
    @Operation(summary = "변경관리 승인 (SETPOINT 유형은 process-sim 설정값 적용)")
    public MocService.MocView approve(@PathVariable String id) {
        return service.approve(id, CurrentUser.get());
    }

    @PostMapping("/{id}/reject")
    @Operation(summary = "변경관리 반려")
    public MocService.MocView reject(@PathVariable String id, @RequestBody(required = false) PermitViews.ReasonRequest request) {
        return service.reject(id, request == null ? null : request.reason(), CurrentUser.get());
    }
}
