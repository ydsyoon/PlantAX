using PlantAX.EdgeCollector.Buffering;
using PlantAX.EdgeCollector.Collection;

namespace PlantAX.EdgeCollector.Hosting;

public static class HealthEndpoints
{
    public static IEndpointRouteBuilder MapCollectorHealth(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/health", (CollectorState state, StoreAndForwardBuffer buffer, TagValueStore store) =>
            Results.Json(new HealthResponse("UP", state.MqttConnected, state.OpcUaConnected, buffer.RowCount, store.TagCount, store.SimClockH)));
        return endpoints;
    }

    public sealed record HealthResponse(
        string Status,
        bool MqttConnected,
        bool OpcuaConnected,
        long Buffered,
        int Tags,
        double? SimClockH);
}
