import math

import numpy as np
import pytest

from process_sim import physics
from process_sim.engine import SimulationEngine
from process_sim.errors import SimulationError
from process_sim.tags import ALL_TAGS, GAS_TAGS, PROCESS_TAGS, TAGS_BY_NAME

PRODUCT_TAGS = (
    "C-101.LPG_FLOW",
    "C-101.NAPHTHA_FLOW",
    "C-101.KERO_FLOW",
    "C-101.DIESEL_FLOW",
    "C-101.RESID_FLOW",
)


def test_tag_dictionary_matches_spec():
    assert len(PROCESS_TAGS) == 25
    assert len(GAS_TAGS) == 6
    assert len(ALL_TAGS) == 31
    assert TAGS_BY_NAME["P-101.VIB"].noise_sigma == pytest.approx(0.05)
    assert TAGS_BY_NAME["C-101.TOP_TEMP"].noise_sigma == pytest.approx(0.02 * 6.0)
    assert TAGS_BY_NAME["GD-101.O2"].unit == "%"
    assert TAGS_BY_NAME["GD-102.LEL"].unit == "%LEL"


def test_degradation_factor_and_vibration_warning_point():
    assert physics.pump_degradation_factor(0.0) == 0.0
    assert physics.pump_degradation_factor(1.0) == pytest.approx(1.0)
    assert physics.pump_vibration(0.375) == pytest.approx(2.76, abs=0.01)
    assert physics.pump_vibration(1.0) == pytest.approx(7.1)
    assert physics.pump_bearing_temperature(1.0) == pytest.approx(90.0)
    assert physics.pump_motor_current(1.0) == pytest.approx(128.0)


def test_pump_degradation_reaches_warning_30_hours_before_failure(quiet_engine: SimulationEngine):
    quiet_engine.start_pump_degradation(48.0)
    snapshot = quiet_engine.advance_sim_hours(18.0)
    assert quiet_engine.pump_degradation_progress == pytest.approx(0.375)
    assert snapshot.values["P-101.VIB"] == pytest.approx(2.76, abs=0.01)
    assert snapshot.values["P-101.BRG_TEMP"] == pytest.approx(65.0 + 25.0 * 0.149414, abs=1e-3)
    assert snapshot.values["P-101.CURRENT"] == pytest.approx(120.0 + 8.0 * 0.149414, abs=1e-3)
    assert not quiet_engine.pump_tripped


def test_pump_trips_at_full_degradation_and_holds_vibration(noisy_engine: SimulationEngine):
    noisy_engine.start_pump_degradation(48.0)
    noisy_engine.advance_sim_hours(48.0)
    assert noisy_engine.pump_tripped
    for _ in range(5):
        snapshot = noisy_engine.tick()
        assert snapshot.values["P-101.VIB"] == 7.1
        assert snapshot.values["P-101.FLOW"] == 0.0
        assert snapshot.values["C-101.FEED_FLOW"] == 0.0
    state = noisy_engine.state()["scenarios"]["pumpDegradation"]
    assert state["progress"] == 1.0
    assert state["tripped"] is True


def test_pump_repair_restores_normal_operation(quiet_engine: SimulationEngine):
    quiet_engine.start_pump_degradation(10.0)
    quiet_engine.advance_sim_hours(12.0)
    assert quiet_engine.pump_tripped
    state = quiet_engine.repair_pump()
    assert state["scenarios"]["pumpDegradation"] == {
        "active": False,
        "progress": 0.0,
        "durationSimHours": 10.0,
        "tripped": False,
    }
    snapshot = quiet_engine.tick()
    assert snapshot.values["P-101.VIB"] == pytest.approx(2.0)
    assert snapshot.values["P-101.FLOW"] == pytest.approx(450.0)


