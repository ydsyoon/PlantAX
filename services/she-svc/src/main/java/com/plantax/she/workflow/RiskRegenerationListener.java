package com.plantax.she.workflow;

import com.plantax.she.permit.PermitEvents;
import java.util.concurrent.ExecutorService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
public class RiskRegenerationListener {

    private static final Logger log = LoggerFactory.getLogger(RiskRegenerationListener.class);

    private final RiskAssessmentRunner runner;
    private final ExecutorService executor;

    public RiskRegenerationListener(RiskAssessmentRunner runner, @Qualifier("workflowExecutor") ExecutorService executor) {
        this.runner = runner;
        this.executor = executor;
    }

    @TransactionalEventListener(fallbackExecution = true)
    public void onRegenerationRequested(PermitEvents.RiskRegenerationRequested event) {
        executor.execute(() -> {
            try {
                runner.run(event.permitNo());
            } catch (RuntimeException failure) {
                log.error("Risk assessment regeneration for {} failed", event.permitNo(), failure);
            }
        });
    }
}
