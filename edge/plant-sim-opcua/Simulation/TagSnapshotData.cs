namespace PlantAX.PlantSimOpcUa.Simulation;

public sealed record TagSnapshotData(
    long TimestampMs,
    long SimTimeMs,
    double SimClockHours,
    IReadOnlyDictionary<string, double> Values);
