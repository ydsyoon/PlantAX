package com.plantax.asset;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.plantax.asset.anomaly.AnomalyMessage;
import com.plantax.asset.anomaly.AnomalyService;
import com.plantax.asset.equipment.EquipmentRepository;
import com.plantax.asset.equipment.Severity;
import com.plantax.asset.reliability.ReliabilityCalculator;
import com.plantax.asset.reliability.ReliabilityService;
import com.plantax.asset.support.PlantEventPublisher;
import com.plantax.asset.workorder.WorkOrder;
import com.plantax.asset.workorder.WorkOrderAction;
import com.plantax.asset.workorder.WorkOrderPriority;
import com.plantax.asset.workorder.WorkOrderService;
import com.plantax.asset.workorder.WorkOrderStatus;
import com.plantax.asset.workorder.WorkOrderType;
import com.plantax.asset.workorder.WorkOrderViews;
import com.plantax.common.web.ApiException;
import com.plantax.common.web.CurrentUser;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.oracle.OracleContainer;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class AssetOracleIntegrationTest {

    @Container
    static final OracleContainer ORACLE = new OracleContainer("gvenzl/oracle-free:23.26.4-slim-faststart")
            .withUsername("asset")
            .withPassword("plantax");

    @DynamicPropertySource
    static void oracleProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", ORACLE::getJdbcUrl);
        registry.add("spring.datasource.username", ORACLE::getUsername);
        registry.add("spring.datasource.password", ORACLE::getPassword);
        registry.add("spring.kafka.listener.auto-startup", () -> "false");
        registry.add("spring.kafka.bootstrap-servers", () -> "localhost:1");
    }

    @MockitoBean
    PlantEventPublisher events;

    @Autowired
    MockMvc mvc;

    @Autowired
    EquipmentRepository equipment;

    @Autowired
    AnomalyService anomalyService;

    @Autowired
    WorkOrderService workOrderService;

    @Autowired
    ReliabilityService reliabilityService;

    @Test
    void seedDataIsMigrated() throws Exception {
        assertThat(equipment.findAllByOrderByIdAsc()).extracting("id")
                .containsExactly("C-101", "GD-101", "GD-102", "H-101", "P-101", "P-101B");

        mvc.perform(get("/api/asset/equipment"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[4].id").value("P-101"))
                .andExpect(jsonPath("$[4].iso14224Class").value("PU"))
                .andExpect(jsonPath("$[4].unit").value("CDU-1"))
                .andExpect(jsonPath("$[4].criticality").value("A"))
                .andExpect(jsonPath("$[0].health.severity").value("NORMAL"));

        mvc.perform(get("/api/asset/equipment/P-101"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.maintainableItems.length()").value(8));

        List<ReliabilityCalculator.Result> reliability = reliabilityService.reliability();
        ReliabilityCalculator.Result pump = reliability.stream().filter(r -> r.equipmentId().equals("P-101")).findFirst().orElseThrow();
        assertThat(pump.failures()).isEqualTo(7);
        assertThat(pump.mtbfH()).isGreaterThan(1000.0);
        assertThat(pump.availabilityPct()).isBetween(99.0, 100.0);
        assertThat(reliabilityService.pareto().getFirst().count()).isEqualTo(3);
        assertThat(reliabilityService.pmPlans()).hasSize(9);
    }

    @Test
    void anomalyCreatesSinglePredictiveDraftAndLifecycleRuns() throws Exception {
        AnomalyMessage warning = new AnomalyMessage(UUID.randomUUID().toString(), System.currentTimeMillis(), 18.1, "P-101",
                0.82, 0.6, Severity.WARNING, 29.4, List.of(new AnomalyMessage.Contribution("P-101.VIB", 0.61)), "pump-anomaly@3");

        Optional<WorkOrder> created = anomalyService.ingest(warning);
        Optional<WorkOrder> second = anomalyService.ingest(new AnomalyMessage(UUID.randomUUID().toString(), System.currentTimeMillis(),
                18.6, "P-101", 0.91, 0.6, Severity.CRITICAL, 9.0, List.of(), "pump-anomaly@3"));

        assertThat(created).isPresent();
        assertThat(second).isEmpty();
        WorkOrder order = created.get();
        assertThat(order.getWoNo()).matches("WO-\\d{4}-\\d{4}");
        assertThat(order.getType()).isEqualTo(WorkOrderType.PDM);
        assertThat(order.getPriority()).isEqualTo(WorkOrderPriority.P2);
        assertThat(order.getStatus()).isEqualTo(WorkOrderStatus.DRAFT);
        assertThat(equipment.findById("P-101").orElseThrow().getHealthSeverity()).isEqualTo(Severity.CRITICAL);

        mvc.perform(get("/api/asset/equipment/P-101/anomalies").param("hours", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].workOrderNo").value(order.getWoNo()))
                .andExpect(jsonPath("$[0].contributions[0].tag").value("P-101.VIB"));

        CurrentUser maintainer = new CurrentUser("mt1", Set.of("MAINTAINER"));
        CurrentUser operator = new CurrentUser("op1", Set.of("OPERATOR"));
        workOrderService.transition(order.getWoNo(), WorkOrderAction.SUBMIT, null, maintainer);
        workOrderService.transition(order.getWoNo(), WorkOrderAction.PLAN, "자재 확보", maintainer);
        assertThatThrownBy(() -> workOrderService.transition(order.getWoNo(), WorkOrderAction.APPROVE, null, operator))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.code()).isEqualTo("FORBIDDEN"));
        workOrderService.transition(order.getWoNo(), WorkOrderAction.APPROVE, null, maintainer);
        workOrderService.transition(order.getWoNo(), WorkOrderAction.START, null, maintainer);
        assertThatThrownBy(() -> workOrderService.transition(order.getWoNo(), WorkOrderAction.CANCEL, null, maintainer))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.code()).isEqualTo("INVALID_STATE"));
        workOrderService.transition(order.getWoNo(), WorkOrderAction.COMPLETE, "베어링 교체", maintainer);
        WorkOrderViews.WorkOrderView evaluated = workOrderService.transition(order.getWoNo(), WorkOrderAction.EVALUATE, null, maintainer);

        assertThat(evaluated.status()).isEqualTo(WorkOrderStatus.EVALUATED);
        assertThat(evaluated.history()).extracting(WorkOrderViews.HistoryEntry::to)
                .containsExactly("DRAFT", "REQUESTED", "PLANNED", "APPROVED", "IN_PROGRESS", "COMPLETED", "EVALUATED");
        assertThat(evaluated.history().get(2).comment()).isEqualTo("자재 확보");
        assertThat(evaluated.allowedActions()).isEmpty();
        assertThat(workOrderService.hasOpenPredictiveOrder("P-101")).isFalse();
        assertThat(reliabilityService.dailyStats(LocalDate.now(com.plantax.asset.support.PlantClock.PLANT_ZONE)).woOpened()).isGreaterThanOrEqualTo(1);

        WorkOrderViews.WorkOrderView manual = workOrderService.create(new WorkOrderViews.CreateRequest("H-101", "버너 점검", null,
                WorkOrderPriority.P3, WorkOrderType.PM, null), maintainer);
        assertThat(Integer.parseInt(manual.woNo().substring(8))).isEqualTo(Integer.parseInt(order.getWoNo().substring(8)) + 1);
    }
}
