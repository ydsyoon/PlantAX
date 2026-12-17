package com.plantax.gateway.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties(prefix = "plantax")
public record GatewayProperties(Auth auth, Cors cors, RateLimit rateLimit) {

    public record Auth(@DefaultValue("keycloak") String mode) {

        public boolean enabled() {
            return !"none".equalsIgnoreCase(mode);
        }
    }

    public record Cors(@DefaultValue({"http://localhost:3000", "http://localhost:3001", "http://localhost:3002", "http://localhost:5173"})
                       List<String> allowedOrigins) {
    }

    public record RateLimit(@DefaultValue("true") boolean enabled,
                            @DefaultValue("200") long capacity,
                            @DefaultValue("100") double refillTokensPerSecond) {
    }
}
