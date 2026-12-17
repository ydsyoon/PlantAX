package com.plantax.she.workflow;

import com.plantax.she.permit.PermitEvents;
import java.util.concurrent.ExecutorService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
@ConditionalOnProperty(name = "plantax.camunda.enabled", havingValue = "false", matchIfMissing = true)
public class LocalPermitWorkflow {

    private static final Logger log = LoggerFactory.getLogger(LocalPermitWorkflow.class);

    private final RiskAssessmentRunner runner;
    private final ExecutorService executor;

    public LocalPermitWorkflow(RiskAssessmentRunner runner, @Qualifier("workflowExecutor") ExecutorService executor) {
        this.runner = runner;
        this.executor = executor;
    }

    @TransactionalEventListener(fallbackExecution = true)
    public void onPermitCreated(PermitEvents.Created event) {
        executor.execute(() -> {
            try {
                runner.run(event.permitNo());
            } catch (RuntimeException failure) {
                log.error("Risk assessment for {} failed", event.permitNo(), failure);
            }
        });
    }
}
