using System.Net;
using System.Net.Sockets;
using Microsoft.Extensions.DependencyInjection;
using Opc.Ua;
using Opc.Ua.Client;
using Opc.Ua.Configuration;
using PlantAX.PlantSimOpcUa.Hosting;
using PlantAX.PlantSimOpcUa.Simulation;

namespace PlantAX.PlantSimOpcUa.Tests;

public sealed class PlantSimServerFixture : IAsyncLifetime
{
    private readonly string workDirectory = Path.Combine(Path.GetTempPath(), "plantax-sim-tests", Guid.NewGuid().ToString("N"));
    private IHost? serverHost;
    private ServiceProvider? clientServices;

    public FakeProcessSim Sim { get; private set; } = null!;

    public PlantSimOptions Options { get; private set; } = null!;

    public SimDataHub Hub => serverHost!.Services.GetRequiredService<SimDataHub>();

    public ManagedSession Session { get; private set; } = null!;

    public ITelemetryContext Telemetry { get; private set; } = null!;

    public ushort NamespaceIndex => (ushort)Session.NamespaceUris.GetIndex(PlantSimOptions.NamespaceUri);

    public async ValueTask InitializeAsync()
    {
        Sim = await FakeProcessSim.StartAsync();
        Sim.State.FailMetaCallsBeforeSuccess = 2;
        Options = new PlantSimOptions
        {
            AdvertisedHost = "localhost",
            OpcUaPort = FreeTcpPort(),
            SimGrpcAddress = Sim.Address,
            PkiRoot = Path.Combine(workDirectory, "server-pki"),
            InitialBackoff = TimeSpan.FromMilliseconds(100),
            MaxBackoff = TimeSpan.FromMilliseconds(400),
        };

        var builder = Host.CreateApplicationBuilder();
        builder.Logging.SetMinimumLevel(LogLevel.Warning);
        builder.Services.Configure<HostOptions>(host => host.ServicesStartConcurrently = true);
        builder.Services.AddPlantSimOpcUa(Options);
        serverHost = builder.Build();
        using var startTimeout = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        await serverHost.StartAsync(startTimeout.Token);

        var services = new ServiceCollection();
        services.AddLogging(logging => logging.SetMinimumLevel(LogLevel.Warning));
        services.AddOpcUa().AddClient(client =>
        {
            client.ApplicationName = "PlantAX Test Client";
            client.ApplicationUri = "urn:plantax:test-client";
            client.ProductUri = "urn:plantax:test-client:product";
            client.PkiRoot = Path.Combine(workDirectory, "client-pki");
            client.AutoAcceptUntrustedCertificates = true;
        });
        clientServices = services.BuildServiceProvider();
        Telemetry = clientServices.GetRequiredService<ITelemetryContext>();
        var configuration = await clientServices.GetRequiredService<IOpcUaApplicationConfigurationProvider>().GetAsync(startTimeout.Token);
        Session = await new ManagedSessionBuilder(configuration, Telemetry)
            .UseEndpoint(Options.EndpointUrl, MessageSecurityMode.SignAndEncrypt, SecurityPolicies.Basic256Sha256)
            .WithCheckDomain(false)
            .ConnectAsync(startTimeout.Token);
    }

    public async ValueTask DisposeAsync()
    {
        if (Session is not null)
        {
            await Session.DisposeAsync();
        }
        if (clientServices is not null)
        {
            await clientServices.DisposeAsync();
        }
        if (serverHost is not null)
        {
            await serverHost.StopAsync();
            serverHost.Dispose();
        }
        if (Sim is not null)
        {
            await Sim.DisposeAsync();
        }
        try
        {
            Directory.Delete(workDirectory, recursive: true);
        }
        catch (IOException)
        {
        }
        catch (UnauthorizedAccessException)
        {
        }
    }

    public NodeId TagNodeId(string tag) => new(tag, NamespaceIndex);

    public static async Task<T> EventuallyAsync<T>(Func<Task<T>> probe, Func<T, bool> condition, TimeSpan timeout)
    {
        var deadline = DateTime.UtcNow + timeout;
        T last = await probe();
        while (!condition(last))
        {
            if (DateTime.UtcNow > deadline)
            {
                throw new TimeoutException($"Condition not met within {timeout}. Last value: {last}");
            }
            await Task.Delay(100);
            last = await probe();
        }
        return last;
    }

    private static int FreeTcpPort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }
}

[CollectionDefinition(Name)]
public sealed class PlantSimServerCollection : ICollectionFixture<PlantSimServerFixture>
{
    public const string Name = "plant-sim-server";
}
