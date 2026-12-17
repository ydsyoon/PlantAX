namespace PlantAX.EdgeCollector.Sparkplug;

public static class SparkplugQuality
{
    public const string Good = "GOOD";
    public const string Uncertain = "UNCERTAIN";
    public const string Bad = "BAD";

    private const uint SeverityMask = 0xC000_0000;
    private const uint UncertainSeverity = 0x4000_0000;

    public static string FromStatusCode(uint statusCode) => (statusCode & SeverityMask) switch
    {
        0 => Good,
        UncertainSeverity => Uncertain,
        _ => Bad,
    };
}
