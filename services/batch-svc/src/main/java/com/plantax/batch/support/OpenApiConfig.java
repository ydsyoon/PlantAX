package com.plantax.batch.support;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
public class OpenApiConfig {

    @Bean
    OpenAPI batchOpenApi() {
        return new OpenAPI().info(new Info()
                .title("PlantAX batch-svc")
                .description("Spring Batch 일일 KPI 집계·보존 정리 잡, KPI·일일 생산보고 API")
                .version("0.1.0"));
    }
}
