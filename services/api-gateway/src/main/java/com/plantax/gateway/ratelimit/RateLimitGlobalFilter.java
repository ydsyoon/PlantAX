package com.plantax.gateway.ratelimit;

import com.plantax.gateway.config.GatewayProperties;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.core.io.buffer.DataBuffer;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.server.reactive.ServerHttpResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.ReactiveSecurityContextHolder;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

@Component
public class RateLimitGlobalFilter implements GlobalFilter, Ordered {

    private final RateLimiter rateLimiter;
    private final boolean enabled;

    public RateLimitGlobalFilter(GatewayProperties properties) {
        GatewayProperties.RateLimit config = properties.rateLimit();
        this.enabled = config.enabled();
        this.rateLimiter = new RateLimiter(config.capacity(), config.refillTokensPerSecond(), System::nanoTime);
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        if (!enabled || exchange.getRequest().getPath().value().startsWith("/ws")) {
            return chain.filter(exchange);
        }
        return ReactiveSecurityContextHolder.getContext()
                .map(SecurityContext::getAuthentication)
                .map(authentication -> clientKey(exchange, authentication))
                .defaultIfEmpty(clientKey(exchange, null))
                .flatMap(key -> {
                    RateLimiter.Decision decision = rateLimiter.tryAcquire(key);
                    ServerHttpResponse response = exchange.getResponse();
                    response.getHeaders().set("X-RateLimit-Remaining", Long.toString(decision.remaining()));
                    if (decision.allowed()) {
                        return chain.filter(exchange);
                    }
                    return reject(response, decision);
                });
    }

    private static String clientKey(ServerWebExchange exchange, Authentication authentication) {
        if (authentication instanceof JwtAuthenticationToken token) {
            return "user:" + token.getName();
        }
        InetSocketAddress remote = exchange.getRequest().getRemoteAddress();
        return "ip:" + (remote == null ? "unknown" : remote.getAddress() == null ? remote.getHostString() : remote.getAddress().getHostAddress());
    }

    private static Mono<Void> reject(ServerHttpResponse response, RateLimiter.Decision decision) {
        response.setStatusCode(HttpStatus.TOO_MANY_REQUESTS);
        response.getHeaders().setContentType(MediaType.APPLICATION_JSON);
        response.getHeaders().set("Retry-After", Long.toString(decision.retryAfterSeconds()));
        String body = "{\"code\":\"RATE_LIMITED\",\"message\":\"Too many requests\",\"details\":{\"retryAfterSeconds\":"
                + decision.retryAfterSeconds() + "}}";
        DataBuffer buffer = response.bufferFactory().wrap(body.getBytes(StandardCharsets.UTF_8));
        return response.writeWith(Mono.just(buffer));
    }

    @Override
    public int getOrder() {
        return Ordered.HIGHEST_PRECEDENCE + 20;
    }
}
