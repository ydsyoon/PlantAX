namespace PlantAX.EdgeCollector.Collection;

public sealed record TagValue(string Tag, double Value, long TimestampMs, string Quality);
