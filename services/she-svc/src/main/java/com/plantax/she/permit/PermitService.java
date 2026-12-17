package com.plantax.she.permit;

import com.plantax.common.web.ApiException;
import com.plantax.common.web.CurrentUser;
import com.plantax.she.risk.RiskAssessmentDraft;
import com.plantax.she.support.DocumentNumberGenerator;
import com.plantax.she.support.JsonStrings;
import com.plantax.she.support.PlantClock;
import com.plantax.she.support.PlantEventPublisher;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;

@Service
@Transactional
public class PermitService {

    public static final Set<String> PERMIT_AUTHORITY_ROLES = Set.of("PERMIT_AUTHORITY", "ADMIN");
    public static final Set<String> SAFETY_MANAGER_ROLES = Set.of("SAFETY_MANAGER", "ADMIN");
    public static final String SYSTEM_ACTOR = "system";

    private static final Duration DEFAULT_WORK_DURATION = Duration.ofHours(8);
    private static final TypeReference<List<RiskAssessmentDraft.Source>> SOURCES = new TypeReference<>() {
    };

    public record PermitDailyStats(LocalDate date, long ptwRequested, long ptwIssued, long ptwClosed) {
    }

    private final PermitRepository permits;
    private final RiskAssessmentRepository riskAssessments;
    private final GasTestRepository gasTests;
    private final LotoPointRepository lotoPoints;
    private final PermitHistoryRepository history;
    private final DocumentNumberGenerator numbers;
    private final PlantEventPublisher plantEvents;
    private final ApplicationEventPublisher workflowEvents;
    private final Clock clock;

    public PermitService(PermitRepository permits, RiskAssessmentRepository riskAssessments, GasTestRepository gasTests,
            LotoPointRepository lotoPoints, PermitHistoryRepository history, DocumentNumberGenerator numbers,
            PlantEventPublisher plantEvents, ApplicationEventPublisher workflowEvents, Clock clock) {
        this.permits = permits;
        this.riskAssessments = riskAssessments;
        this.gasTests = gasTests;
        this.lotoPoints = lotoPoints;
        this.history = history;
        this.numbers = numbers;
        this.plantEvents = plantEvents;
        this.workflowEvents = workflowEvents;
        this.clock = clock;
    }

    public PermitViews.PermitView create(PermitViews.CreateRequest request, CurrentUser user) {
        Instant now = clock.instant();
        Instant start = FlexibleTime.parse("plannedStart", request.plannedStart());
        Instant plannedStart = start == null ? now : start;
        Instant end = FlexibleTime.parse("plannedEnd", request.plannedEnd());
        Instant plannedEnd = end == null ? plannedStart.plus(DEFAULT_WORK_DURATION) : end;
        if (!plannedEnd.isAfter(plannedStart)) {
            throw ApiException.badRequest("INVALID_PERIOD", "plannedEnd must be after plannedStart");
        }
        Permit permit = permits.save(new Permit(numbers.next("PTW"), request.equipmentId().trim(), request.workType(),
                request.description(), user.id(), plannedStart, plannedEnd, blankToNull(request.workOrderNo()), now));
        history.save(new PermitHistory(permit.getId(), null, PermitStatus.REQUESTED, user.id(), now, null));
        List<PermitApprovalPolicy.Conflict> conflicts = conflictsFor(permit);
        Map<String, Object> payload = statusPayload(permit, null, user.id());
        payload.put("simopsConflicts", conflicts.stream().map(PermitApprovalPolicy.Conflict::permitNo).toList());
        plantEvents.publish("PTW_STATUS", permit.getEquipmentId(), permit.getPermitNo(),
                conflicts.isEmpty() ? "작업허가 신청" : "작업허가 신청 (SIMOPS 경고 %d건)".formatted(conflicts.size()), payload);
        workflowEvents.publishEvent(new PermitEvents.Created(permit.getPermitNo(), permit.getEquipmentId(), permit.getWorkType()));
        return view(permit, conflicts);
    }

    @Transactional(readOnly = true)
    public List<PermitViews.PermitView> list(String statusFilter) {
        List<Permit> found = statusFilter == null || statusFilter.isBlank()
                ? permits.findAllByOrderByCreatedAtDesc()
                : permits.findByStatusInOrderByCreatedAtDesc(parseStatuses(statusFilter));
        return found.stream().map(this::view).toList();
    }

