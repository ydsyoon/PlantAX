using System.Text.Json;
using PlantAX.EdgeCollector.Collection;

namespace PlantAX.EdgeCollector.Sparkplug;

public sealed class SparkplugPayloadFactory(string groupId, string edgeNodeId, string deviceId)
{
    public const string BirthDeathSequenceMetric = "bdSeq";
    public const string RebirthMetric = "Node Control/Rebirth";
    public const string DoubleDataType = "Double";

    private static readonly JsonSerializerOptions SerializerOptions = new(JsonSerializerDefaults.Web);

    public SparkplugPayload NodeBirth(long timestampMs, int sequence, long birthDeathSequence) => new()
    {
        Timestamp = timestampMs,
        Seq = sequence,
        Site = groupId,
        Edge = edgeNodeId,
        Metrics =
        [
            new SparkplugMetric { Name = BirthDeathSequenceMetric, Timestamp = timestampMs, DataType = "UInt64", Value = birthDeathSequence },
            new SparkplugMetric { Name = RebirthMetric, Timestamp = timestampMs, DataType = "Boolean", Value = false },
        ],
    };

    public static SparkplugPayload NodeDeath(long timestampMs, long birthDeathSequence) => new()
    {
        Timestamp = timestampMs,
        Metrics = [new SparkplugMetric { Name = BirthDeathSequenceMetric, Value = birthDeathSequence }],
    };

    public SparkplugPayload DeviceBirth(long timestampMs, int sequence, double? simClockH, IEnumerable<TagValue> values, IReadOnlyDictionary<string, string> units) => new()
    {
        Timestamp = timestampMs,
        Seq = sequence,
        Site = groupId,
        Edge = edgeNodeId,
        Device = deviceId,
        SimClockH = simClockH,
        Metrics = values
            .OrderBy(value => value.Tag, StringComparer.Ordinal)
            .Select(value => ToMetric(value, historical: false) with
            {
                Properties = new Dictionary<string, string> { ["unit"] = units.GetValueOrDefault(value.Tag, string.Empty) },
            })
            .ToList(),
    };

    public SparkplugPayload DeviceData(int sequence, MetricBatch batch, bool historical) => new()
    {
        Timestamp = batch.TimestampMs,
        Seq = sequence,
        Site = groupId,
        Edge = edgeNodeId,
        Device = deviceId,
        SimClockH = batch.SimClockH,
        Historical = historical ? true : null,
        Metrics = batch.Metrics.Select(value => ToMetric(value, historical)).ToList(),
    };

    public static byte[] Encode(SparkplugPayload payload) => JsonSerializer.SerializeToUtf8Bytes(payload, SerializerOptions);

    public static SparkplugPayload? Decode(ReadOnlySpan<byte> json) => JsonSerializer.Deserialize<SparkplugPayload>(json, SerializerOptions);

    private static SparkplugMetric ToMetric(TagValue value, bool historical)
    {
        var finite = double.IsFinite(value.Value);
        return new SparkplugMetric
        {
            Name = value.Tag,
            Timestamp = value.TimestampMs,
            DataType = DoubleDataType,
            Value = finite ? value.Value : null,
            Quality = finite ? value.Quality : SparkplugQuality.Bad,
            Historical = historical ? true : null,
        };
    }
}
