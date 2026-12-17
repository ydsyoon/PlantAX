using Prometheus;

namespace PlantAX.EdgeCollector.Hosting;

public sealed class EdgeMetrics
{
    private readonly Gauge bufferedMessages = Metrics.CreateGauge("plantax_edge_buffered_messages", "Metric rows waiting in the store-and-forward buffer");
    private readonly Counter publishedTotal = Metrics.CreateCounter("plantax_edge_published_total", "Sparkplug messages published to MQTT", new CounterConfiguration { LabelNames = ["type"] });
    private readonly Gauge mqttConnected = Metrics.CreateGauge("plantax_edge_mqtt_connected", "1 when the MQTT session is connected");
    private readonly Gauge opcUaConnected = Metrics.CreateGauge("plantax_edge_opcua_connected", "1 when the OPC UA session is connected");

    public void RecordPublished(string messageType) => publishedTotal.WithLabels(messageType).Inc();

    public void Capture(CollectorState state, long bufferedRows)
    {
        bufferedMessages.Set(bufferedRows);
        mqttConnected.Set(state.MqttConnected ? 1 : 0);
        opcUaConnected.Set(state.OpcUaConnected ? 1 : 0);
    }
}
