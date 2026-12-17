package com.plantax.she.workflow;

import com.plantax.she.moc.MocEvents;
import com.plantax.she.moc.MocService;
import com.plantax.she.moc.MocStatus;
import com.plantax.she.permit.PermitEvents;
import com.plantax.she.permit.PermitService;
import io.camunda.client.CamundaClient;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
@ConditionalOnProperty(name = "plantax.camunda.enabled", havingValue = "true")
public class CamundaWorkflow {

    public static final String MOC_PROCESS_ID = "moc-process";

    private static final Logger log = LoggerFactory.getLogger(CamundaWorkflow.class);
    private static final Duration MESSAGE_TTL = Duration.ofMinutes(5);
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(10);

    private final CamundaClient camunda;
    private final PermitService permits;
    private final MocService mocs;
    private final RiskAssessmentRunner runner;
    private final ExecutorService executor;

    public CamundaWorkflow(CamundaClient camunda, PermitService permits, MocService mocs, RiskAssessmentRunner runner,
            @Qualifier("workflowExecutor") ExecutorService executor) {
        this.camunda = camunda;
        this.permits = permits;
        this.mocs = mocs;
        this.runner = runner;
        this.executor = executor;
    }

    @TransactionalEventListener(fallbackExecution = true)
    public void onPermitCreated(PermitEvents.Created event) {
        executor.execute(() -> {
            try {
                long key = camunda.newCreateInstanceCommand()
                        .bpmnProcessId(PermitMessages.PROCESS_ID)
                        .latestVersion()
                        .variables(Map.of("permitNo", event.permitNo(), "equipmentId", event.equipmentId(),
                                "workType", event.workType().name()))
                        .requestTimeout(REQUEST_TIMEOUT)
                        .send()
                        .join()
                        .getProcessInstanceKey();
                permits.attachProcessInstance(event.permitNo(), Long.toString(key));
                log.info("Started {} instance {} for {}", PermitMessages.PROCESS_ID, key, event.permitNo());
            } catch (RuntimeException unavailable) {
                log.warn("Camunda unavailable for {} ({}); running risk assessment locally", event.permitNo(), unavailable.getMessage());
                runner.run(event.permitNo());
            }
        });
    }

    @TransactionalEventListener(fallbackExecution = true)
    public void onPermitTransitioned(PermitEvents.Transitioned event) {
        PermitMessages.forTransition(event.from(), event.to())
                .ifPresent(message -> publish(message, event.permitNo(), Map.of("status", event.to().name())));
    }

    @TransactionalEventListener(fallbackExecution = true)
    public void onMocCreated(MocEvents.Created event) {
        executor.execute(() -> {
            try {
                long key = camunda.newCreateInstanceCommand()
                        .bpmnProcessId(MOC_PROCESS_ID)
                        .latestVersion()
                        .variables(Map.of("mocNo", event.mocNo(), "changeType", event.changeType().name()))
                        .requestTimeout(REQUEST_TIMEOUT)
                        .send()
                        .join()
                        .getProcessInstanceKey();
                mocs.attachProcessInstance(event.mocNo(), Long.toString(key));
            } catch (RuntimeException unavailable) {
                log.warn("Camunda unavailable for {}: {}", event.mocNo(), unavailable.getMessage());
            }
        });
    }

    @TransactionalEventListener(fallbackExecution = true)
    public void onMocDecided(MocEvents.Decided event) {
        if (event.status() == MocStatus.REJECTED) {
            publish("moc-rejected", event.mocNo(), Map.of("applied", false));
            return;
        }
        publish("moc-approved", event.mocNo(), Map.of("applied", event.applied()));
        if (event.applied()) {
            publish("moc-applied", event.mocNo(), Map.of("applied", true));
        }
    }

    private void publish(String messageName, String correlationKey, Map<String, Object> variables) {
        executor.execute(() -> {
            try {
                camunda.newPublishMessageCommand()
                        .messageName(messageName)
                        .correlationKey(correlationKey)
                        .timeToLive(MESSAGE_TTL)
                        .variables(variables)
                        .requestTimeout(REQUEST_TIMEOUT)
                        .send()
                        .join();
                log.debug("Published {} for {}", messageName, correlationKey);
            } catch (RuntimeException unavailable) {
                log.warn("Publishing {} for {} failed: {}", messageName, correlationKey, unavailable.getMessage());
            }
        });
    }
}
