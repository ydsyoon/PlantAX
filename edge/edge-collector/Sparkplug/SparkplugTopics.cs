namespace PlantAX.EdgeCollector.Sparkplug;

public sealed record SparkplugTopics(string GroupId, string EdgeNodeId, string DeviceId)
{
    public const string Namespace = "spBv1.0";

    public string NodeBirth => $"{Namespace}/{GroupId}/NBIRTH/{EdgeNodeId}";
    public string NodeDeath => $"{Namespace}/{GroupId}/NDEATH/{EdgeNodeId}";
    public string NodeCommand => $"{Namespace}/{GroupId}/NCMD/{EdgeNodeId}";
    public string DeviceBirth => $"{Namespace}/{GroupId}/DBIRTH/{EdgeNodeId}/{DeviceId}";
    public string DeviceData => $"{Namespace}/{GroupId}/DDATA/{EdgeNodeId}/{DeviceId}";
    public string DeviceDeath => $"{Namespace}/{GroupId}/DDEATH/{EdgeNodeId}/{DeviceId}";
}
