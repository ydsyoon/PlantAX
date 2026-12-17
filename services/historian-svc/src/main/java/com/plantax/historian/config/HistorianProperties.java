package com.plantax.historian.config;

import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties(prefix = "plantax.historian")
public record HistorianProperties(
        @DefaultValue("http://process-sim:8100") String simUrl,
        @DefaultValue("5s") Duration rollupGrace,
        @DefaultValue("5s") Duration lateBucketQuietPeriod,
        @DefaultValue("true") boolean createTopics,
        @DefaultValue("*") List<String> wsAllowedOriginPatterns,
        @DefaultValue("50000") int seriesMaxPointsPerTag) {
}
