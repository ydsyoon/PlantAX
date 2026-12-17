using System.Text.Json;
using PlantAX.EdgeCollector.Collection;
using PlantAX.EdgeCollector.Sparkplug;

namespace PlantAX.EdgeCollector.Tests;

public sealed class SparkplugPayloadTests
{
    private readonly SparkplugPayloadFactory factory = new("ULSAN", "edge-01", "CDU");

    [Fact]
    public void DeviceDataMatchesContractShape()
    {
        var batch = new MetricBatch(1_765_000_000_000, 12.5, [new TagValue("P-101.VIB", 2.03, 1_765_000_000_000, SparkplugQuality.Good)]);
        using var json = Parse(factory.DeviceData(17, batch, historical: false));
        var root = json.RootElement;
        Assert.Equal(1_765_000_000_000, root.GetProperty("timestamp").GetInt64());
        Assert.Equal(17, root.GetProperty("seq").GetInt32());
        Assert.Equal("ULSAN", root.GetProperty("site").GetString());
        Assert.Equal("edge-01", root.GetProperty("edge").GetString());
        Assert.Equal("CDU", root.GetProperty("device").GetString());
        Assert.Equal(12.5, root.GetProperty("simClockH").GetDouble());
        Assert.False(root.TryGetProperty("historical", out _));
        var metric = Assert.Single(root.GetProperty("metrics").EnumerateArray());
        Assert.Equal("P-101.VIB", metric.GetProperty("name").GetString());
        Assert.Equal(1_765_000_000_000, metric.GetProperty("timestamp").GetInt64());
        Assert.Equal("Double", metric.GetProperty("dataType").GetString());
        Assert.Equal(2.03, metric.GetProperty("value").GetDouble());
        Assert.Equal("GOOD", metric.GetProperty("quality").GetString());
        Assert.Equal(["name", "timestamp", "dataType", "value", "quality"], metric.EnumerateObject().Select(property => property.Name));
    }

    [Fact]
    public void HistoricalReplayKeepsOriginalTimestampsAndFlags()
    {
        var batch = new MetricBatch(1_000, 1.0, [new TagValue("C-101.TOP_TEMP", 121.2, 900, SparkplugQuality.Good)]);
        using var json = Parse(factory.DeviceData(3, batch, historical: true));
        Assert.True(json.RootElement.GetProperty("historical").GetBoolean());
        Assert.Equal(1_000, json.RootElement.GetProperty("timestamp").GetInt64());
        var metric = Assert.Single(json.RootElement.GetProperty("metrics").EnumerateArray());
        Assert.Equal(900, metric.GetProperty("timestamp").GetInt64());
        Assert.True(metric.GetProperty("historical").GetBoolean());
    }

    [Fact]
    public void NodeBirthCarriesBdSeqAndRebirthControl()
    {
        using var json = Parse(factory.NodeBirth(5_000, 0, 42));
        Assert.Equal(0, json.RootElement.GetProperty("seq").GetInt32());
        Assert.False(json.RootElement.TryGetProperty("device", out _));
        var metrics = json.RootElement.GetProperty("metrics").EnumerateArray().ToList();
        Assert.Equal("bdSeq", metrics[0].GetProperty("name").GetString());
        Assert.Equal(42, metrics[0].GetProperty("value").GetInt64());
        Assert.Equal("Node Control/Rebirth", metrics[1].GetProperty("name").GetString());
        Assert.False(metrics[1].GetProperty("value").GetBoolean());
    }

    [Fact]
    public void NodeDeathIsMinimal()
    {
        var encoded = SparkplugPayloadFactory.Encode(SparkplugPayloadFactory.NodeDeath(7_000, 9));
        Assert.Equal("""{"timestamp":7000,"metrics":[{"name":"bdSeq","value":9}]}""", System.Text.Encoding.UTF8.GetString(encoded));
    }

    [Fact]
    public void DeviceBirthIncludesUnitProperty()
    {
        var values = new[]
        {
            new TagValue("P-101.VIB", 2.0, 10, SparkplugQuality.Good),
            new TagValue("C-101.FEED_FLOW", 450, 10, SparkplugQuality.Good),
        };
        var units = new Dictionary<string, string> { ["P-101.VIB"] = "mm/s", ["C-101.FEED_FLOW"] = "t/h" };
        using var json = Parse(factory.DeviceBirth(10, 1, 0.5, values, units));
        var metrics = json.RootElement.GetProperty("metrics").EnumerateArray().ToList();
        Assert.Equal(["C-101.FEED_FLOW", "P-101.VIB"], metrics.Select(metric => metric.GetProperty("name").GetString()));
        Assert.Equal("mm/s", metrics[1].GetProperty("properties").GetProperty("unit").GetString());
    }

