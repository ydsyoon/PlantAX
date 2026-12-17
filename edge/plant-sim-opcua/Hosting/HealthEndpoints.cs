using PlantAX.PlantSimOpcUa.Simulation;

namespace PlantAX.PlantSimOpcUa.Hosting;

public static class HealthEndpoints
{
    public static IEndpointRouteBuilder MapPlantSimHealth(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/health", (SimDataHub hub, PlantSimOptions options) =>
        {
            var lastSnapshot = hub.LastSnapshot;
            return Results.Json(new HealthResponse(
                "UP",
                options.EndpointUrl,
                hub.AddressSpaceReady,
                hub.StreamConnected,
                hub.TagCount,
                lastSnapshot?.TimestampMs,
                lastSnapshot?.SimClockHours));
        });
        return endpoints;
    }

    public sealed record HealthResponse(
        string Status,
        string Endpoint,
        bool AddressSpaceReady,
        bool SimConnected,
        int Tags,
        long? LastSnapshotTs,
        double? SimClockH);
}