def test_heater_formulas():
    assert physics.heater_efficiency(4.0) == pytest.approx(88.6)
    assert physics.heater_efficiency(2.0) == pytest.approx(92.0)
    assert physics.heater_efficiency(1.5) == pytest.approx(92.0 - 6.0 * 0.25)
    assert physics.heater_co_ppm(4.0) == pytest.approx(30.0)
    assert physics.heater_co_ppm(1.5) == pytest.approx(30.0 + 2000.0 * 0.09)
    assert physics.heater_flue_temperature(4.0) == pytest.approx(187.0)
    assert physics.heater_fuel_flow(450.0, 4.0) == pytest.approx(9.65, abs=0.01)
    assert physics.heater_fuel_flow(450.0, 2.0) == pytest.approx(9.29, abs=0.01)


def test_o2_setpoint_change_follows_first_order_lag_and_saves_fuel(quiet_engine: SimulationEngine):
    fuel_at_o2_4 = quiet_engine.latest_snapshot.values["H-101.FUEL_FLOW"]
    quiet_engine.apply_setpoints({"H-101.O2_SP": 2.0})
    quiet_engine.advance_sim_hours(10.0 / 60.0)
    assert quiet_engine.o2_percent == pytest.approx(2.0 + 2.0 * math.exp(-1.0), abs=1e-9)
    snapshot = quiet_engine.advance_sim_hours(3.0)
    assert snapshot.values["H-101.O2"] == pytest.approx(2.0, abs=1e-3)
    assert snapshot.values["H-101.EFFICIENCY"] == pytest.approx(92.0, abs=1e-2)
    saving_percent = (1.0 - snapshot.values["H-101.FUEL_FLOW"] / fuel_at_o2_4) * 100.0
    assert saving_percent == pytest.approx(3.7, abs=0.05)


def test_t95_formula_at_nominal_and_with_offsets():
    assert physics.naphtha_t95(121.0, 150.0, 1.5, 450.0) == pytest.approx(168.0)
    assert physics.naphtha_t95(122.0, 151.0, 1.4, 460.0) == pytest.approx(168.0 + 0.9 + 0.6 + 0.4 + 0.2)


def test_bypass_ramps_feed_and_shifts_quality_and_yields(quiet_engine: SimulationEngine):
    baseline_t95 = quiet_engine.true_t95()
    quiet_engine.set_bypass(True)
    halfway = quiet_engine.advance_sim_hours(0.25)
    assert halfway.values["C-101.FEED_FLOW"] == pytest.approx(415.0)
    snapshot = quiet_engine.advance_sim_hours(0.25)
    feed = snapshot.values["C-101.FEED_FLOW"]
    assert feed == pytest.approx(380.0)
    assert snapshot.values["C-101.TOP_TEMP"] == pytest.approx(124.0)
    assert snapshot.values["C-101.NAPHTHA_DRAW_TEMP"] == pytest.approx(154.0)
    assert snapshot.values["C-101.REFLUX_RATIO"] == pytest.approx(1.35)
    assert quiet_engine.true_t95() - baseline_t95 == pytest.approx(4.3, abs=1e-6)
    assert snapshot.values["C-101.NAPHTHA_FLOW"] / feed == pytest.approx(0.14, abs=1e-5)
    assert snapshot.values["C-101.DIESEL_FLOW"] / feed == pytest.approx(0.258, abs=1e-5)
    quiet_engine.set_bypass(False)
    restored = quiet_engine.advance_sim_hours(0.5)
    assert restored.values["C-101.FEED_FLOW"] == pytest.approx(450.0)


@pytest.mark.parametrize("bypass_active", [False, True])
def test_mass_balance_loses_point_three_percent(quiet_engine: SimulationEngine, bypass_active: bool):
    quiet_engine.set_bypass(bypass_active)
    snapshot = quiet_engine.advance_sim_hours(1.0)
    products = sum(snapshot.values[tag] for tag in PRODUCT_TAGS)
    assert products == pytest.approx(snapshot.values["C-101.FEED_FLOW"] * 0.997, abs=1e-3)


