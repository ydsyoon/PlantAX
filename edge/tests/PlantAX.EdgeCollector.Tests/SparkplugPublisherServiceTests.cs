using Microsoft.Extensions.Logging.Abstractions;
using PlantAX.EdgeCollector.Buffering;
using PlantAX.EdgeCollector.Collection;
using PlantAX.EdgeCollector.Hosting;
using PlantAX.EdgeCollector.Mqtt;
using PlantAX.EdgeCollector.Sparkplug;

namespace PlantAX.EdgeCollector.Tests;

public sealed class SparkplugPublisherServiceTests : IAsyncLifetime
{
    private readonly TempDirectory directory = new();
    private readonly FakeSparkplugTransport transport = new();
    private readonly TagValueStore store = new(new DeadbandFilter(new Dictionary<string, double>()));
    private readonly CollectorState state = new();
    private StoreAndForwardBuffer buffer = null!;
    private SparkplugPublisherService publisher = null!;
    private CancellationTokenSource running = null!;

    public ValueTask InitializeAsync()
    {
        var options = new CollectorOptions
        {
            BatchInterval = TimeSpan.FromMilliseconds(50),
            InitialBackoff = TimeSpan.FromMilliseconds(20),
            MaxBackoff = TimeSpan.FromMilliseconds(100),
            BufferPath = directory.File("buffer.db"),
        };
        buffer = new StoreAndForwardBuffer(options.BufferPath, options.BufferMaxAge, options.BufferMaxRows, TimeProvider.System);
        publisher = new SparkplugPublisherService(options, transport, store, buffer, state, new EdgeMetrics(), TimeProvider.System, NullLogger<SparkplugPublisherService>.Instance);
        store.ReplaceCatalog(new Dictionary<string, string> { ["P-101.VIB"] = "mm/s", ["H-101.O2"] = "%" });
        running = new CancellationTokenSource();
        return ValueTask.CompletedTask;
    }

    public async ValueTask DisposeAsync()
    {
        await running.CancelAsync();
        await publisher.StopAsync(CancellationToken.None);
        publisher.Dispose();
        buffer.Dispose();
        directory.Dispose();
    }

    [Fact]
    public async Task ConnectPublishesBirthsThenLiveData()
    {
        await publisher.StartAsync(running.Token);
        await Eventually(() => transport.Published.Any(message => message.Type == "DBIRTH"));
        store.Record(new TagValue("P-101.VIB", 2.1, 1_000, SparkplugQuality.Good));
        await Eventually(() => transport.Published.Any(message => message.Type == "DDATA"));

        var messages = transport.Published.ToList();
        Assert.Equal("NBIRTH", messages[0].Type);
        Assert.Equal(0, messages[0].Seq);
        Assert.Equal("DBIRTH", messages[1].Type);
        Assert.Equal(1, messages[1].Seq);
        Assert.Equal(2, messages[1].Payload.GetProperty("metrics").GetArrayLength());
        var data = messages.First(message => message.Type == "DDATA");
        Assert.Equal(2, data.Seq);
        Assert.False(data.Historical);
        Assert.True(state.MqttConnected);

        var connect = Assert.Single(transport.ConnectRequests);
        Assert.Equal("edge-01", connect.ClientId);
        Assert.Equal("spBv1.0/ULSAN/NDEATH/edge-01", connect.WillTopic);
        Assert.Contains("spBv1.0/ULSAN/NCMD/edge-01", connect.CommandTopics);
        var will = System.Text.Json.JsonDocument.Parse(connect.WillPayload).RootElement;
        var birthBdSeq = messages[0].Payload.GetProperty("metrics")[0].GetProperty("value").GetInt64();
        Assert.Equal(birthBdSeq, will.GetProperty("metrics")[0].GetProperty("value").GetInt64());
    }

    [Fact]
    public async Task BuffersWhileDisconnectedAndReplaysInOrderAsHistorical()
    {
        await publisher.StartAsync(running.Token);
        await Eventually(() => transport.Published.Any(message => message.Type == "DBIRTH"));
        await transport.DropConnectionAsync();

        for (var index = 0; index < 5; index++)
        {
            store.Record(new TagValue("P-101.VIB", 2.0 + index, 10_000 + index, SparkplugQuality.Good));
            await Eventually(() => buffer.BatchCount == index + 1);
        }
        Assert.False(state.MqttConnected);
        Assert.Equal(5, buffer.RowCount);

        var publishedBeforeReconnect = transport.Published.Count;
        transport.AcceptConnections = true;
        await Eventually(() => buffer.IsEmpty && transport.Published.Count >= publishedBeforeReconnect + 7);

        var afterReconnect = transport.Published.Skip(publishedBeforeReconnect).ToList();
        Assert.Equal("NBIRTH", afterReconnect[0].Type);
        Assert.Equal(0, afterReconnect[0].Seq);
        Assert.Equal(1, afterReconnect[0].Payload.GetProperty("metrics")[0].GetProperty("value").GetInt64());
        Assert.Equal("DBIRTH", afterReconnect[1].Type);
        var replayed = afterReconnect.Skip(2).Take(5).ToList();
        Assert.All(replayed, message => Assert.True(message.Historical));
        Assert.Equal(
            [10_000L, 10_001L, 10_002L, 10_003L, 10_004L],
            replayed.Select(message => message.Payload.GetProperty("metrics")[0].GetProperty("timestamp").GetInt64()));
        Assert.Equal([2, 3, 4, 5, 6], replayed.Select(message => message.Seq!.Value));

        store.Record(new TagValue("P-101.VIB", 9.9, 20_000, SparkplugQuality.Good));
        await Eventually(() => transport.Published.Any(message => message.Type == "DDATA" && !message.Historical));
    }

    [Fact]
    public async Task RebirthCommandRepublishesBirthCertificates()
    {
        await publisher.StartAsync(running.Token);
        await Eventually(() => transport.Published.Count(message => message.Type == "DBIRTH") == 1);
        await transport.DeliverAsync("spBv1.0/ULSAN/NCMD/edge-01", """{"timestamp":1,"metrics":[{"name":"Node Control/Rebirth","value":true}]}""");
        await Eventually(() => transport.Published.Count(message => message.Type == "DBIRTH") == 2);
        var births = transport.Published.Where(message => message.Type == "NBIRTH").ToList();
        Assert.Equal(2, births.Count);
        Assert.All(births, birth => Assert.Equal(0, birth.Seq));
        Assert.Single(transport.ConnectRequests);
    }

    [Fact]
    public async Task CatalogChangeTriggersNewDeviceBirth()
    {
        await publisher.StartAsync(running.Token);
        await Eventually(() => transport.Published.Count(message => message.Type == "DBIRTH") == 1);
        store.ReplaceCatalog(new Dictionary<string, string> { ["P-101.VIB"] = "mm/s" });
        await Eventually(() => transport.Published.Count(message => message.Type == "DBIRTH") == 2);
        var latest = transport.Published.Last(message => message.Type == "DBIRTH");
        Assert.Equal(1, latest.Payload.GetProperty("metrics").GetArrayLength());
    }

    private static async Task Eventually(Func<bool> condition)
    {
        var deadline = DateTime.UtcNow.AddSeconds(10);
        while (!condition())
        {
            if (DateTime.UtcNow > deadline)
            {
                throw new TimeoutException("Condition not met within 10 seconds");
            }
            await Task.Delay(20);
        }
    }
}
