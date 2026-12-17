package com.plantax.historian.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

    @Bean
    OpenAPI historianOpenApi() {
        return new OpenAPI().info(new Info()
                .title("PlantAX historian-svc")
                .version("0.1.0")
                .description("TimescaleDB tag historian, event log and live STOMP feed"));
    }
}
