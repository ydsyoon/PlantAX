package com.plantax.gateway.security;

import java.util.List;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.ReactiveSecurityContextHolder;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

@Component
public class UserHeadersGlobalFilter implements GlobalFilter, Ordered {

    public static final String USER_HEADER = "X-User-Id";
    public static final String ROLES_HEADER = "X-User-Roles";

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        return ReactiveSecurityContextHolder.getContext()
                .map(SecurityContext::getAuthentication)
                .map(authentication -> withUserHeaders(exchange, authentication))
                .defaultIfEmpty(withUserHeaders(exchange, null))
                .flatMap(chain::filter);
    }

    static ServerWebExchange withUserHeaders(ServerWebExchange exchange, Authentication authentication) {
        return exchange.mutate().request(request -> request.headers(headers -> {
            headers.remove(USER_HEADER);
            headers.remove(ROLES_HEADER);
            if (authentication instanceof JwtAuthenticationToken token && authentication.isAuthenticated()) {
                headers.set(USER_HEADER, token.getName());
                List<String> roles = KeycloakJwtAuthenticationConverter.realmRoles(token.getToken());
                headers.set(ROLES_HEADER, String.join(",", roles.stream().sorted().toList()));
            }
        })).build();
    }

    @Override
    public int getOrder() {
        return Ordered.HIGHEST_PRECEDENCE + 10;
    }
}
