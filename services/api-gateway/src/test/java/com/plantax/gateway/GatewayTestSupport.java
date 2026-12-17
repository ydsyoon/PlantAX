package com.plantax.gateway;

import java.util.List;
import org.springframework.test.context.DynamicPropertyRegistry;

final class GatewayTestSupport {

    private static final List<String> ROUTES = List.of("sim", "historian", "production", "asset", "she", "batch",
            "ai-anomaly", "ai-softsensor", "ai-energy", "ai-rag", "ai-vision");

    private GatewayTestSupport() {
    }

    static void registerStubRoutes(DynamicPropertyRegistry registry) {
        StubBackend stub = StubBackend.get();
        ROUTES.forEach(route -> registry.add("plantax.routes." + route, stub::baseUrl));
        registry.add("spring.security.oauth2.resourceserver.jwt.jwk-set-uri", () -> stub.baseUrl() + "/jwks");
        registry.add("spring.security.oauth2.resourceserver.jwt.issuer-uri", () -> StubBackend.ISSUER);
    }
}
