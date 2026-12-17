package com.plantax.asset.workorder;

import com.plantax.asset.anomaly.AnomalyMessage;
import com.plantax.asset.equipment.Equipment;
import com.plantax.asset.equipment.EquipmentRepository;
import com.plantax.asset.equipment.Severity;
import com.plantax.asset.support.DocumentNumberGenerator;
import com.plantax.asset.support.PlantEventPublisher;
import com.plantax.common.web.ApiException;
import com.plantax.common.web.CurrentUser;
import java.time.Clock;
import java.time.Instant;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class WorkOrderService {

    public static final String PREDICTIVE_REQUESTER = "ai-anomaly";

    private final WorkOrderRepository orders;
    private final WorkOrderHistoryRepository history;
    private final EquipmentRepository equipment;
    private final DocumentNumberGenerator numbers;
    private final PlantEventPublisher events;
    private final Clock clock;

    public WorkOrderService(WorkOrderRepository orders, WorkOrderHistoryRepository history, EquipmentRepository equipment,
            DocumentNumberGenerator numbers, PlantEventPublisher events, Clock clock) {
        this.orders = orders;
        this.history = history;
        this.equipment = equipment;
        this.numbers = numbers;
        this.events = events;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<WorkOrderViews.WorkOrderView> list(String statusFilter, String equipmentId) {
        List<WorkOrder> found = statusFilter == null || statusFilter.isBlank()
                ? orders.findAllByOrderByCreatedAtDesc()
                : orders.findByStatusInOrderByCreatedAtDesc(parseStatuses(statusFilter));
        return found.stream()
                .filter(order -> equipmentId == null || equipmentId.isBlank() || order.getEquipmentId().equals(equipmentId))
                .map(order -> WorkOrderViews.of(order, null))
                .toList();
    }

    @Transactional(readOnly = true)
    public WorkOrderViews.WorkOrderView detail(String woNo) {
        return view(require(woNo));
    }

    public WorkOrderViews.WorkOrderView create(WorkOrderViews.CreateRequest request, CurrentUser user) {
        Equipment target = equipment.findById(request.equipmentId())
                .orElseThrow(() -> ApiException.notFound("Equipment", request.equipmentId()));
        WorkOrder order = register(target, request.title(), request.description(), request.priority(), request.type(),
                request.failureMode() == null || request.failureMode().isBlank() ? null : request.failureMode().toUpperCase(Locale.ROOT),
                user.id(), null, null);
        return view(order);
    }

    public WorkOrder createPredictive(Equipment target, String anomalyEventId, AnomalyMessage message) {
        WorkOrderPriority priority = message.severity() == Severity.CRITICAL ? WorkOrderPriority.P1 : WorkOrderPriority.P2;
        String title = "%s 예지보전 점검: 이상점수 %.2f (%s)".formatted(target.getId(), message.score(), message.severity());
        String contributions = message.contributionsOrEmpty().stream()
                .filter(c -> c.tag() != null && c.value() != null)
                .map(c -> "%s %.0f%%".formatted(c.tag(), c.value() * 100))
                .collect(Collectors.joining(", "));
        String description = "AI 이상탐지(%s) 이상점수 %.2f%s, 예상 잔여수명 %s. 주요 기여 태그: %s".formatted(
                message.modelVersion() == null ? "anomaly" : message.modelVersion(),
                message.score(),
                message.threshold() == null ? "" : " ≥ 임계 %.2f".formatted(message.threshold()),
                message.rulHours() == null ? "미산정" : "%.1fh(시뮬레이션)".formatted(message.rulHours()),
                contributions.isEmpty() ? "-" : contributions);
        return register(target, title, description, priority, WorkOrderType.PDM, null, PREDICTIVE_REQUESTER, anomalyEventId,
                "asset.anomaly " + message.severity());
    }

    @Transactional(readOnly = true)
    public boolean hasOpenPredictiveOrder(String equipmentId) {
        return orders.existsByEquipmentIdAndTypeAndStatusIn(equipmentId, WorkOrderType.PDM, WorkOrderStatus.openStatuses());
    }

    public WorkOrderViews.WorkOrderView transition(String woNo, WorkOrderAction action, String comment, CurrentUser user) {
        WorkOrder order = require(woNo);
        WorkOrderStateMachine.next(order.getStatus(), action);
        if (WorkOrderStateMachine.requiresApproverRole(action)
                && !user.hasAnyRole(WorkOrderStateMachine.APPROVER_ROLES.toArray(String[]::new))) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "APPROVE requires MAINTAINER or ADMIN role",
                    Map.of("requiredRoles", List.copyOf(WorkOrderStateMachine.APPROVER_ROLES)));
        }
        Instant now = clock.instant();
        WorkOrderStatus previous = order.apply(action, now);
        history.save(new WorkOrderHistory(order.getId(), action.name(), previous, order.getStatus(), user.id(), now, comment));
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("woNo", order.getWoNo());
        payload.put("action", action.name());
        payload.put("from", previous.name());
        payload.put("to", order.getStatus().name());
        payload.put("by", user.id());
        events.publish("WO_STATUS", order.getEquipmentId(), order.getWoNo(),
                "작업오더 상태 변경 %s → %s".formatted(previous, order.getStatus()), payload);
        return view(order);
    }

    private WorkOrder register(Equipment target, String title, String description, WorkOrderPriority priority,
            WorkOrderType type, String failureMode, String requestedBy, String anomalyEventId, String comment) {
        Instant now = clock.instant();
        WorkOrder order = orders.save(new WorkOrder(numbers.next("WO"), target.getId(), title, description, priority, type,
                failureMode, requestedBy, anomalyEventId, now));
        history.save(new WorkOrderHistory(order.getId(), "CREATE", null, order.getStatus(), requestedBy, now, comment));
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("woNo", order.getWoNo());
        payload.put("type", type.name());
        payload.put("priority", priority.name());
        payload.put("status", order.getStatus().name());
        payload.put("anomalyEventId", anomalyEventId);
        String message = type == WorkOrderType.PDM ? "예지보전 작업오더 초안 생성" : "작업오더 생성";
        events.publish("WO_CREATED", target.getId(), order.getWoNo(), message, payload);
        return order;
    }

    private WorkOrderViews.WorkOrderView view(WorkOrder order) {
        List<WorkOrderViews.HistoryEntry> entries = history.findByWorkOrderIdOrderByChangedAtAscIdAsc(order.getId()).stream()
                .map(WorkOrderViews::of).toList();
        return WorkOrderViews.of(order, entries);
    }

    private WorkOrder require(String woNo) {
        return orders.findByWoNo(woNo).orElseThrow(() -> ApiException.notFound("Work order", woNo));
    }

    static Set<WorkOrderStatus> parseStatuses(String filter) {
        try {
            return Arrays.stream(filter.split(","))
                    .map(String::trim)
                    .filter(token -> !token.isEmpty())
                    .map(token -> WorkOrderStatus.valueOf(token.toUpperCase(Locale.ROOT)))
                    .collect(Collectors.toCollection(() -> EnumSet.noneOf(WorkOrderStatus.class)));
        } catch (IllegalArgumentException unknown) {
            throw ApiException.badRequest("INVALID_STATUS", "Unknown work order status in '" + filter + "'");
        }
    }
}
