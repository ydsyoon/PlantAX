package com.plantax.asset.anomaly;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.plantax.asset.equipment.Equipment;
import com.plantax.asset.equipment.EquipmentRepository;
import com.plantax.asset.equipment.EquipmentStatus;
import com.plantax.asset.equipment.Severity;
import com.plantax.asset.workorder.WorkOrder;
import com.plantax.asset.workorder.WorkOrderPriority;
import com.plantax.asset.workorder.WorkOrderService;
import com.plantax.asset.workorder.WorkOrderType;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class AnomalyServiceTest {

    private final AnomalyEventRepository anomalies = mock(AnomalyEventRepository.class);
    private final EquipmentRepository equipmentRepository = mock(EquipmentRepository.class);
    private final WorkOrderService workOrders = mock(WorkOrderService.class);
    private final Clock clock = Clock.fixed(Instant.parse("2026-12-17T01:00:00Z"), ZoneOffset.UTC);
    private final AnomalyService service = new AnomalyService(anomalies, equipmentRepository, workOrders, JsonMapper.builder().build(), clock);
    private final Equipment pump = new Equipment("P-101", "원유 이송 펌프", "PU", "Pump", "CDU-1", "A", EquipmentStatus.RUNNING,
            Instant.parse("2023-01-01T00:00:00Z"));

    @BeforeEach
    void setUp() {
        when(equipmentRepository.findById("P-101")).thenReturn(Optional.of(pump));
    }

    private static AnomalyMessage message(String id, Severity severity, double score, Double rul) {
        return new AnomalyMessage(id, 1765000000000L, 18.1, "P-101", score, 0.6, severity, rul,
                List.of(new AnomalyMessage.Contribution("P-101.VIB", 0.61)), "pump-anomaly@3");
    }

    @Test
    void warningWithoutOpenPdmCreatesDraftAndUpdatesHealth() {
        AnomalyMessage warning = message("e1", Severity.WARNING, 0.82, 29.4);
        WorkOrder created = new WorkOrder("WO-2026-0013", "P-101", "t", "d", WorkOrderPriority.P2, WorkOrderType.PDM, null,
                "ai-anomaly", "e1", clock.instant());
        when(workOrders.hasOpenPredictiveOrder("P-101")).thenReturn(false);
        when(workOrders.createPredictive(eq(pump), eq("e1"), eq(warning))).thenReturn(created);

        Optional<WorkOrder> result = service.ingest(warning);

        assertThat(result).contains(created);
        assertThat(pump.getHealthSeverity()).isEqualTo(Severity.WARNING);
        assertThat(pump.getHealthScore()).isEqualTo(0.82);
        assertThat(pump.getHealthRulHours()).isEqualTo(29.4);
        assertThat(pump.getHealthUpdatedAt()).isEqualTo(Instant.ofEpochMilli(1765000000000L));
        verify(anomalies).save(any(AnomalyEvent.class));
    }

    @Test
    void existingOpenPdmSuppressesNewWorkOrder() {
        when(workOrders.hasOpenPredictiveOrder("P-101")).thenReturn(true);

        assertThat(service.ingest(message("e2", Severity.CRITICAL, 0.93, 8.0))).isEmpty();
        verify(workOrders, never()).createPredictive(any(), anyString(), any());
        assertThat(pump.getHealthSeverity()).isEqualTo(Severity.CRITICAL);
    }

    @Test
    void normalSeverityNeverCreatesWorkOrder() {
        assertThat(service.ingest(message("e3", Severity.NORMAL, 0.2, null))).isEmpty();
        verify(workOrders, never()).createPredictive(any(), anyString(), any());
    }

    @Test
    void duplicateEventIsIgnored() {
        when(anomalies.existsByEventId("dup")).thenReturn(true);

        assertThat(service.ingest(message("dup", Severity.WARNING, 0.8, 20.0))).isEmpty();
        verify(anomalies, never()).save(any());
    }

    @Test
    void decisionRule() {
        assertThat(AnomalyService.requiresWorkOrder(Severity.WARNING, false)).isTrue();
        assertThat(AnomalyService.requiresWorkOrder(Severity.CRITICAL, false)).isTrue();
        assertThat(AnomalyService.requiresWorkOrder(Severity.CRITICAL, true)).isFalse();
        assertThat(AnomalyService.requiresWorkOrder(Severity.NORMAL, false)).isFalse();
    }
}
