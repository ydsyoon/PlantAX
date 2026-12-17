using PlantAX.PlantSimOpcUa.Hosting;
using PlantAX.PlantSimOpcUa.Simulation;
using PlantAX.Sim.V1;

namespace PlantAX.PlantSimOpcUa.Tests;

public sealed class PlantSimUnitTests
{
    [Fact]
    public void BackoffDoublesUntilCap()
    {
        var backoff = new ExponentialBackoff(TimeSpan.FromSeconds(1), TimeSpan.FromSeconds(30));
        var delays = Enumerable.Range(0, 7).Select(_ => backoff.NextDelay().TotalSeconds).ToList();
        Assert.Equal([1, 2, 4, 8, 16, 30, 30], delays);
        backoff.Reset();
        Assert.Equal(TimeSpan.FromSeconds(1), backoff.NextDelay());
    }

    [Fact]
    public void TagMetaMapsUomFallbackAndOptionalRange()
    {
        var definition = SimStreamWorker.ToDefinition(new TagMeta { Name = "H-101.CO", Unit = "ppm", Description = "배가스 CO" });
        Assert.Equal("H-101", definition.Equipment);
        Assert.Equal("CO", definition.Measurement);
        Assert.Equal("ppm", definition.EngineeringUnitsDisplayName);
        Assert.Null(definition.Low);
        Assert.Null(definition.High);

        var ranged = SimStreamWorker.ToDefinition(new TagMeta { Name = "P-101.VIB", Unit = "mm/s", Uom = "mm/s", Equipment = "P-101", Lo = 1.8, Hi = 2.3 });
        Assert.Equal(1.8, ranged.Low);
        Assert.Equal(2.3, ranged.High);
    }

    [Fact]
    public void GrpcAddressWithoutSchemeUsesPlainHttp2()
    {
        var options = new PlantSimOptions { SimGrpcAddress = "process-sim:50051" };
        Assert.Equal(new Uri("http://process-sim:50051"), options.SimGrpcUri);
        Assert.Equal("opc.tcp://plant-sim-opcua:4840/plantax", options.EndpointUrl);
    }

    [Fact]
    public void HubReplaysLastSnapshotToLateSink()
    {
        var hub = new SimDataHub();
        hub.OnSnapshot(new TagSnapshotData(1000, 60000, 1.0, new Dictionary<string, double> { ["P-101.VIB"] = 2.0 }));
        hub.OnStreamLost();
        var sink = new RecordingSink();
        hub.AttachSink(sink);
        Assert.Equal(1, sink.Snapshots);
        Assert.Equal(1, sink.Stale);
    }

    private sealed class RecordingSink : ITagSnapshotSink
    {
        public int Snapshots { get; private set; }

        public int Stale { get; private set; }

        public void ApplySnapshot(TagSnapshotData snapshot) => Snapshots++;

        public void MarkLastUsable() => Stale++;
    }
}
