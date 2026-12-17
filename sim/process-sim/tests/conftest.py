import pytest

from process_sim.engine import SimulationEngine


class SteppingClock:
    def __init__(self, start_ms: int = 1_765_000_000_000, step_ms: int = 1000) -> None:
        self.current_ms = start_ms - step_ms
        self.step_ms = step_ms

    def __call__(self) -> int:
        self.current_ms += self.step_ms
        return self.current_ms


@pytest.fixture
def clock() -> SteppingClock:
    return SteppingClock()


@pytest.fixture
def quiet_engine(clock: SteppingClock) -> SimulationEngine:
    return SimulationEngine(seed=42, time_scale=60.0, wall_clock_ms=clock, noise_enabled=False)


@pytest.fixture
def noisy_engine(clock: SteppingClock) -> SimulationEngine:
    return SimulationEngine(seed=42, time_scale=60.0, wall_clock_ms=clock, noise_enabled=True)