    @Transactional(readOnly = true)
    public PermitViews.PermitView detail(String permitNo) {
        return view(require(permitNo));
    }

    @Transactional(readOnly = true)
    public Permit snapshot(String permitNo) {
        return require(permitNo);
    }

    public PermitViews.PermitView regenerateRiskAssessment(String permitNo) {
        Permit permit = require(permitNo);
        if (permit.getStatus() != PermitStatus.REQUESTED && permit.getStatus() != PermitStatus.RISK_ASSESSED) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_STATE",
                    "Risk assessment can only be regenerated before it is confirmed (status %s)".formatted(permit.getStatus()),
                    Map.of("status", permit.getStatus().name()));
        }
        workflowEvents.publishEvent(new PermitEvents.RiskRegenerationRequested(permitNo));
        return view(permit);
    }

    public PermitViews.PermitView applyRiskAssessment(String permitNo, RiskAssessmentDraft draft) {
        Permit permit = require(permitNo);
        if (permit.getStatus() != PermitStatus.REQUESTED && permit.getStatus() != PermitStatus.RISK_ASSESSED) {
            return view(permit);
        }
        RiskAssessment assessment = riskAssessments.findById(permit.getId()).orElseGet(() -> new RiskAssessment(permit.getId()));
        assessment.replaceDraft(draft.hazards(), draft.controls(), draft.requiredPpe(), JsonStrings.write(draft.sources()),
                draft.gasTestRequired(), draft.model(), draft.generatedAt());
        riskAssessments.save(assessment);
        if (permit.getStatus() == PermitStatus.REQUESTED) {
            transition(permit, PermitStatus.RISK_ASSESSED, CurrentUser.SYSTEM.id(), "위험성평가 초안 생성 (%s)".formatted(draft.model()));
        }
        return view(permit);
    }

    public void attachProcessInstance(String permitNo, String processInstanceKey) {
        require(permitNo).attachProcessInstance(processInstanceKey);
    }

    public PermitViews.PermitView confirmRiskAssessment(String permitNo, CurrentUser user) {
        requireRole(user, SAFETY_MANAGER_ROLES, "CONFIRM_RISK");
        Permit permit = require(permitNo);
        PermitStatus target = PermitStateMachine.target(permit.getStatus(), PermitAction.CONFIRM_RISK);
        RiskAssessment assessment = riskAssessments.findById(permit.getId())
                .orElseThrow(() -> ApiException.conflict("RISK_ASSESSMENT_MISSING", "Risk assessment draft has not been generated yet"));
        assessment.confirm(user.id(), clock.instant());
        transition(permit, target, user.id(), "위험성평가 확정");
        return view(permit);
    }

    public PermitViews.GasTestView recordGasTest(String permitNo, PermitViews.GasTestRequest request, CurrentUser user) {
        Permit permit = require(permitNo);
        PermitStateMachine.require(permit.getStatus(), PermitAction.GAS_TEST);
        GasTestEvaluator.Result result = GasTestEvaluator.evaluate(permit.getWorkType(), request.h2sPpm(), request.lelPct(), request.o2Pct());
        String measuredBy = request.measuredBy() == null || request.measuredBy().isBlank() ? user.id() : request.measuredBy();
        GasTest test = gasTests.save(new GasTest(permit.getId(), request.h2sPpm(), request.lelPct(), request.o2Pct(), result.passed(),
                result.violations(), measuredBy, blankToNull(request.detectorId()), clock.instant()));
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("permitNo", permit.getPermitNo());
        payload.put("result", test.getResult());
        payload.put("violations", result.violations());
        payload.put("h2sPpm", request.h2sPpm());
        payload.put("lelPct", request.lelPct());
        payload.put("o2Pct", request.o2Pct());
        payload.put("measuredBy", measuredBy);
        plantEvents.publish("GAS_TEST", permit.getEquipmentId(), permit.getPermitNo(),
                result.passed() ? "가스측정 합격" : "가스측정 불합격: " + String.join(", ", result.violations()), payload);
        PermitStatus target = PermitStateMachine.afterGasTest(permit.getStatus(), result.passed(),
                lotoPoints.countByPermitId(permit.getId()) > 0);
        if (target != permit.getStatus()) {
            transition(permit, target, user.id(), result.passed() ? "가스측정 합격" : "가스측정 불합격: " + String.join(", ", result.violations()));
        }
        return PermitViews.GasTestView.of(test);
    }

    public PermitViews.PermitView registerLoto(String permitNo, PermitViews.LotoRequest request, CurrentUser user) {
        Permit permit = require(permitNo);
        PermitStatus target = PermitStateMachine.target(permit.getStatus(), PermitAction.LOTO);
        String verifiedBy = request.verifiedBy() == null || request.verifiedBy().isBlank() ? user.id() : request.verifiedBy();
        Instant now = clock.instant();
        request.points().forEach(point -> lotoPoints.save(new LotoPoint(permit.getId(), point.tag(), point.isolationType(),
                point.lockNo(), verifiedBy, now)));
        transition(permit, target, user.id(), "LOTO %d개소 확인 (%s)".formatted(request.points().size(), verifiedBy));
        return view(permit);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public PermitViews.PermitView approve(String permitNo, CurrentUser user) {
        requireRole(user, PERMIT_AUTHORITY_ROLES, "APPROVE");
        Permit permit = require(permitNo);
        PermitApprovalPolicy.LatestGasTest latest = gasTests.findFirstByPermitIdOrderByMeasuredAtDescIdDesc(permit.getId())
                .map(test -> new PermitApprovalPolicy.LatestGasTest(test.passed(), test.getMeasuredAt()))
                .orElse(null);
        PermitApprovalPolicy.Decision decision = PermitApprovalPolicy.evaluate(permit.getStatus(), latest,
                lotoPoints.countByPermitId(permit.getId()), conflictsFor(permit), clock.instant());
        if (!decision.approved()) {
            if (decision.revertTo() != null) {
                transition(permit, decision.revertTo(), user.id(), "승인 거부: " + decision.message());
            }
            throw new ApiException(HttpStatus.CONFLICT, decision.code(), decision.message(), decision.details());
        }
        transition(permit, PermitStatus.APPROVED, user.id(), "작업허가 승인");
        return view(permit);
    }

    public PermitViews.PermitView reject(String permitNo, String reason, CurrentUser user) {
        requireRole(user, PERMIT_AUTHORITY_ROLES, "REJECT");
        if (reason == null || reason.isBlank()) {
            throw ApiException.badRequest("REASON_REQUIRED", "A rejection reason is required");
        }
        return simpleTransition(permitNo, PermitAction.REJECT, user, reason);
    }

    public PermitViews.PermitView start(String permitNo, CurrentUser user) {
        return simpleTransition(permitNo, PermitAction.START, user, "작업 개시");
    }

    public PermitViews.PermitView close(String permitNo, CurrentUser user) {
        return simpleTransition(permitNo, PermitAction.CLOSE, user, "작업 종료 확인");
    }

    public PermitViews.PermitView cancel(String permitNo, String reason, CurrentUser user) {
        return simpleTransition(permitNo, PermitAction.CANCEL, user, reason == null || reason.isBlank() ? "작업허가 취소" : reason);
    }

    @Transactional(readOnly = true)
    public PermitDailyStats dailyStats(LocalDate date) {
        Instant from = date.atStartOfDay(PlantClock.PLANT_ZONE).toInstant();
        Instant to = date.plusDays(1).atStartOfDay(PlantClock.PLANT_ZONE).toInstant();
        return new PermitDailyStats(date, permits.countByCreatedAtGreaterThanEqualAndCreatedAtLessThan(from, to),
                history.countPermitsReaching(PermitStatus.APPROVED.name(), from, to),
                history.countPermitsReaching(PermitStatus.CLOSED.name(), from, to));
    }

    private PermitViews.PermitView simpleTransition(String permitNo, PermitAction action, CurrentUser user, String comment) {
        Permit permit = require(permitNo);
        PermitStatus target = PermitStateMachine.target(permit.getStatus(), action);
        transition(permit, target, user.id(), comment);
        return view(permit);
    }

    private void transition(Permit permit, PermitStatus target, String by, String comment) {
        Instant now = clock.instant();
        PermitStatus previous = permit.moveTo(target, now);
        history.save(new PermitHistory(permit.getId(), previous, target, by, now, comment));
        plantEvents.publish("PTW_STATUS", permit.getEquipmentId(), permit.getPermitNo(),
                "작업허가 상태 변경 %s → %s".formatted(previous, target), statusPayload(permit, previous, by));
        workflowEvents.publishEvent(new PermitEvents.Transitioned(permit.getPermitNo(), previous, target));
    }

    private Map<String, Object> statusPayload(Permit permit, PermitStatus previous, String by) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("permitNo", permit.getPermitNo());
        payload.put("workType", permit.getWorkType().name());
        payload.put("from", previous == null ? null : previous.name());
        payload.put("to", permit.getStatus().name());
        payload.put("by", by);
        return payload;
    }

    private List<PermitApprovalPolicy.Conflict> conflictsFor(Permit permit) {
        if (permit.getStatus().isTerminal()) {
            return List.of();
        }
        return permits.findByEquipmentIdAndStatusIn(permit.getEquipmentId(), PermitStatus.ACTIVE_WORK).stream()
                .filter(other -> !other.getPermitNo().equals(permit.getPermitNo()))
                .filter(other -> other.overlaps(permit.getPlannedStart(), permit.getPlannedEnd()))
                .map(other -> new PermitApprovalPolicy.Conflict(other.getPermitNo(), other.getStatus(), other.getEquipmentId()))
                .toList();
    }

    private PermitViews.PermitView view(Permit permit) {
        return view(permit, PermitStatus.ACTIVE_WORK.contains(permit.getStatus()) ? List.of() : conflictsFor(permit));
    }

    private PermitViews.PermitView view(Permit permit, List<PermitApprovalPolicy.Conflict> conflicts) {
        PermitViews.RiskAssessmentView risk = riskAssessments.findById(permit.getId())
                .map(ra -> new PermitViews.RiskAssessmentView(ra.hazardList(), ra.controlList(), ra.requiredPpeList(),
                        JsonStrings.readList(ra.getSources(), SOURCES), ra.getModel(), ra.getGeneratedAt(), ra.isConfirmed(),
                        ra.getConfirmedBy(), ra.getConfirmedAt(), ra.isGasTestRequired()))
                .orElse(null);
        List<PermitViews.GasTestView> tests = gasTests.findByPermitIdOrderByMeasuredAtAscIdAsc(permit.getId()).stream()
                .map(PermitViews.GasTestView::of).toList();
        List<PermitViews.LotoPointView> points = lotoPoints.findByPermitIdOrderByIdAsc(permit.getId()).stream()
                .map(p -> new PermitViews.LotoPointView(p.getTag(), p.getIsolationType(), p.getLockNo(), p.getVerifiedBy(), p.getVerifiedAt()))
                .toList();
        List<PermitViews.HistoryView> entries = history.findByPermitIdOrderByChangedAtAscIdAsc(permit.getId()).stream()
                .map(h -> new PermitViews.HistoryView(h.getFromStatus(), h.getToStatus(), h.getChangedBy(), h.getChangedAt(), h.getComment()))
                .toList();
        return new PermitViews.PermitView(permit.getPermitNo(), permit.getEquipmentId(), permit.getWorkType(), permit.getDescription(),
                permit.getStatus(), permit.getRequestedBy(), permit.getPlannedStart(), permit.getPlannedEnd(), permit.getWorkOrderNo(),
                risk, tests, points, conflicts, entries, PermitStateMachine.allowedActions(permit.getStatus()),
                permit.getProcessInstanceKey(), permit.getCreatedAt(), permit.getUpdatedAt());
    }

    private Permit require(String permitNo) {
        return permits.findByPermitNo(permitNo).orElseThrow(() -> ApiException.notFound("Permit", permitNo));
    }

    private static void requireRole(CurrentUser user, Set<String> roles, String action) {
        if (!user.hasAnyRole(roles.toArray(String[]::new))) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "%s requires one of %s".formatted(action, roles),
                    Map.of("requiredRoles", roles.stream().sorted().toList()));
        }
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    static Set<PermitStatus> parseStatuses(String filter) {
        try {
            return Arrays.stream(filter.split(","))
                    .map(String::trim)
                    .filter(token -> !token.isEmpty())
                    .map(token -> PermitStatus.valueOf(token.toUpperCase(Locale.ROOT)))
                    .collect(Collectors.toCollection(() -> EnumSet.noneOf(PermitStatus.class)));
        } catch (IllegalArgumentException unknown) {
            throw ApiException.badRequest("INVALID_STATUS", "Unknown permit status in '" + filter + "'");
        }
    }
}
