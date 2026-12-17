package com.plantax.batch.support;

import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.http.client.ClientHttpRequestFactoryBuilder;
import org.springframework.boot.http.client.HttpClientSettings;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.client.RestClient;

@Configuration(proxyBeanMethods = false)
public class UpstreamClientsConfig {

    private static RestClient client(RestClient.Builder builder, String baseUrl, Duration readTimeout) {
        return builder.clone()
                .baseUrl(baseUrl)
                .requestFactory(ClientHttpRequestFactoryBuilder.jdk()
                        .build(HttpClientSettings.defaults().withConnectTimeout(Duration.ofSeconds(2)).withReadTimeout(readTimeout)))
                .build();
    }

    @Bean
    RestClient productionClient(RestClient.Builder builder, @Value("${plantax.upstream.production-url}") String url,
            @Value("${plantax.upstream.read-timeout:10s}") Duration timeout) {
        return client(builder, url, timeout);
    }

    @Bean
    RestClient assetClient(RestClient.Builder builder, @Value("${plantax.upstream.asset-url}") String url,
            @Value("${plantax.upstream.read-timeout:10s}") Duration timeout) {
        return client(builder, url, timeout);
    }

    @Bean
    RestClient sheClient(RestClient.Builder builder, @Value("${plantax.upstream.she-url}") String url,
            @Value("${plantax.upstream.read-timeout:10s}") Duration timeout) {
        return client(builder, url, timeout);
    }

    @Bean
    RestClient historianClient(RestClient.Builder builder, @Value("${plantax.upstream.historian-url}") String url,
            @Value("${plantax.upstream.read-timeout:10s}") Duration timeout) {
        return client(builder, url, timeout);
    }
}
