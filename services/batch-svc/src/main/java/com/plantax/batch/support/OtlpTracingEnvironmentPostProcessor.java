package com.plantax.batch.support;

import java.util.HashMap;
import java.util.Map;
import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

public class OtlpTracingEnvironmentPostProcessor implements EnvironmentPostProcessor {

    static final String ENDPOINT_VARIABLE = "OTEL_EXPORTER_OTLP_ENDPOINT";
    static final String PROTOCOL_VARIABLE = "OTEL_EXPORTER_OTLP_PROTOCOL";

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        String endpoint = environment.getProperty(ENDPOINT_VARIABLE);
        Map<String, Object> properties = new HashMap<>();
        properties.put("management.otlp.metrics.export.enabled", "false");
        properties.put("management.logging.export.otlp.enabled", "false");
        if (endpoint == null || endpoint.isBlank()) {
            properties.put("management.tracing.export.otlp.enabled", "false");
        } else {
            String protocol = environment.getProperty(PROTOCOL_VARIABLE, "");
            boolean grpc = protocol.isBlank() ? endpoint.endsWith(":4317") : protocol.trim().equalsIgnoreCase("grpc");
            properties.put("management.tracing.export.otlp.enabled", "true");
            properties.put("management.tracing.sampling.probability", "1.0");
            properties.put("management.opentelemetry.tracing.export.otlp.transport", grpc ? "grpc" : "http");
            properties.put("management.opentelemetry.tracing.export.otlp.endpoint", grpc ? endpoint : endpoint.replaceAll("/+$", "") + "/v1/traces");
        }
        environment.getPropertySources().addFirst(new MapPropertySource("plantaxOtlpTracing", properties));
    }
}
