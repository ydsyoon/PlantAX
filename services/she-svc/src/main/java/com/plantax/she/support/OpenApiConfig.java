package com.plantax.she.support;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
public class OpenApiConfig {

    @Bean
    OpenAPI sheOpenApi() {
        return new OpenAPI().info(new Info()
                .title("PlantAX she-svc")
                .description("작업허가(PTW)·가스측정·LOTO·SIMOPS, 가스감지기 경보, PPE 이벤트, 사고·MOC")
                .version("0.1.0"));
    }
}
