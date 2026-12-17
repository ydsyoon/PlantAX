package com.plantax.she.workflow;

import static org.assertj.core.api.Assertions.assertThat;

import io.camunda.zeebe.model.bpmn.Bpmn;
import io.camunda.zeebe.model.bpmn.BpmnModelInstance;
import io.camunda.zeebe.model.bpmn.instance.Message;
import io.camunda.zeebe.model.bpmn.instance.Process;
import io.camunda.zeebe.model.bpmn.instance.ServiceTask;
import io.camunda.zeebe.model.bpmn.instance.zeebe.ZeebeSubscription;
import io.camunda.zeebe.model.bpmn.instance.zeebe.ZeebeTaskDefinition;
import java.io.InputStream;
import java.util.Collection;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class BpmnModelTest {

    private static BpmnModelInstance load(String resource) throws Exception {
        try (InputStream stream = BpmnModelTest.class.getClassLoader().getResourceAsStream(resource)) {
            BpmnModelInstance model = Bpmn.readModelFromStream(stream);
            Bpmn.validateModel(model);
            return model;
        }
    }

    @Test
    void ptwProcessDeclaresJobTypeAndCorrelatedMessages() throws Exception {
        BpmnModelInstance model = load(CamundaDeployer.PTW_RESOURCE);

        Process process = model.getModelElementsByType(Process.class).iterator().next();
        assertThat(process.getId()).isEqualTo(PermitMessages.PROCESS_ID);
        assertThat(process.isExecutable()).isTrue();

        Collection<ServiceTask> tasks = model.getModelElementsByType(ServiceTask.class);
        assertThat(tasks).singleElement().satisfies(task ->
                assertThat(task.getSingleExtensionElement(ZeebeTaskDefinition.class).getType()).isEqualTo(PermitMessages.RISK_ASSESSMENT_JOB));

        Collection<Message> messages = model.getModelElementsByType(Message.class);
        Set<String> names = messages.stream().map(Message::getName).collect(Collectors.toSet());
        assertThat(names).contains(PermitMessages.RISK_CONFIRMED, PermitMessages.GAS_TEST_PASSED, PermitMessages.LOTO_VERIFIED,
                PermitMessages.APPROVED, PermitMessages.CLOSED, PermitMessages.REJECTED, PermitMessages.CANCELLED,
                PermitMessages.GAS_TEST_REQUIRED);
        assertThat(messages).allSatisfy(message ->
                assertThat(message.getSingleExtensionElement(ZeebeSubscription.class).getCorrelationKey()).isEqualTo("=permitNo"));
    }

    @Test
    void mocProcessIsValid() throws Exception {
        BpmnModelInstance model = load(CamundaDeployer.MOC_RESOURCE);

        assertThat(model.getModelElementsByType(Process.class).iterator().next().getId()).isEqualTo(CamundaWorkflow.MOC_PROCESS_ID);
        assertThat(model.getModelElementsByType(Message.class)).extracting(Message::getName)
                .contains("moc-approved", "moc-applied", "moc-rejected");
    }
}
