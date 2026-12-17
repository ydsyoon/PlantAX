namespace PlantAX.EdgeCollector.Hosting;

public sealed class CollectorState
{
    private volatile bool mqttConnected;
    private volatile bool opcUaConnected;

    public bool MqttConnected
    {
        get => mqttConnected;
        set => mqttConnected = value;
    }

    public bool OpcUaConnected
    {
        get => opcUaConnected;
        set => opcUaConnected = value;
    }
}
