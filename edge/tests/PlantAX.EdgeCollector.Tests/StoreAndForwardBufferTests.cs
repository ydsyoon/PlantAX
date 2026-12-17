using PlantAX.EdgeCollector.Buffering;
using PlantAX.EdgeCollector.Collection;
using PlantAX.EdgeCollector.Sparkplug;

namespace PlantAX.EdgeCollector.Tests;

public sealed class StoreAndForwardBufferTests : IDisposable
{
    private static readonly DateTimeOffset Start = DateTimeOffset.FromUnixTimeMilliseconds(1_765_000_000_000);
    private readonly TempDirectory directory = new();
    private readonly ManualTimeProvider clock = new(Start);

    [Fact]
    public void ReplaysBatchesInTimeOrderWithOriginalValues()
    {
        using var buffer = Create();
        buffer.Append(Batch(3_000, ("B.Y", 3)));
        buffer.Append(Batch(1_000, ("A.X", 1), ("B.Y", 1)));
        buffer.Append(Batch(2_000, ("A.X", 2)));

        Assert.Equal(3, buffer.BatchCount);
        Assert.Equal(4, buffer.RowCount);
        var oldest = buffer.PeekOldest(10);
        Assert.Equal([1_000L, 2_000L, 3_000L], oldest.Select(entry => entry.Batch.TimestampMs - Start.ToUnixTimeMilliseconds()));
        var first = oldest[0].Batch;
        Assert.Equal(0.25, first.SimClockH);
        Assert.Equal(["A.X", "B.Y"], first.Metrics.Select(metric => metric.Tag));
        Assert.All(first.Metrics, metric => Assert.Equal(first.TimestampMs, metric.TimestampMs));
    }

    [Fact]
    public void RemoveDeletesOnlyDeliveredBatches()
    {
        using var buffer = Create();
        buffer.Append(Batch(1_000, ("A.X", 1)));
        buffer.Append(Batch(2_000, ("A.X", 2), ("B.Y", 2)));
        var oldest = buffer.PeekOldest(1);
        buffer.Remove(oldest.Select(entry => entry.Id));
        Assert.Equal(1, buffer.BatchCount);
        Assert.Equal(2, buffer.RowCount);
        Assert.Equal(2.0, buffer.PeekOldest(5).Single().Batch.Metrics[0].Value);
        buffer.Remove(buffer.PeekOldest(5).Select(entry => entry.Id));
        Assert.True(buffer.IsEmpty);
        Assert.Equal(0, buffer.RowCount);
    }

    [Fact]
    public void SurvivesRestart()
    {
        using (var buffer = Create())
        {
            buffer.Append(Batch(1_000, ("A.X", 1)));
            buffer.Append(Batch(2_000, ("A.X", double.NaN)));
        }
        using var reopened = Create();
        Assert.Equal(2, reopened.RowCount);
        var replay = reopened.PeekOldest(10);
        Assert.True(double.IsNaN(replay[1].Batch.Metrics[0].Value));
    }

    [Fact]
    public void DropsBatchesOlderThanMaxAge()
    {
        using var buffer = Create(maxAge: TimeSpan.FromHours(24));
        buffer.Append(Batch(0, ("A.X", 1)));
        clock.Advance(TimeSpan.FromHours(12));
        buffer.Append(Batch((long)TimeSpan.FromHours(12).TotalMilliseconds, ("A.X", 2)));
        clock.Advance(TimeSpan.FromHours(13));
        var remaining = buffer.PeekOldest(10);
        Assert.Equal(2.0, Assert.Single(remaining).Batch.Metrics[0].Value);
        Assert.Equal(1, buffer.RowCount);
    }

    [Fact]
    public void EvictsOldestBatchesBeyondRowLimit()
    {
        using var buffer = Create(maxRows: 5);
        buffer.Append(Batch(1_000, ("A.X", 1), ("B.Y", 1)));
        buffer.Append(Batch(2_000, ("A.X", 2), ("B.Y", 2)));
        buffer.Append(Batch(3_000, ("A.X", 3), ("B.Y", 3)));
        Assert.Equal(4, buffer.RowCount);
        Assert.Equal([2.0, 3.0], buffer.PeekOldest(10).Select(entry => entry.Batch.Metrics[0].Value));
    }

    public void Dispose() => directory.Dispose();

    private StoreAndForwardBuffer Create(TimeSpan? maxAge = null, long maxRows = 5_000_000) =>
        new(directory.File("buffer.db"), maxAge ?? TimeSpan.FromHours(24), maxRows, clock);

    private static MetricBatch Batch(long offsetMs, params (string Tag, double Value)[] values)
    {
        var timestamp = Start.ToUnixTimeMilliseconds() + offsetMs;
        return new MetricBatch(timestamp, offsetMs / 4000.0, values.Select(value => new TagValue(value.Tag, value.Value, timestamp, SparkplugQuality.Good)).ToList());
    }
}