def test_meter_fault_biases_resid_indication(quiet_engine: SimulationEngine):
    normal_resid = quiet_engine.tick().values["C-101.RESID_FLOW"]
    quiet_engine.set_meter_fault(True)
    faulty = quiet_engine.tick()
    assert faulty.values["C-101.RESID_FLOW"] == pytest.approx(normal_resid * 1.06, abs=1e-3)
    products = sum(faulty.values[tag] for tag in PRODUCT_TAGS)
    imbalance_percent = (faulty.values["C-101.FEED_FLOW"] - products) / faulty.values["C-101.FEED_FLOW"] * 100.0
    assert imbalance_percent == pytest.approx(0.3 - 45.2 * 0.06, abs=1e-3)
    assert abs(imbalance_percent) > 2.0


def test_lab_samples_every_four_sim_hours(quiet_engine: SimulationEngine):
    assert quiet_engine.latest_lab_sample().sample_id == "LAB-000001"
    quiet_engine.advance_sim_hours(12.0)
    samples = quiet_engine.lab_samples(20)
    assert [sample.sample_id for sample in samples] == ["LAB-000004", "LAB-000003", "LAB-000002", "LAB-000001"]
    assert [sample.sim_clock_h for sample in samples] == [12.0, 8.0, 4.0, 0.0]
    assert samples[0].t95 == pytest.approx(168.0)
    assert quiet_engine.lab_samples(2)[0].sample_id == "LAB-000004"
    assert len(quiet_engine.lab_samples(2)) == 2


def test_lab_cadence_holds_at_max_time_scale(clock):
    engine = SimulationEngine(time_scale=3600.0, wall_clock_ms=clock)
    for _ in range(9):
        engine.tick()
    assert engine.sim_clock_h == pytest.approx(9.0)
    assert engine.latest_lab_sample().sample_id == "LAB-000003"


def test_lab_t95_noise_sigma(clock):
    engine = SimulationEngine(time_scale=3600.0, wall_clock_ms=clock)
    engine.advance_sim_hours(4.0 * 2000)
    residuals = np.array([sample.t95 - 168.0 for sample in engine.lab_samples(2000)])
    assert residuals.std() == pytest.approx(0.4, rel=0.1)
    assert abs(residuals.mean()) < 0.05


def test_gas_leak_profile_rise_hold_decay(clock):
    engine = SimulationEngine(time_scale=30.0, wall_clock_ms=clock, noise_enabled=False)
    engine.start_gas_leak("GD-101", "H2S", 25.0, 60.0)
    base = physics.GAS_BASELINES["H2S"]
    expectations = [
        (2.5, base + (25.0 - base) * 0.5),
        (5.0, 25.0),
        (30.0, 25.0),
        (55.0, 25.0),
        (57.5, base + (25.0 - base) * 0.5),
    ]
    elapsed = 0.0
    for minute, expected in expectations:
        snapshot = engine.step((minute - elapsed) * 60.0)
        elapsed = minute
        assert snapshot.values["GD-101.H2S"] == pytest.approx(expected, abs=1e-3)
        assert snapshot.values["GD-102.H2S"] == pytest.approx(base)
    assert engine.state()["scenarios"]["gasLeaks"][0]["elapsedSimMin"] == pytest.approx(57.5)
    finished = engine.step(2.5 * 60.0)
    assert finished.values["GD-101.H2S"] == pytest.approx(base)
    assert engine.state()["scenarios"]["gasLeaks"] == []


def test_flammable_leak_displaces_oxygen(quiet_engine: SimulationEngine):
    quiet_engine.start_gas_leak("GD-102", "LEL", 50.0, 30.0)
    snapshot = quiet_engine.advance_sim_hours(10.0 / 60.0)
    excess_lel = 50.0 - physics.GAS_BASELINES["LEL"]
    assert snapshot.values["GD-102.LEL"] == pytest.approx(50.0)
    assert snapshot.values["GD-102.O2"] == pytest.approx(20.9 * (1.0 - excess_lel / 100.0 * 0.05), abs=1e-3)
    assert snapshot.values["GD-101.O2"] == pytest.approx(20.9)


