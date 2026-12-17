from dataclasses import dataclass

NORMAL = "NORMAL"
WARNING = "WARNING"
CRITICAL = "CRITICAL"
CRITICAL_SCORE = 0.9
CRITICAL_RUL_HOURS = 12.0
SCORE_DEADBAND = 0.05
RUL_DEADBAND_HOURS = 1.0


def classify_severity(score: float, threshold: float, rul_hours: float | None) -> str:
    if score >= CRITICAL_SCORE or (rul_hours is not None and rul_hours < CRITICAL_RUL_HOURS):
        return CRITICAL
    if score >= threshold:
        return WARNING
    return NORMAL


@dataclass
class SeverityTracker:
    threshold: float = 0.6
    current: str = NORMAL

    def update(self, score: float, rul_hours: float | None) -> str:
        proposed = classify_severity(score, self.threshold, rul_hours)
        if self.current == CRITICAL and proposed != CRITICAL:
            holds_critical = score >= CRITICAL_SCORE - SCORE_DEADBAND or (rul_hours is not None and rul_hours < CRITICAL_RUL_HOURS + RUL_DEADBAND_HOURS)
            if holds_critical:
                proposed = CRITICAL
        if self.current in (WARNING, CRITICAL) and proposed == NORMAL and score >= self.threshold - SCORE_DEADBAND:
            proposed = WARNING
        self.current = proposed
        return proposed

    def reset(self) -> None:
        self.current = NORMAL


@dataclass
class PublishPolicy:
    repeat_interval_s: float = 30.0
    last_severity: str = NORMAL
    last_published_at: float | None = None

    def should_publish(self, severity: str, now_s: float) -> bool:
        if severity != self.last_severity:
            return True
        if severity == NORMAL:
            return False
        return self.last_published_at is None or now_s - self.last_published_at >= self.repeat_interval_s

    def record(self, severity: str, now_s: float) -> None:
        self.last_severity = severity
        self.last_published_at = now_s

    def evaluate(self, severity: str, now_s: float) -> bool:
        publish = self.should_publish(severity, now_s)
        if publish:
            self.record(severity, now_s)
        return publish
