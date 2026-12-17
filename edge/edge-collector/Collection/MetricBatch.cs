namespace PlantAX.EdgeCollector.Collection;

public sealed record MetricBatch(long TimestampMs, double? SimClockH, IReadOnlyList<TagValue> Metrics);
