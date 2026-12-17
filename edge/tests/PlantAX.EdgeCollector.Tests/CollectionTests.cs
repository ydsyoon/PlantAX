using PlantAX.EdgeCollector.Collection;
using PlantAX.EdgeCollector.Sparkplug;

namespace PlantAX.EdgeCollector.Tests;

public sealed class CollectionTests
{
    [Fact]
    public void AbsoluteDeadbandSuppressesSmallChanges()
    {
        var filter = new DeadbandFilter(new Dictionary<string, double> { ["P-101.VIB"] = 0.1 });
        Assert.True(filter.TryAccept(Value("P-101.VIB", 2.00)));
        Assert.False(filter.TryAccept(Value("P-101.VIB", 2.05)));
        Assert.False(filter.TryAccept(Value("P-101.VIB", 2.09)));
        Assert.True(filter.TryAccept(Value("P-101.VIB", 2.11)));
        Assert.False(filter.TryAccept(Value("P-101.VIB", 2.02)));
        Assert.True(filter.TryAccept(Value("P-101.VIB", 2.00)));
    }

    [Fact]
    public void QualityChangeAlwaysPassesDeadband()
    {
        var filter = new DeadbandFilter(new Dictionary<string, double> { ["P-101.VIB"] = 5 });
        Assert.True(filter.TryAccept(Value("P-101.VIB", 2.0)));
        Assert.True(filter.TryAccept(Value("P-101.VIB", 2.0, SparkplugQuality.Uncertain)));
        Assert.False(filter.TryAccept(Value("P-101.VIB", 2.1, SparkplugQuality.Uncertain)));
    }

    [Fact]
    public void ZeroDeadbandPassesAnyChangeButNotRepeats()
    {
        var filter = new DeadbandFilter(new Dictionary<string, double>());
        Assert.True(filter.TryAccept(Value("H-101.O2", 4.0)));
        Assert.False(filter.TryAccept(Value("H-101.O2", 4.0)));
        Assert.True(filter.TryAccept(Value("H-101.O2", 4.000001)));
    }

    [Fact]
    public void StoreBatchesOnlyChangedTagsSinceLastDrain()
    {
        var store = new TagValueStore(new DeadbandFilter(new Dictionary<string, double>()));
        store.ReplaceCatalog(new Dictionary<string, string> { ["A.X"] = "t/h", ["B.Y"] = "°C" });
        store.RecordSimClock(1.5);
        store.Record(Value("A.X", 1));
        store.Record(Value("B.Y", 2));
        store.Record(Value("A.X", 3));
        var first = store.DrainChanges(100);
        Assert.NotNull(first);
        Assert.Equal(1.5, first.SimClockH);
        Assert.Equal([("A.X", 3.0), ("B.Y", 2.0)], first.Metrics.Select(metric => (metric.Tag, metric.Value)));
        Assert.Null(store.DrainChanges(200));
        store.Record(Value("B.Y", 2));
        Assert.Null(store.DrainChanges(300));
        store.Record(Value("B.Y", 4));
        Assert.Equal("B.Y", Assert.Single(store.DrainChanges(400)!.Metrics).Tag);
    }

    [Fact]
    public void MarkAllEmitsBadQualityForEveryKnownTag()
    {
        var store = new TagValueStore(new DeadbandFilter(new Dictionary<string, double>()));
        store.ReplaceCatalog(new Dictionary<string, string> { ["A.X"] = "", ["B.Y"] = "" });
        store.Record(Value("A.X", 1));
        store.Record(Value("B.Y", 2));
        store.DrainChanges(1);
        store.MarkAll(SparkplugQuality.Bad, 50);
        var batch = store.DrainChanges(60)!;
        Assert.All(batch.Metrics, metric => Assert.Equal(SparkplugQuality.Bad, metric.Quality));
        Assert.All(batch.Metrics, metric => Assert.Equal(50, metric.TimestampMs));
    }

    [Fact]
    public void BirthSnapshotIncludesUnseenTagsAsBadAndBumpsCatalogVersionOnChange()
    {
        var store = new TagValueStore(new DeadbandFilter(new Dictionary<string, double>()));
        store.ReplaceCatalog(new Dictionary<string, string> { ["A.X"] = "t/h", ["B.Y"] = "°C" });
        var version = store.CatalogVersion;
        store.ReplaceCatalog(new Dictionary<string, string> { ["A.X"] = "t/h", ["B.Y"] = "°C" });
        Assert.Equal(version, store.CatalogVersion);
        store.Record(Value("A.X", 1));
        var snapshot = store.SnapshotForBirth(99);
        Assert.Equal(SparkplugQuality.Good, snapshot.Values.Single(value => value.Tag == "A.X").Quality);
        Assert.Equal(SparkplugQuality.Bad, snapshot.Values.Single(value => value.Tag == "B.Y").Quality);
        Assert.Null(store.DrainChanges(100));
        store.ReplaceCatalog(new Dictionary<string, string> { ["A.X"] = "t/h" });
        Assert.Equal(version + 1, store.CatalogVersion);
    }

    private static TagValue Value(string tag, double value, string quality = SparkplugQuality.Good) => new(tag, value, 0, quality);
}
