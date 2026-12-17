import numpy as np
import pytest

from plantax_ai_common import synthetic


def test_degradation_curve_spec_points():
    assert synthetic.pump_vibration(0.0) == pytest.approx(2.0)
    assert synthetic.pump_vibration(1.0) == pytest.approx(7.1)
    assert synthetic.pump_vibration(0.375) == pytest.approx(2.76, abs=0.01)
    assert synthetic.pump_bearing_temperature(1.0) == pytest.approx(90.0)
    assert synthetic.pump_motor_current(1.0) == pytest.approx(128.0)


def test_inverse_degradation_curve_roundtrip():
    progress = np.linspace(0.0, 1.0, 21)
    recovered = synthetic.inverse_degradation_curve(synthetic.degradation_curve(progress))
    assert np.allclose(recovered, progress, atol=1e-3)


def test_heater_physics_matches_spec_economics():
    assert synthetic.heater_efficiency(4.0) == pytest.approx(88.6)
    assert synthetic.heater_efficiency(2.0) == pytest.approx(92.0)
    assert synthetic.heater_efficiency(1.5) == pytest.approx(90.5)
    assert synthetic.heater_co(4.0) == pytest.approx(30.0)
    assert synthetic.heater_co(1.5) == pytest.approx(210.0)
    assert synthetic.heater_flue_temperature(4.0) == pytest.approx(187.0)
    fuel_now = synthetic.heater_fuel_flow(450.0, synthetic.heater_efficiency(4.0))
    fuel_best = synthetic.heater_fuel_flow(450.0, synthetic.heater_efficiency(2.0))
    assert fuel_now == pytest.approx(9.65, abs=0.01)
    assert fuel_best == pytest.approx(9.29, abs=0.01)
    assert (1 - fuel_best / fuel_now) * 100 == pytest.approx(3.7, abs=0.05)


def test_pump_degradation_scenario_reaches_failure_and_trips():
    frame = synthetic.simulate_pump(60.0, seed=1, degradation_start_h=6.0)
    assert frame["progress"][-1] == 1.0
    assert frame["P-101.VIB"][-1] == pytest.approx(7.1, abs=0.25)
    assert frame["P-101.FLOW"][-1] == 0.0
    normal = frame["P-101.VIB"][frame["simClockH"] < 6.0]
    assert 1.8 < normal.mean() < 2.3
    assert normal.std() == pytest.approx(0.05, abs=0.01)


def test_heater_lag_and_column_truth():
    heater = synthetic.simulate_heater(3.0, seed=2, o2_setpoints=[(0.0, 4.0), (1.0, 2.0)])
    after_step = heater["H-101.O2_TRUE"][heater["simClockH"] >= 1.0]
    assert after_step[10] > after_step[-1]
    assert after_step[-1] == pytest.approx(2.0, abs=0.01)
    column = synthetic.simulate_column(2000, seed=3)
    residual = column["NAPHTHA_T95"] - column["NAPHTHA_T95_TRUE"]
    assert residual.std() == pytest.approx(0.4, abs=0.05)
    bypass_shift = column["NAPHTHA_T95_TRUE"][column["bypass"]].mean() - column["NAPHTHA_T95_TRUE"][~column["bypass"]].mean()
    assert 4.0 < bypass_shift < 6.5


def test_sparkplug_document_from_snapshot():
    frame = synthetic.simulate_pump(0.1, seed=4)
    snapshots = synthetic.frame_to_snapshots(frame, ["P-101.VIB"], 1000)
    document = synthetic.snapshot_to_sparkplug(snapshots[0], seq=300, historical=True)
    assert document["seq"] == 44
    assert document["historical"] is True
    assert document["metrics"][0]["name"] == "P-101.VIB"
