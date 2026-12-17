package com.plantax.gateway;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Map;
import reactor.core.publisher.Mono;
import reactor.netty.DisposableServer;
import reactor.netty.http.server.HttpServer;

final class StubBackend {

    static final String ISSUER = "http://localhost:8180/realms/plantax";

    private static StubBackend instance;

    private final RSAKey signingKey;
    private final DisposableServer server;

    private StubBackend() {
        try {
            signingKey = new RSAKeyGenerator(2048).keyID("plantax-test").generate();
        } catch (JOSEException e) {
            throw new IllegalStateException(e);
        }
        String jwks = new JWKSet(signingKey.toPublicJWK()).toString();
        server = HttpServer.create()
                .host("localhost")
                .port(0)
                .route(routes -> routes
                        .get("/jwks", (request, response) -> response.header("Content-Type", "application/json").sendString(Mono.just(jwks)))
                        .ws("/ws", (inbound, outbound) -> outbound.sendString(Mono.just("CONNECTED-FROM-HISTORIAN")))
                        .route(request -> true, (request, response) -> {
                            String user = request.requestHeaders().get("X-User-Id");
                            String roles = request.requestHeaders().get("X-User-Roles");
                            String body = "{\"path\":\"" + request.uri() + "\",\"method\":\"" + request.method().name()
                                    + "\",\"userId\":" + quote(user) + ",\"roles\":" + quote(roles) + "}";
                            return response.header("Content-Type", "application/json").sendString(Mono.just(body));
                        }))
                .bindNow();
    }

    static synchronized StubBackend get() {
        if (instance == null) {
            instance = new StubBackend();
        }
        return instance;
    }

    String baseUrl() {
        return "http://localhost:" + server.port();
    }

    String token(String username, List<String> roles) {
        return token(username, roles, ISSUER, Instant.now().plusSeconds(3600));
    }

    String token(String username, List<String> roles, String issuer, Instant expiresAt) {
        JWTClaimsSet claims = new JWTClaimsSet.Builder()
                .issuer(issuer)
                .subject("sub-" + username)
                .claim("preferred_username", username)
                .claim("realm_access", Map.of("roles", roles))
                .issueTime(Date.from(Instant.now().minusSeconds(60)))
                .expirationTime(Date.from(expiresAt))
                .build();
        SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(signingKey.getKeyID()).build(), claims);
        try {
            jwt.sign(new RSASSASigner(signingKey));
        } catch (JOSEException e) {
            throw new IllegalStateException(e);
        }
        return jwt.serialize();
    }

    private static String quote(String value) {
        return value == null ? "null" : "\"" + value + "\"";
    }
}
