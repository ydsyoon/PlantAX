using System.Net;
using System.Net.Sockets;
using PlantAX.EdgeCollector.Buffering;
using PlantAX.EdgeCollector.Collection;
using PlantAX.EdgeCollector.Hosting;
using PlantAX.EdgeCollector.Mqtt;
using PlantAX.PlantSimOpcUa.Hosting;
using PlantAX.PlantSimOpcUa.Tests;

namespace PlantAX.EdgeCollector.Tests;

public sealed class EndToEndTests : IAsyncLifetime
{
    private readonly TempDirectory directory = new();
    private readonly FakeSparkplugTransport transport = new();
    private FakeProcessSim sim = null!;
    private IHost simServer = null!;
    private PlantSimOptions simOptions = null!;

    public async ValueTask InitializeAsync()
    {
        sim = await FakeProcessSim.StartAsync();
        simOptions = new PlantSimOptions
        {
            AdvertisedHost = "localhost",
            OpcUaPort = FreeTcpPort(),
            SimGrpcAddress = sim.Address,
            PkiRoot = directory.File("server-pki"),
            InitialBackoff = TimeSpan.FromMilliseconds(100),
            MaxBackoff = TimeSpan.FromMilliseconds(400),
        };
        var builder = Host.CreateApplicationBuilder();
        builder.Logging.SetMinimumLevel(LogLevel.Warning);
        builder.Services.Configure<HostOptions>(host => host.ServicesStartConcurrently = true);
        builder.Services.AddPlantSimOpcUa(simOptions);
        simServer = builder.Build();
        await simServer.StartAsync(TestContext.Current.CancellationToken);
    }

    public async ValueTask DisposeAsync()
    {
        await simServer.StopAsync();
        simServer.Dispose();
        await sim.DisposeAsync();
        directory.Dispose();
    }

    [Theory]
    [InlineData("SignAndEncrypt")]
    [InlineData("None")]
    public async Task CollectorStreamsOpcUaTagsAsSparkplug(string securityMode)
    {
        var collectorOptions = new CollectorOptions
        {
            OpcUaEndpoint = simOptions.EndpointUrl,
            OpcUaSecurityMode = securityMode,
            BufferPath = directory.File($"buffer-{securityMode}.db"),
            PkiRoot = directory.File("collector-pki"),
            InitialBackoff = TimeSpan.FromMilliseconds(100),
            MaxBackoff = TimeSpan.FromMilliseconds(500),
            BatchInterval = TimeSpan.FromMilliseconds(500),
            PublishingIntervalMs = 200,
            SamplingIntervalMs = 100,
            Deadbands = new Dictionary<string, double> { ["H-101.O2"] = 0.5 },
        };
        var builder = Host.CreateApplicationBuilder();
        builder.Logging.SetMinimumLevel(LogLevel.Warning);
        builder.Services.Configure<HostOptions>(host => host.ServicesStartConcurrently = true);
        builder.Services.AddSingleton<ISparkplugTransport>(transport);
        builder.Services.AddEdgeCollector(collectorOptions);
        using var collector = builder.Build();
        await collector.StartAsync(TestContext.Current.CancellationToken);
        try
        {
            var state = collector.Services.GetRequiredService<CollectorState>();
            await Eventually(() => transport.Published.Count(message => message.Type == "DDATA") >= 3, TimeSpan.FromSeconds(60));
            Assert.True(state.OpcUaConnected);

            var birth = transport.Published.First(message => message.Type == "DBIRTH");
            var birthMetrics = birth.Payload.GetProperty("metrics").EnumerateArray().ToList();
            Assert.Equal(["C-101.TOP_TEMP", "H-101.O2", "P-101.VIB"], birthMetrics.Select(metric => metric.GetProperty("name").GetString()));
            Assert.Equal("mm/s", birthMetrics[2].GetProperty("properties").GetProperty("unit").GetString());
            Assert.DoesNotContain(birthMetrics, metric => metric.GetProperty("name").GetString() == "CDU-1.SIM_CLOCK_H");

            var data = transport.Published.Where(message => message.Type == "DDATA").ToList();
            Assert.All(data, message => Assert.True(message.Payload.GetProperty("simClockH").GetDouble() > 0));
            var vibration = data
                .SelectMany(message => message.Payload.GetProperty("metrics").EnumerateArray())
                .Where(metric => metric.GetProperty("name").GetString() == "P-101.VIB")
                .ToList();
            Assert.NotEmpty(vibration);
            Assert.All(vibration, metric => Assert.Equal("GOOD", metric.GetProperty("quality").GetString()));
            Assert.All(vibration, metric => Assert.True(metric.GetProperty("timestamp").GetInt64() >= 1_765_000_000_000));
            Assert.True(data.SelectMany(message => message.Payload.GetProperty("metrics").EnumerateArray()).Count(metric => metric.GetProperty("name").GetString() == "H-101.O2") <= 1);
            Assert.True(collector.Services.GetRequiredService<StoreAndForwardBuffer>().IsEmpty);
            Assert.Equal(3, collector.Services.GetRequiredService<TagValueStore>().TagCount);
        }
        finally
        {
            await collector.StopAsync(CancellationToken.None);
        }
    }

    [Fact]
    public async Task OpcUaServerLossPublishesBadQuality()
    {
        var collectorOptions = new CollectorOptions
        {
            OpcUaEndpoint = simOptions.EndpointUrl,
            OpcUaSecurityMode = "None",
            BufferPath = directory.File("buffer-loss.db"),
            PkiRoot = directory.File("collector-pki"),
            InitialBackoff = TimeSpan.FromMilliseconds(100),
            MaxBackoff = TimeSpan.FromMilliseconds(500),
            BatchInterval = TimeSpan.FromMilliseconds(250),
            PublishingIntervalMs = 200,
            SamplingIntervalMs = 100,
        };
        var builder = Host.CreateApplicationBuilder();
        builder.Logging.SetMinimumLevel(LogLevel.Error);
        builder.Services.Configure<HostOptions>(host => host.ServicesStartConcurrently = true);
        builder.Services.AddSingleton<ISparkplugTransport>(transport);
        builder.Services.AddEdgeCollector(collectorOptions);
        using var collector = builder.Build();
        await collector.StartAsync(TestContext.Current.CancellationToken);
        try
        {
            var state = collector.Services.GetRequiredService<CollectorState>();
            await Eventually(() => transport.Published.Count(message => message.Type == "DDATA") >= 2, TimeSpan.FromSeconds(60));
            await simServer.StopAsync(TestContext.Current.CancellationToken);
            await Eventually(() => !state.OpcUaConnected, TimeSpan.FromSeconds(60));
            await Eventually(() => transport.Published.Any(message => message.Type == "DDATA" && message.Payload.GetProperty("metrics").EnumerateArray().Any(metric => metric.GetProperty("quality").GetString() == "BAD")), TimeSpan.FromSeconds(10));
        }
        finally
        {
            await collector.StopAsync(CancellationToken.None);
        }
    }

    private static async Task Eventually(Func<bool> condition, TimeSpan timeout)
    {
        var deadline = DateTime.UtcNow + timeout;
        while (!condition())
        {
            if (DateTime.UtcNow > deadline)
            {
                throw new TimeoutException($"Condition not met within {timeout}");
            }
            await Task.Delay(100);
        }
    }

    private static int FreeTcpPort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }
}
