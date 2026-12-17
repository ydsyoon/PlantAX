package com.plantax.gateway;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.reactive.server.WebTestClient;
import org.springframework.web.reactive.socket.WebSocketMessage;
import org.springframework.web.reactive.socket.client.ReactorNettyWebSocketClient;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class GatewaySecurityTest {

    private static final Map<String, List<String>> USERS = Map.of(
            "op1", List.of("OPERATOR", "default-roles-plantax"),
            "mt1", List.of("MAINTAINER"),
            "sm1", List.of("SAFETY_MANAGER"),
            "pa1", List.of("PERMIT_AUTHORITY"),
            "admin1", List.of("OPERATOR", "MAINTAINER", "SAFETY_MANAGER", "PERMIT_AUTHORITY", "ADMIN"));

    @LocalServerPort
    int port;

    WebTestClient client;

    @DynamicPropertySource
    static void routes(DynamicPropertyRegistry registry) {
        GatewayTestSupport.registerStubRoutes(registry);
        registry.add("plantax.auth.mode", () -> "keycloak");
    }

    @BeforeEach
    void setUp() {
        client = WebTestClient.bindToServer().baseUrl("http://localhost:" + port).build();
    }

    static Stream<Arguments> authorizationMatrix() {
        return Stream.of(
                Arguments.of("GET", "/api/production/kpi/today", "op1", 200),
                Arguments.of("GET", "/api/she/permits", "mt1", 200),
                Arguments.of("GET", "/api/historian/series", "pa1", 200),
                Arguments.of("POST", "/api/sim/scenarios/bypass", "op1", 200),
                Arguments.of("POST", "/api/sim/scenarios/bypass", "admin1", 200),
                Arguments.of("POST", "/api/sim/scenarios/bypass", "mt1", 403),
                Arguments.of("POST", "/api/sim/setpoints", "sm1", 403),
                Arguments.of("POST", "/api/she/permits/PTW-2026-0001/approve", "pa1", 200),
                Arguments.of("POST", "/api/she/permits/PTW-2026-0001/approve", "admin1", 200),
                Arguments.of("POST", "/api/she/permits/PTW-2026-0001/approve", "sm1", 403),
                Arguments.of("POST", "/api/she/permits/PTW-2026-0001/approve", "op1", 403),
                Arguments.of("POST", "/api/she/permits/PTW-2026-0001/reject", "pa1", 200),
                Arguments.of("POST", "/api/she/permits/PTW-2026-0001/reject", "mt1", 403),
                Arguments.of("POST", "/api/she/permits/PTW-2026-0001/risk-assessment/confirm", "sm1", 200),
                Arguments.of("POST", "/api/she/permits/PTW-2026-0001/risk-assessment/confirm", "admin1", 200),
                Arguments.of("POST", "/api/she/permits/PTW-2026-0001/risk-assessment/confirm", "pa1", 403),
                Arguments.of("POST", "/api/she/mocs/12/approve", "sm1", 200),
                Arguments.of("POST", "/api/she/mocs/12/approve", "op1", 403),
                Arguments.of("POST", "/api/she/permits", "mt1", 200),
                Arguments.of("POST", "/api/she/permits/PTW-2026-0001/gas-tests", "op1", 200),
                Arguments.of("POST", "/api/asset/work-orders/WO-2026-0001/transition", "mt1", 200),
                Arguments.of("POST", "/api/asset/work-orders/WO-2026-0001/transition", "op1", 200),
                Arguments.of("POST", "/api/production/plans", "op1", 200),
                Arguments.of("PUT", "/api/production/plans/2026-12-17", "op1", 200),
                Arguments.of("DELETE", "/api/production/plans/2026-12-17", "admin1", 200),
                Arguments.of("POST", "/api/ai/rag/ask", "op1", 200));
    }

    @ParameterizedTest(name = "{0} {1} as {2} -> {3}")
    @MethodSource("authorizationMatrix")
    void enforcesRoleMatrix(String method, String path, String user, int expectedStatus) {
        client.method(HttpMethod.valueOf(method)).uri(path)
                .headers(h -> h.setBearerAuth(StubBackend.get().token(user, USERS.get(user))))
                .exchange()
                .expectStatus().isEqualTo(expectedStatus);
    }

    @ParameterizedTest(name = "{0} {1} without token -> 401")
    @MethodSource("authorizationMatrix")
    void rejectsAnonymousRequests(String method, String path, String user, int ignored) {
        client.method(HttpMethod.valueOf(method)).uri(path)
                .exchange()
                .expectStatus().isUnauthorized();
    }

    @Test
    void injectsUserHeadersAndStripsClientSuppliedOnes() {
        client.get().uri("/api/production/kpi/today")
                .headers(h -> {
                    h.setBearerAuth(StubBackend.get().token("op1", USERS.get("op1")));
                    h.set("X-User-Id", "intruder");
                    h.set("X-User-Roles", "ADMIN");
                })
                .exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.path").isEqualTo("/api/production/kpi/today")
                .jsonPath("$.userId").isEqualTo("op1")
                .jsonPath("$.roles").isEqualTo("OPERATOR,default-roles-plantax");
    }

    @Test
    void keepsPathPrefixWhenRouting() {
        client.get().uri("/api/historian/series?tags=P-101.VIB&bucket=10s")
                .headers(h -> h.setBearerAuth(StubBackend.get().token("mt1", USERS.get("mt1"))))
                .exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.path").isEqualTo("/api/historian/series?tags=P-101.VIB&bucket=10s");
    }

    @Test
    void rejectsTokenFromForeignIssuer() {
        String token = StubBackend.get().token("op1", USERS.get("op1"), "http://evil.example/realms/plantax", Instant.now().plusSeconds(600));
        client.get().uri("/api/production/kpi/today")
                .headers(h -> h.setBearerAuth(token))
                .exchange()
                .expectStatus().isUnauthorized();
    }

    @Test
    void rejectsExpiredToken() {
        String token = StubBackend.get().token("op1", USERS.get("op1"), StubBackend.ISSUER, Instant.now().minusSeconds(600));
        client.get().uri("/api/production/kpi/today")
                .headers(h -> h.setBearerAuth(token))
                .exchange()
                .expectStatus().isUnauthorized();
    }

    @Test
    void proxiesWebSocketWithoutToken() {
        assertThat(openWebSocket(new HttpHeaders())).isEqualTo("CONNECTED-FROM-HISTORIAN");
    }

    @ParameterizedTest
    @ValueSource(strings = {"http://localhost:3000", "http://localhost:3001", "http://localhost:3002"})
    void proxiesWebSocketFromBrowserOrigins(String origin) {
        HttpHeaders headers = new HttpHeaders();
        headers.setOrigin(origin);
        assertThat(openWebSocket(headers)).isEqualTo("CONNECTED-FROM-HISTORIAN");
    }

    @Test
    void rejectsWebSocketFromUnknownOrigin() {
        HttpHeaders headers = new HttpHeaders();
        headers.setOrigin("http://evil.example");
        assertThatThrownBy(() -> openWebSocket(headers)).hasMessageContaining("403");
    }

    private String openWebSocket(HttpHeaders headers) {
        AtomicReference<String> received = new AtomicReference<>();
        new ReactorNettyWebSocketClient()
                .execute(URI.create("ws://localhost:" + port + "/ws"), headers, session -> session.receive()
                        .take(1)
                        .map(WebSocketMessage::getPayloadAsText)
                        .doOnNext(received::set)
                        .then())
                .block(Duration.ofSeconds(10));
        return received.get();
    }

    @Test
    void healthIsPublic() {
        client.get().uri("/actuator/health").exchange().expectStatus().isOk();
    }

    @Test
    void allowsCorsPreflightFromConsoleOrigin() {
        client.options().uri("/api/she/permits")
                .header("Origin", "http://localhost:3000")
                .header("Access-Control-Request-Method", "POST")
                .header("Access-Control-Request-Headers", "authorization,content-type")
                .exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals("Access-Control-Allow-Origin", "http://localhost:3000");
    }

    @Test
    void rejectsCorsPreflightFromUnknownOrigin() {
        client.options().uri("/api/she/permits")
                .header("Origin", "http://evil.example")
                .header("Access-Control-Request-Method", "POST")
                .exchange()
                .expectStatus().isForbidden();
    }
}
