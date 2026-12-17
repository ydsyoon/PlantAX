import numpy as np
import pytest

from plantax_ai_common.synthetic import simulate_pump
from plantax_anomaly.model import PumpAnomalyModel, sliding_windows
from plantax_anomaly.rul import estimate_rul_hours
from plantax_anomaly.severity import CRITICAL, NORMAL, WARNING, PublishPolicy, classify_severity
from plantax_anomaly.training import evaluate_degradation, false_alarm_rate, stack_tags


@pytest.mark.parametrize("seed", [1001, 1002, 1003])
def test_warning_lead_time_on_degradation(trained, seed):
    frame = simulate_pump(56.0, seed=seed, degradation_start_h=6.0)
    result = evaluate_degradation(trained.model, frame)
    assert result["leadTimeH"] >= 24.0
    assert result["leadTimeH"] <= 36.0
    assert 0.3 <= result["warningProgress"] <= 0.45
    assert result["criticalLeadTimeH"] is not None and result["criticalLeadTimeH"] <= 12.5


def test_lead_time_with_slower_degradation(trained):
    frame = simulate_pump(80.0, seed=77, degradation_start_h=4.0, degradation_duration_h=72.0)
    result = evaluate_degradation(trained.model, frame)
    assert result["leadTimeH"] >= 24.0


def test_no_false_alarms_on_normal_operation(trained):
    frames = [
        simulate_pump(48.0, seed=3001, flow_profile="steady"),
        simulate_pump(48.0, seed=3002, flow_profile="bypass"),
        simulate_pump(48.0, seed=3003, flow_profile="varying"),
        simulate_pump(48.0, seed=3004, noise_scale=2.0),
    ]
    rate, maximum = false_alarm_rate(trained.model, frames)
    assert rate == 0.0
    assert maximum < 0.6


def test_contributions_sum_to_one_and_vibration_dominates(trained):
    frame = simulate_pump(40.0, seed=11, degradation_start_h=0.0)
    windows = sliding_windows(stack_tags(frame), trained.model.window)
    scored = trained.model.score_windows(windows[-10:])
    shares = scored.contributions(5)
    assert shares.sum() == pytest.approx(1.0)
    assert trained.model.tags[int(np.argmax(shares))] == "P-101.VIB"


def test_scores_are_bounded_and_monotone_in_degradation(trained):
    frame = simulate_pump(60.0, seed=12, degradation_start_h=6.0)
    scored = trained.model.score_windows(sliding_windows(stack_tags(frame), trained.model.window))
    progress = frame["progress"][trained.model.window - 1 :]
    assert scored.scores.min() >= 0.0 and scored.scores.max() <= 1.0
    medians = [np.median(scored.scores[(progress >= low) & (progress < low + 0.1)]) for low in (0.0, 0.2, 0.4, 0.6, 0.8)]
    assert medians == sorted(medians)


def test_rul_extrapolates_degradation_curve():
    frame = simulate_pump(36.0, seed=13, degradation_start_h=6.0)
    rul = estimate_rul_hours(frame["simClockH"], frame["P-101.VIB"])
    assert rul == pytest.approx(48.0 + 6.0 - 36.0, abs=3.0)
    normal = simulate_pump(10.0, seed=14)
    assert estimate_rul_hours(normal["simClockH"], normal["P-101.VIB"]) is None


def test_severity_rules():
    assert classify_severity(0.3, 0.6, None) == NORMAL
    assert classify_severity(0.65, 0.6, 29.0) == WARNING
    assert classify_severity(0.7, 0.6, 11.0) == CRITICAL
    assert classify_severity(0.95, 0.6, None) == CRITICAL


def test_publish_policy():
    policy = PublishPolicy()
    assert policy.evaluate(NORMAL, 0.0) is False
    assert policy.evaluate(WARNING, 1.0) is True
    assert policy.evaluate(WARNING, 20.0) is False
    assert policy.evaluate(WARNING, 31.0) is True
    assert policy.evaluate(CRITICAL, 32.0) is True
    assert policy.evaluate(NORMAL, 33.0) is True
    assert policy.evaluate(NORMAL, 100.0) is False


def test_model_roundtrip(trained, tmp_path):
    trained.model.save(tmp_path)
    loaded = PumpAnomalyModel.load(tmp_path)
    frame = simulate_pump(2.0, seed=15)
    windows = sliding_windows(stack_tags(frame), trained.model.window)
    assert np.allclose(loaded.score_windows(windows).scores, trained.model.score_windows(windows).scores)


def test_training_metrics(trained):
    metrics = trained.metrics
    assert metrics["trainSeconds"] < 60.0
    assert metrics["auc"] > 0.99
    assert metrics["falseAlarmRate"] == 0.0
    assert metrics["leadTimeH"] >= 24.0
    assert set(trained.reference["features"]) == set(trained.model.tags)
