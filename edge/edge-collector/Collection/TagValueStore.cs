using PlantAX.EdgeCollector.Sparkplug;

namespace PlantAX.EdgeCollector.Collection;

public sealed class TagValueStore(DeadbandFilter deadbandFilter)
{
    private readonly Lock gate = new();
    private readonly Dictionary<string, TagValue> latest = new(StringComparer.Ordinal);
    private readonly Dictionary<string, TagValue> pending = new(StringComparer.Ordinal);
    private Dictionary<string, string> units = new(StringComparer.Ordinal);
    private double? simClockH;
    private int catalogVersion;

    public int CatalogVersion
    {
        get { lock (gate) { return catalogVersion; } }
    }

    public int TagCount
    {
        get { lock (gate) { return units.Count; } }
    }

    public double? SimClockH
    {
        get { lock (gate) { return simClockH; } }
    }

    public void ReplaceCatalog(IReadOnlyDictionary<string, string> tagUnits)
    {
        lock (gate)
        {
            var changed = tagUnits.Count != units.Count
                || tagUnits.Any(pair => !units.TryGetValue(pair.Key, out var unit) || unit != pair.Value);
            if (!changed)
            {
                return;
            }
            units = new Dictionary<string, string>(tagUnits, StringComparer.Ordinal);
            foreach (var removed in latest.Keys.Where(tag => !units.ContainsKey(tag)).ToList())
            {
                latest.Remove(removed);
                pending.Remove(removed);
            }
            catalogVersion++;
        }
    }

    public void Record(TagValue value)
    {
        lock (gate)
        {
            latest[value.Tag] = value;
            if (deadbandFilter.TryAccept(value))
            {
                pending[value.Tag] = value;
            }
        }
    }

    public void RecordSimClock(double hours)
    {
        lock (gate)
        {
            simClockH = hours;
        }
    }

    public void MarkAll(string quality, long timestampMs)
    {
        lock (gate)
        {
            foreach (var value in latest.Values.ToList())
            {
                var degraded = value with { Quality = quality, TimestampMs = timestampMs };
                latest[value.Tag] = degraded;
                if (deadbandFilter.TryAccept(degraded))
                {
                    pending[value.Tag] = degraded;
                }
            }
        }
    }

    public MetricBatch? DrainChanges(long timestampMs)
    {
        lock (gate)
        {
            if (pending.Count == 0)
            {
                return null;
            }
            var metrics = pending.Values.OrderBy(value => value.Tag, StringComparer.Ordinal).ToList();
            pending.Clear();
            return new MetricBatch(timestampMs, simClockH, metrics);
        }
    }

    public BirthSnapshot SnapshotForBirth(long timestampMs)
    {
        lock (gate)
        {
            var values = units.Keys
                .Select(tag => latest.TryGetValue(tag, out var value)
                    ? value
                    : new TagValue(tag, double.NaN, timestampMs, SparkplugQuality.Bad))
                .ToList();
            foreach (var value in values)
            {
                deadbandFilter.Rebase(value);
            }
            pending.Clear();
            return new BirthSnapshot(values, new Dictionary<string, string>(units, StringComparer.Ordinal), simClockH, catalogVersion);
        }
    }

    public sealed record BirthSnapshot(
        IReadOnlyList<TagValue> Values,
        IReadOnlyDictionary<string, string> Units,
        double? SimClockH,
        int CatalogVersion);
}
