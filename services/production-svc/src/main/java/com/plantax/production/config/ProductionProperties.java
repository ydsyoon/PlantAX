package com.plantax.production.config;

import java.time.Duration;
import java.time.ZoneId;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties(prefix = "plantax.production")
public record ProductionProperties(
        @DefaultValue("http://process-sim:8100") String simUrl,
        @DefaultValue("Asia/Seoul") ZoneId zone,
        @DefaultValue("2.0") double massBalanceThresholdPct,
        @DefaultValue("3.0") double mapeThresholdPct,
        @DefaultValue("6") int mapeWindow,
        @DefaultValue("3") int mapeMinSamples,
        @DefaultValue("30m") Duration retrainCooldown,
        @DefaultValue("2m") Duration labMatchTolerance,
        @DefaultValue("true") boolean createTopics,
        @DefaultValue("true") boolean seedEnabled,
        @DefaultValue("30") int seedDays,
        @DefaultValue("90d") Duration minuteRetention,
        @DefaultValue("30d") Duration predictionRetention) {
}
