package com.plantax.asset.support;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
public class OpenApiConfig {

    @Bean
    OpenAPI assetOpenApi() {
        return new OpenAPI().info(new Info()
                .title("PlantAX asset-svc")
                .description("설비마스터(ISO 14224), 작업오더 라이프사이클, 예지보전, 신뢰성 지표")
                .version("0.1.0"));
    }
}
