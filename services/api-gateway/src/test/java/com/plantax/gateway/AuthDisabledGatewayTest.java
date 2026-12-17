package com.plantax.gateway;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.reactive.server.WebTestClient;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AuthDisabledGatewayTest {

    @LocalServerPort
    int port;

    WebTestClient client;

    @DynamicPropertySource
    static void routes(DynamicPropertyRegistry registry) {
        GatewayTestSupport.registerStubRoutes(registry);
        registry.add("plantax.auth.mode", () -> "none");
    }

    @BeforeEach
    void setUp() {
        client = WebTestClient.bindToServer().baseUrl("http://localhost:" + port).build();
    }

    @Test
    void allowsPrivilegedCallsWithoutToken() {
        client.post().uri("/api/sim/scenarios/pump-degradation")
                .exchange()
                .expectStatus().isOk();
    }

    @Test
    void stripsClientSuppliedIdentityHeaders() {
        client.get().uri("/api/asset/equipment")
                .header("X-User-Id", "intruder")
                .header("X-User-Roles", "ADMIN")
                .exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.userId").isEmpty()
                .jsonPath("$.roles").isEmpty();
    }
}
