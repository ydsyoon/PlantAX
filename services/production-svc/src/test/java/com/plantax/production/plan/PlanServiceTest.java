package com.plantax.production.plan;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.plantax.common.web.ApiException;
import java.util.Map;
import org.junit.jupiter.api.Test;

class PlanServiceTest {

    @Test
    void normalizesProductNames() {
        assertThat(PlanService.normalizeTargets(Map.of("naphtha", 1620d))).containsExactly(Map.entry("NAPHTHA", 1620d));
        assertThat(PlanService.normalizeTargets(null)).isEmpty();
    }

    @Test
    void rejectsUnknownProductsAndNegativeTargets() {
        assertThatThrownBy(() -> PlanService.normalizeTargets(Map.of("JET", 1d)))
                .isInstanceOf(ApiException.class)
                .extracting(e -> ((ApiException) e).code()).isEqualTo("INVALID_PRODUCT");
        assertThatThrownBy(() -> PlanService.normalizeTargets(Map.of("LPG", -1d)))
                .isInstanceOf(ApiException.class)
                .extracting(e -> ((ApiException) e).code()).isEqualTo("INVALID_TARGET");
    }
}