def test_oxygen_deficiency_leak(quiet_engine: SimulationEngine):
    quiet_engine.start_gas_leak("GD-101", "O2", 17.0, 20.0)
    snapshot = quiet_engine.advance_sim_hours(10.0 / 60.0)
    assert snapshot.values["GD-101.O2"] == pytest.approx(17.0)


def test_invalid_gas_leak_rejected(quiet_engine: SimulationEngine):
    with pytest.raises(SimulationError) as error:
        quiet_engine.start_gas_leak("GD-999", "H2S", 10.0, 10.0)
    assert error.value.code == "UNKNOWN_DETECTOR"
    with pytest.raises(SimulationError):
        quiet_engine.start_gas_leak("GD-101", "CO", 10.0, 10.0)


def test_noise_is_reproducible_with_seed(clock):
    first = SimulationEngine(seed=42, wall_clock_ms=lambda: 0)
    second = SimulationEngine(seed=42, wall_clock_ms=lambda: 0)
    other = SimulationEngine(seed=7, wall_clock_ms=lambda: 0)
    for _ in range(10):
        a, b, c = first.tick(), second.tick(), other.tick()
    assert a.values == b.values
    assert a.values != c.values


def test_noise_sigma_is_two_percent_of_normal_width(clock):
    engine = SimulationEngine(seed=42, wall_clock_ms=clock)
    samples = {"C-101.TOP_TEMP": [], "H-101.FLUE_TEMP": [], "P-101.VIB": [], "GD-101.H2S": []}
    for _ in range(4000):
        snapshot = engine.tick()
        for name in samples:
            samples[name].append(snapshot.values[name])
    assert np.std(samples["C-101.TOP_TEMP"]) == pytest.approx(0.12, rel=0.1)
    assert np.std(samples["H-101.FLUE_TEMP"]) == pytest.approx(0.6, rel=0.1)
    assert np.std(samples["P-101.VIB"]) == pytest.approx(0.05, rel=0.1)
    assert np.std(samples["GD-101.H2S"]) == pytest.approx(0.02, rel=0.1)


def test_time_scale_controls_sim_time_per_tick(quiet_engine: SimulationEngine):
    quiet_engine.set_time_scale(600)
    before = quiet_engine.sim_time_ms
    snapshot = quiet_engine.tick()
    assert snapshot.sim_time_ms - before == 600_000
    assert snapshot.sim_clock_h == pytest.approx(snapshot.sim_time_ms / 3_600_000)
    for invalid in (0, 0.5, 3601):
        with pytest.raises(SimulationError) as error:
            quiet_engine.set_time_scale(invalid)
        assert error.value.code == "INVALID_TIME_SCALE"


def test_reset_clears_scenarios_and_setpoints(quiet_engine: SimulationEngine):
    quiet_engine.start_pump_degradation(48.0)
    quiet_engine.set_bypass(True)
    quiet_engine.set_meter_fault(True)
    quiet_engine.start_gas_leak("GD-101", "H2S", 25.0, 60.0)
    quiet_engine.apply_setpoints({"H-101.O2_SP": 2.0, "C-101.FEED_SP": 420.0})
    quiet_engine.advance_sim_hours(1.0)
    state = quiet_engine.reset()
    assert state["scenarios"] == {
        "pumpDegradation": {"active": False, "progress": 0.0, "durationSimHours": 48.0, "tripped": False},
        "bypass": {"active": False},
        "gasLeaks": [],
        "meterFault": {"active": False},
    }
    assert state["setpoints"] == {"H-101.O2_SP": 4.0, "C-101.FEED_SP": 450.0}
    assert state["simClockH"] == pytest.approx(1.0)
