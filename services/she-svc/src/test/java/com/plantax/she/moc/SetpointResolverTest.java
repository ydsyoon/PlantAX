package com.plantax.she.moc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.plantax.common.web.ApiException;
import org.junit.jupiter.api.Test;

class SetpointResolverTest {

    @Test
    void explicitAssignmentWins() {
        assertThat(SetpointResolver.resolve(null, "H-101", "H-101.O2_SP=2.0")).isEqualTo(new SetpointResolver.Setpoint("H-101.O2_SP", 2.0));
    }

    @Test
    void defaultTagByEquipment() {
        assertThat(SetpointResolver.resolve(null, "H-101", "2.0 %")).isEqualTo(new SetpointResolver.Setpoint("H-101.O2_SP", 2.0));
        assertThat(SetpointResolver.resolve(null, "C-101", "455")).isEqualTo(new SetpointResolver.Setpoint("C-101.FEED_SP", 455.0));
        assertThat(SetpointResolver.resolve("C-101.FEED_SP", "H-101", "430")).isEqualTo(new SetpointResolver.Setpoint("C-101.FEED_SP", 430.0));
    }

    @Test
    void unresolvableSetpointIs422() {
        assertThatThrownBy(() -> SetpointResolver.resolve(null, "GD-101", "5"))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.code()).isEqualTo("SETPOINT_UNRESOLVED");
                    assertThat(ex.status().value()).isEqualTo(422);
                });
        assertThatThrownBy(() -> SetpointResolver.resolve(null, "H-101", "lower"))
                .isInstanceOf(ApiException.class);
    }
}
