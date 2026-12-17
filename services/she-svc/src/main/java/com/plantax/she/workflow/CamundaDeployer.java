package com.plantax.she.workflow;

import io.camunda.client.CamundaClient;
import io.camunda.client.api.response.DeploymentEvent;
import java.time.Duration;
import java.util.concurrent.ExecutorService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "plantax.camunda.enabled", havingValue = "true")
public class CamundaDeployer {

    public static final String PTW_RESOURCE = "bpmn/ptw-process.bpmn";
    public static final String MOC_RESOURCE = "bpmn/moc-process.bpmn";

    private static final Logger log = LoggerFactory.getLogger(CamundaDeployer.class);

    private final CamundaClient camunda;
    private final ExecutorService executor;
    private final int attempts;
    private final Duration retryDelay;

    public CamundaDeployer(CamundaClient camunda, @Qualifier("workflowExecutor") ExecutorService executor,
            @Value("${plantax.camunda.deploy-attempts:20}") int attempts,
            @Value("${plantax.camunda.deploy-retry-delay:15s}") Duration retryDelay) {
        this.camunda = camunda;
        this.executor = executor;
        this.attempts = attempts;
        this.retryDelay = retryDelay;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void deployOnStartup() {
        executor.execute(this::deployWithRetry);
    }

    public DeploymentEvent deploy() {
        return camunda.newDeployResourceCommand()
                .addResourceFromClasspath(PTW_RESOURCE)
                .addResourceFromClasspath(MOC_RESOURCE)
                .send()
                .join();
    }

    private void deployWithRetry() {
        for (int attempt = 1; attempt <= attempts; attempt++) {
            try {
                DeploymentEvent deployment = deploy();
                deployment.getProcesses().forEach(process -> log.info("Deployed {} version {} (key {})",
                        process.getBpmnProcessId(), process.getVersion(), process.getProcessDefinitionKey()));
                return;
            } catch (RuntimeException unavailable) {
                log.warn("BPMN deployment attempt {}/{} failed: {}", attempt, attempts, unavailable.getMessage());
                try {
                    Thread.sleep(retryDelay);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    return;
                }
            }
        }
    }
}
