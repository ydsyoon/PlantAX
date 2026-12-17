using System.Globalization;

namespace PlantAX.EdgeCollector.Hosting;

public sealed record CollectorOptions
{
    public string GroupId { get; init; } = "ULSAN";
    public string EdgeNodeId { get; init; } = "edge-01";
    public string DeviceId { get; init; } = "CDU";
    public string MqttClientId { get; init; } = "edge-01";
    public string MqttHost { get; init; } = "hivemq";
    public int MqttPort { get; init; } = 1883;
    public uint MqttSessionExpirySeconds { get; init; } = 86_400;
    public string OpcUaEndpoint { get; init; } = "opc.tcp://plant-sim-opcua:4840/plantax";
    public string OpcUaSecurityMode { get; init; } = "SignAndEncrypt";
    public string OpcUaUnitBrowseName { get; init; } = "CDU-1";
    public string OpcUaNamespaceUri { get; init; } = "urn:plantax:sim";
    public string SimClockTag { get; init; } = "CDU-1.SIM_CLOCK_H";
    public int PublishingIntervalMs { get; init; } = 1000;
    public int SamplingIntervalMs { get; init; } = 1000;
    public TimeSpan BatchInterval { get; init; } = TimeSpan.FromSeconds(1);
    public string BufferPath { get; init; } = "/data/buffer.db";
    public TimeSpan BufferMaxAge { get; init; } = TimeSpan.FromHours(24);
    public long BufferMaxRows { get; init; } = 5_000_000;
    public int ReplayBatchesPerTick { get; init; } = 200;
    public int HealthPort { get; init; } = 8110;
    public string PkiRoot { get; init; } = Path.Combine(AppContext.BaseDirectory, "pki");
    public TimeSpan InitialBackoff { get; init; } = TimeSpan.FromSeconds(1);
    public TimeSpan MaxBackoff { get; init; } = TimeSpan.FromSeconds(30);
    public IReadOnlyDictionary<string, double> Deadbands { get; init; } = new Dictionary<string, double>(StringComparer.Ordinal);

    public static CollectorOptions FromConfiguration(IConfiguration configuration, string contentRoot)
    {
        var defaults = new CollectorOptions();
        return defaults with
        {
            MqttHost = configuration["MQTT_HOST"] ?? defaults.MqttHost,
            MqttPort = configuration.GetValue("MQTT_PORT", defaults.MqttPort),
            MqttClientId = configuration["MQTT_CLIENT_ID"] ?? defaults.MqttClientId,
            EdgeNodeId = configuration["SPARKPLUG_EDGE_NODE"] ?? defaults.EdgeNodeId,
            GroupId = configuration["SPARKPLUG_GROUP"] ?? defaults.GroupId,
            DeviceId = configuration["SPARKPLUG_DEVICE"] ?? defaults.DeviceId,
            OpcUaEndpoint = configuration["OPCUA_ENDPOINT"] ?? defaults.OpcUaEndpoint,
            OpcUaSecurityMode = configuration["OPCUA_SECURITY_MODE"] ?? defaults.OpcUaSecurityMode,
            BufferPath = configuration["BUFFER_PATH"] ?? defaults.BufferPath,
            BufferMaxRows = configuration.GetValue("BUFFER_MAX_ROWS", defaults.BufferMaxRows),
            BufferMaxAge = TimeSpan.FromHours(configuration.GetValue("BUFFER_MAX_HOURS", defaults.BufferMaxAge.TotalHours)),
            HealthPort = configuration.GetValue("HEALTH_PORT", defaults.HealthPort),
            PkiRoot = configuration["OPCUA_PKI_ROOT"] ?? Path.Combine(contentRoot, "pki"),
            Deadbands = ReadDeadbands(configuration.GetSection("Deadband")),
        };
    }

    private static Dictionary<string, double> ReadDeadbands(IConfigurationSection section)
    {
        var deadbands = new Dictionary<string, double>(StringComparer.Ordinal);
        foreach (var child in section.GetChildren())
        {
            if (double.TryParse(child.Value, NumberStyles.Float, CultureInfo.InvariantCulture, out var deadband) && deadband > 0)
            {
                deadbands[child.Key] = deadband;
            }
        }
        return deadbands;
    }
}
