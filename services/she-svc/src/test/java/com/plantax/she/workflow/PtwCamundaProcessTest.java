package com.plantax.she.workflow;

import static io.camunda.process.test.api.CamundaAssert.assertThatProcessInstance;
import static io.camunda.process.test.api.assertions.ProcessInstanceSelectors.byKey;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;

import com.plantax.common.web.ApiException;
import com.plantax.common.web.CurrentUser;
import com.plantax.she.permit.LotoPoint;
import com.plantax.she.permit.PermitService;
import com.plantax.she.permit.PermitStatus;
import com.plantax.she.permit.PermitViews;
import com.plantax.she.permit.WorkType;
import com.plantax.she.support.PlantEventPublisher;
import io.camunda.process.test.api.CamundaAssert;
import io.camunda.process.test.api.CamundaSpringProcessTest;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.oracle.OracleContainer;

@SpringBootTest(properties = {
        "plantax.camunda.enabled=true",
        "camunda.client.enabled=true",
        "plantax.camunda.deploy-attempts=0",
        "spring.kafka.listener.auto-startup=false",
        "spring.kafka.bootstrap-servers=localhost:1",
        "plantax.rag.url=http://localhost:1",
        "plantax.sim.url=http://localhost:1"
})
@CamundaSpringProcessTest
class PtwCamundaProcessTest {

    static final OracleContainer ORACLE = new OracleContainer("gvenzl/oracle-free:23.26.4-slim-faststart")
            .withUsername("she")
            .withPassword("plantax");

    static {
        ORACLE.start();
    }

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", ORACLE::getJdbcUrl);
        registry.add("spring.datasource.username", ORACLE::getUsername);
        registry.add("spring.datasource.password", ORACLE::getPassword);
    }

    @MockitoBean
    PlantEventPublisher events;

    @Autowired
    CamundaDeployer deployer;

    @Autowired
    PermitService permits;

    @Autowired
    JdbcClient jdbc;

    private final CurrentUser maintainer = new CurrentUser("mt1", Set.of("MAINTAINER"));
    private final CurrentUser safetyManager = new CurrentUser("sm1", Set.of("SAFETY_MANAGER"));
    private final CurrentUser authority = new CurrentUser("pa1", Set.of("PERMIT_AUTHORITY"));

    @BeforeEach
    void deployProcesses() {
        CamundaAssert.setAssertionTimeout(Duration.ofSeconds(30));
        assertThat(deployer.deploy().getProcesses()).extracting("bpmnProcessId")
                .containsExactlyInAnyOrder(PermitMessages.PROCESS_ID, CamundaWorkflow.MOC_PROCESS_ID);
    }

    private long createAndAwaitAssessment(String equipmentId, Instant start) {
        String permitNo = permits.create(new PermitViews.CreateRequest(equipmentId, WorkType.COLD, "밸브 교체",
                start.toString(), start.plus(Duration.ofHours(2)).toString(), null), maintainer).permitNo();
        await().atMost(Duration.ofSeconds(60)).until(() -> permits.detail(permitNo).status() == PermitStatus.RISK_ASSESSED
                && permits.detail(permitNo).processInstanceKey() != null);
        lastPermitNo = permitNo;
        return Long.parseLong(permits.detail(permitNo).processInstanceKey());
    }

    private String lastPermitNo;

    @Test
    void permitDrivesPtwProcessToCompletion() {
        long key = createAndAwaitAssessment("P-101", Instant.now().plus(Duration.ofHours(30)));
        String permitNo = lastPermitNo;

        assertThatProcessInstance(byKey(key))
                .hasCompletedElements("ptw-risk-assessment-task")
                .hasActiveElements("ptw-risk-confirmed-event");
        assertThat(permits.detail(permitNo).riskAssessment().model()).isEqualTo("template");

        permits.confirmRiskAssessment(permitNo, safetyManager);
        assertThatProcessInstance(byKey(key)).hasActiveElements("ptw-gas-test-passed-event");
        permits.recordGasTest(permitNo, new PermitViews.GasTestRequest(0.1, 0.2, 20.9, "sm1", "PORTABLE-01"), safetyManager);
        assertThatProcessInstance(byKey(key)).hasActiveElements("ptw-loto-verified-event");
        permits.registerLoto(permitNo, new PermitViews.LotoRequest(
                List.of(new PermitViews.LotoPointRequest("P-101-MV-01", LotoPoint.IsolationType.VALVE, "L-9001")), "op1"), maintainer);
        assertThatProcessInstance(byKey(key)).hasActiveElements("await-approval");
        jdbc.sql("UPDATE GAS_TEST SET MEASURED_AT = SYSTIMESTAMP - INTERVAL '3' HOUR WHERE PERMIT_ID = (SELECT ID FROM PERMIT WHERE PERMIT_NO = :no)")
                .param("no", permitNo).update();
        assertThatThrownBy(() -> permits.approve(permitNo, authority))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.code()).isEqualTo("GAS_TEST_REQUIRED"));
        assertThatProcessInstance(byKey(key)).hasActiveElements("ptw-gas-retest-passed-event");
        permits.recordGasTest(permitNo, new PermitViews.GasTestRequest(0.1, 0.1, 20.9, "sm1", "PORTABLE-01"), safetyManager);
        assertThatProcessInstance(byKey(key)).hasCompletedElements("ptw-gas-retest-passed-event").hasActiveElements("await-approval");
        permits.approve(permitNo, authority);
        assertThatProcessInstance(byKey(key)).hasActiveElements("ptw-closed-event");
        permits.start(permitNo, maintainer);
        permits.close(permitNo, authority);

        assertThatProcessInstance(byKey(key))
                .isCompleted()
                .hasCompletedElementsInOrder("ptw-requested", "ptw-risk-assessment-task", "ptw-risk-confirmed-event",
                        "ptw-gas-test-passed-event", "ptw-loto-verified-event", "ptw-gas-test-required-event",
                        "ptw-gas-retest-passed-event", "ptw-approved-event", "ptw-closed-event", "ptw-completed");
    }

    @Test
    void cancellationTerminatesThroughEventSubprocess() {
        long key = createAndAwaitAssessment("C-101", Instant.now().plus(Duration.ofHours(50)));

        permits.cancel(lastPermitNo, "일정 변경", maintainer);

        assertThatProcessInstance(byKey(key))
                .isCompleted()
                .hasCompletedElements("ptw-cancelled-start", "ptw-cancelled-end")
                .hasTerminatedElements("ptw-risk-confirmed-event");
    }
}
