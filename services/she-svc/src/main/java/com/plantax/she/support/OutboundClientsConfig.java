package com.plantax.she.support;

import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.http.client.ClientHttpRequestFactoryBuilder;
import org.springframework.boot.http.client.HttpClientSettings;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.client.RestClient;

@Configuration(proxyBeanMethods = false)
public class OutboundClientsConfig {

    @Bean
    RestClient ragRestClient(RestClient.Builder builder, @Value("${plantax.rag.url}") String baseUrl,
            @Value("${plantax.rag.read-timeout:90s}") Duration readTimeout) {
        return builder.clone()
                .baseUrl(baseUrl)
                .requestFactory(ClientHttpRequestFactoryBuilder.jdk()
                        .build(HttpClientSettings.defaults().withConnectTimeout(Duration.ofSeconds(3)).withReadTimeout(readTimeout)))
                .build();
    }

    @Bean
    RestClient simRestClient(RestClient.Builder builder, @Value("${plantax.sim.url}") String baseUrl) {
        return builder.clone()
                .baseUrl(baseUrl)
                .requestFactory(ClientHttpRequestFactoryBuilder.jdk()
                        .build(HttpClientSettings.defaults().withConnectTimeout(Duration.ofSeconds(3)).withReadTimeout(Duration.ofSeconds(10))))
                .build();
    }
}