    [Fact]
    public void NonFiniteValuesAreSentAsBadNull()
    {
        var batch = new MetricBatch(1, null, [new TagValue("H-101.CO", double.NaN, 1, SparkplugQuality.Good)]);
        using var json = Parse(factory.DeviceData(0, batch, historical: false));
        Assert.False(json.RootElement.TryGetProperty("simClockH", out _));
        var metric = Assert.Single(json.RootElement.GetProperty("metrics").EnumerateArray());
        Assert.Equal(JsonValueKind.Null, metric.GetProperty("value").ValueKind);
        Assert.Equal("BAD", metric.GetProperty("quality").GetString());
    }

    [Fact]
    public void TopicsFollowSparkplugNamespace()
    {
        var topics = new SparkplugTopics("ULSAN", "edge-01", "CDU");
        Assert.Equal("spBv1.0/ULSAN/NBIRTH/edge-01", topics.NodeBirth);
        Assert.Equal("spBv1.0/ULSAN/NDEATH/edge-01", topics.NodeDeath);
        Assert.Equal("spBv1.0/ULSAN/NCMD/edge-01", topics.NodeCommand);
        Assert.Equal("spBv1.0/ULSAN/DBIRTH/edge-01/CDU", topics.DeviceBirth);
        Assert.Equal("spBv1.0/ULSAN/DDATA/edge-01/CDU", topics.DeviceData);
    }

    [Fact]
    public void SequenceWrapsAfter255()
    {
        var counter = new SequenceCounter();
        var values = Enumerable.Range(0, 258).Select(_ => counter.Next()).ToList();
        Assert.Equal(0, values[0]);
        Assert.Equal(255, values[255]);
        Assert.Equal(0, values[256]);
        Assert.Equal(1, values[257]);
        counter.Reset();
        Assert.Equal(0, counter.Next());
    }

    [Theory]
    [InlineData(0x0000_0000u, "GOOD")]
    [InlineData(0x0096_0000u, "GOOD")]
    [InlineData(0x408F_0000u, "UNCERTAIN")]
    [InlineData(0x4090_0000u, "UNCERTAIN")]
    [InlineData(0x8000_0000u, "BAD")]
    [InlineData(0x8031_0000u, "BAD")]
    [InlineData(0xC000_0000u, "BAD")]
    public void QualityMapsFromStatusSeverity(uint statusCode, string expected)
    {
        Assert.Equal(expected, SparkplugQuality.FromStatusCode(statusCode));
    }

    [Fact]
    public void QualityMapsOpcUaSymbolicCodes()
    {
        Assert.Equal("GOOD", SparkplugQuality.FromStatusCode(Opc.Ua.StatusCodes.Good.Code));
        Assert.Equal("UNCERTAIN", SparkplugQuality.FromStatusCode(Opc.Ua.StatusCodes.UncertainLastUsableValue.Code));
        Assert.Equal("BAD", SparkplugQuality.FromStatusCode(Opc.Ua.StatusCodes.BadCommunicationError.Code));
    }

    [Theory]
    [InlineData("""{"timestamp":1,"metrics":[{"name":"Node Control/Rebirth","value":true}]}""", true)]
    [InlineData("""{"metrics":[{"name":"Node Control/Rebirth","value":1}]}""", true)]
    [InlineData("""{"metrics":[{"name":"Node Control/Rebirth","value":false}]}""", false)]
    [InlineData("""{"metrics":[{"name":"Node Control/Reboot","value":true}]}""", false)]
    [InlineData("not json", false)]
    public void RebirthCommandIsRecognised(string payload, bool expected)
    {
        Assert.Equal(expected, RebirthCommand.IsRebirthRequest(System.Text.Encoding.UTF8.GetBytes(payload)));
    }

    private static JsonDocument Parse(SparkplugPayload payload) => JsonDocument.Parse(SparkplugPayloadFactory.Encode(payload));
}
