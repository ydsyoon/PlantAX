package com.plantax.she.workflow;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
public class WorkflowConfig {

    @Bean(destroyMethod = "close")
    ExecutorService workflowExecutor() {
        return Executors.newThreadPerTaskExecutor(Thread.ofVirtual().name("ptw-workflow-", 0).factory());
    }
}
