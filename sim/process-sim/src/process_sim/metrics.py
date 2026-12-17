from prometheus_client import CollectorRegistry, Counter, Gauge, generate_latest

from process_sim.engine import SimulationEngine, Snapshot


class SimulationMetrics:
    def __init__(self, engine: SimulationEngine) -> None:
        self._engine = engine
        self.registry = CollectorRegistry()
        self.tag_value = Gauge(
            "plantax_sim_tag_value", "Latest simulated tag value", ["tag"], registry=self.registry
        )
        self.sim_clock_hours = Gauge(
            "plantax_sim_clock_hours", "Simulation clock in simulated hours", registry=self.registry
        )
        self.time_scale = Gauge(
            "plantax_sim_time_scale", "Simulated seconds per real second", registry=self.registry
        )
        self.snapshots = Counter(
            "plantax_sim_snapshots", "Snapshots produced by the simulator", registry=self.registry
        )
        self.lab_samples = Gauge(
            "plantax_sim_lab_samples", "Lab samples taken since start", registry=self.registry
        )
        self.pump_degradation_progress = Gauge(
            "plantax_sim_pump_degradation_progress", "P-101 degradation progress d", registry=self.registry
        )
        self.active_gas_leaks = Gauge(
            "plantax_sim_active_gas_leaks", "Active gas leak scenarios", registry=self.registry
        )
        self.grpc_streams = Gauge(
            "plantax_sim_grpc_streams", "Open gRPC StreamTags calls", registry=self.registry
        )

    def observe(self, snapshot: Snapshot) -> None:
        for name, value in snapshot.values.items():
            self.tag_value.labels(tag=name).set(value)
        self.sim_clock_hours.set(snapshot.sim_clock_h)
        self.time_scale.set(self._engine.time_scale)
        self.snapshots.inc()
        self.lab_samples.set(self._engine.lab_sample_count)
        self.pump_degradation_progress.set(self._engine.pump_degradation_progress)
        self.active_gas_leaks.set(len(self._engine.gas_leaks))

    def render(self) -> bytes:
        return generate_latest(self.registry)
