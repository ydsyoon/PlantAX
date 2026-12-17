namespace PlantAX.EdgeCollector.Collection;

public sealed class DeadbandFilter(IReadOnlyDictionary<string, double> absoluteDeadbands)
{
    private readonly Dictionary<string, TagValue> lastAccepted = new(StringComparer.Ordinal);

    public double DeadbandFor(string tag) => absoluteDeadbands.GetValueOrDefault(tag, 0);

    public bool TryAccept(TagValue candidate)
    {
        if (!lastAccepted.TryGetValue(candidate.Tag, out var previous)
            || previous.Quality != candidate.Quality
            || ExceedsDeadband(previous.Value, candidate.Value, DeadbandFor(candidate.Tag)))
        {
            lastAccepted[candidate.Tag] = candidate;
            return true;
        }
        return false;
    }

    public void Rebase(TagValue baseline) => lastAccepted[baseline.Tag] = baseline;

    private static bool ExceedsDeadband(double previous, double current, double deadband)
    {
        if (!double.IsFinite(previous) || !double.IsFinite(current))
        {
            return !previous.Equals(current);
        }
        return deadband <= 0 ? previous != current : Math.Abs(current - previous) > deadband;
    }
}
