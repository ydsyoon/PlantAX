using System.Text.Json;

namespace PlantAX.EdgeCollector.Sparkplug;

public static class RebirthCommand
{
    public static bool IsRebirthRequest(ReadOnlySpan<byte> payload)
    {
        try
        {
            using var document = JsonDocument.Parse(payload.ToArray());
            if (!document.RootElement.TryGetProperty("metrics", out var metrics) || metrics.ValueKind != JsonValueKind.Array)
            {
                return false;
            }
            foreach (var metric in metrics.EnumerateArray())
            {
                if (metric.TryGetProperty("name", out var name)
                    && name.GetString() == SparkplugPayloadFactory.RebirthMetric
                    && metric.TryGetProperty("value", out var value)
                    && IsTrue(value))
                {
                    return true;
                }
            }
            return false;
        }
        catch (JsonException)
        {
            return false;
        }
    }

    private static bool IsTrue(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.True => true,
        JsonValueKind.Number => value.TryGetInt32(out var number) && number != 0,
        JsonValueKind.String => bool.TryParse(value.GetString(), out var parsed) && parsed,
        _ => false,
    };
}
