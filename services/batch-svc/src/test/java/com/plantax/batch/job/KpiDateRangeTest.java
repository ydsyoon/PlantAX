package com.plantax.batch.job;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.plantax.common.web.ApiException;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

class KpiDateRangeTest {

    private static final LocalDate TODAY = LocalDate.parse("2026-12-17");

    @Test
    void defaultsToYesterday() {
        assertThat(KpiDateRange.resolve(null, null, TODAY)).containsExactly(LocalDate.parse("2026-12-16"));
    }

    @Test
    void backfillsEndingAtTheGivenDate() {
        assertThat(KpiDateRange.resolve("2026-12-10", "3", TODAY))
                .containsExactly(LocalDate.parse("2026-12-08"), LocalDate.parse("2026-12-09"), LocalDate.parse("2026-12-10"));
    }

    @Test
    void rejectsInvalidInput() {
        assertThatThrownBy(() -> KpiDateRange.resolve("16/12/2026", null, TODAY))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.code()).isEqualTo("INVALID_DATE"));
        assertThatThrownBy(() -> KpiDateRange.resolve("2026-12-18", null, TODAY))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.code()).isEqualTo("INVALID_DATE"));
        assertThatThrownBy(() -> KpiDateRange.resolve(null, "0", TODAY))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.code()).isEqualTo("INVALID_DAYS"));
        assertThatThrownBy(() -> KpiDateRange.resolve(null, "400", TODAY))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.code()).isEqualTo("INVALID_DAYS"));
    }
}
