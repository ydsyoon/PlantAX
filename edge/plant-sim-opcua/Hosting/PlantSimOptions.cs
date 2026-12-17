namespace PlantAX.PlantSimOpcUa.Hosting;

public sealed record PlantSimOptions
{
    public const string NamespaceUri = "urn:plantax:sim";
    public const string EndpointPath = "plantax";

    public string AdvertisedHost { get; init; } = "plant-sim-opcua";
    public int OpcUaPort { get; init; } = 4840;
    public int HealthPort { get; init; } = 8111;
    public string SimGrpcAddress { get; init; } = "process-sim:50051";
    public int StreamIntervalMs { get; init; } = 1000;
    public string PkiRoot { get; init; } = Path.Combine(AppContext.BaseDirectory, "pki");
    public TimeSpan InitialBackoff { get; init; } = TimeSpan.FromSeconds(1);
    public TimeSpan MaxBackoff { get; init; } = TimeSpan.FromSeconds(30);

    public string EndpointUrl => $"opc.tcp://{AdvertisedHost}:{OpcUaPort}/{EndpointPath}";

    public Uri SimGrpcUri => SimGrpcAddress.Contains("://", StringComparison.Ordinal)
        ? new Uri(SimGrpcAddress)
        : new Uri($"http://{SimGrpcAddress}");

    public static PlantSimOptions FromConfiguration(IConfiguration configuration, string contentRoot)
    {
        var defaults = new PlantSimOptions();
        return defaults with
        {
            AdvertisedHost = configuration["OPCUA_ADVERTISED_HOST"] ?? defaults.AdvertisedHost,
            OpcUaPort = configuration.GetValue("OPCUA_PORT", defaults.OpcUaPort),
            HealthPort = configuration.GetValue("HEALTH_PORT", defaults.HealthPort),
            SimGrpcAddress = configuration["SIM_GRPC"] ?? defaults.SimGrpcAddress,
            StreamIntervalMs = configuration.GetValue("SIM_STREAM_INTERVAL_MS", defaults.StreamIntervalMs),
            PkiRoot = configuration["OPCUA_PKI_ROOT"] ?? Path.Combine(contentRoot, "pki"),
        };
    }
}
