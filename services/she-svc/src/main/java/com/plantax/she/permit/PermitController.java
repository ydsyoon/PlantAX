package com.plantax.she.permit;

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
@RequestMapping("/api/she/permits")
@Tag(name = "Permits to work", description = "작업허가(PTW) 상태기계와 안전 게이트")
public class PermitController {

    private final PermitService service;

    public PermitController(PermitService service) {
        this.service = service;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "작업허가 신청 (SIMOPS 경고 포함, 위험성평가 초안은 비동기 생성)")
    public PermitViews.PermitView create(@Valid @RequestBody PermitViews.CreateRequest request) {
        return service.create(request, CurrentUser.get());
    }

    @GetMapping
    @Operation(summary = "작업허가 목록 (status는 쉼표 구분 다중 값 허용)")
    public List<PermitViews.PermitView> list(@RequestParam(required = false) String status) {
        return service.list(status);
    }

    @GetMapping("/{permitNo}")
    @Operation(summary = "작업허가 상세")
    public PermitViews.PermitView detail(@PathVariable String permitNo) {
        return service.detail(permitNo);
    }

    @PostMapping("/{permitNo}/risk-assessment/regenerate")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @Operation(summary = "AI 위험성평가 초안 재생성 (비동기)")
    public PermitViews.PermitView regenerate(@PathVariable String permitNo) {
        return service.regenerateRiskAssessment(permitNo);
    }

    @PostMapping("/{permitNo}/risk-assessment/confirm")
    @Operation(summary = "위험성평가 확정 (SAFETY_MANAGER·ADMIN)")
    public PermitViews.PermitView confirm(@PathVariable String permitNo) {
        return service.confirmRiskAssessment(permitNo, CurrentUser.get());
    }

    @PostMapping("/{permitNo}/gas-tests")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "가스측정 기록 (H2S<10ppm, LEL<10%·HOT<1%, 19.5≤O2≤23.5%)")
    public PermitViews.GasTestView gasTest(@PathVariable String permitNo, @Valid @RequestBody PermitViews.GasTestRequest request) {
        return service.recordGasTest(permitNo, request, CurrentUser.get());
    }

    @PostMapping("/{permitNo}/loto")
    @Operation(summary = "LOTO 격리점 확인")
    public PermitViews.PermitView loto(@PathVariable String permitNo, @Valid @RequestBody PermitViews.LotoRequest request) {
        return service.registerLoto(permitNo, request, CurrentUser.get());
    }

    @PostMapping("/{permitNo}/approve")
    @Operation(summary = "작업허가 승인 (PERMIT_AUTHORITY·ADMIN, 게이트 위반 시 409)")
    public PermitViews.PermitView approve(@PathVariable String permitNo) {
        return service.approve(permitNo, CurrentUser.get());
    }

    @PostMapping("/{permitNo}/reject")
    @Operation(summary = "작업허가 반려 (PERMIT_AUTHORITY·ADMIN)")
    public PermitViews.PermitView reject(@PathVariable String permitNo, @Valid @RequestBody PermitViews.ReasonRequest request) {
        return service.reject(permitNo, request.reason(), CurrentUser.get());
    }

    @PostMapping("/{permitNo}/start")
    @Operation(summary = "작업 개시")
    public PermitViews.PermitView start(@PathVariable String permitNo) {
        return service.start(permitNo, CurrentUser.get());
    }

    @PostMapping("/{permitNo}/close")
    @Operation(summary = "작업 종료")
    public PermitViews.PermitView close(@PathVariable String permitNo) {
        return service.close(permitNo, CurrentUser.get());
    }

    @PostMapping("/{permitNo}/cancel")
    @Operation(summary = "작업허가 취소")
    public PermitViews.PermitView cancel(@PathVariable String permitNo,
            @RequestBody(required = false) PermitViews.ReasonRequest request) {
        return service.cancel(permitNo, request == null ? null : request.reason(), CurrentUser.get());
    }
}
