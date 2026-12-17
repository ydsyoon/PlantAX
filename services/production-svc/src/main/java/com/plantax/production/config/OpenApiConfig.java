package com.plantax.production.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

    @Bean
    OpenAPI productionOpenApi() {
        return new OpenAPI().info(new Info()
                .title("PlantAX production-svc")
                .version("0.1.0")
                .description("CDU production results, mass balance, production plans and soft-sensor verification"));
    }
}
