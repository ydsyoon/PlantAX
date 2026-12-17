using Microsoft.Extensions.DependencyInjection.Extensions;
using Opc.Ua;
using PlantAX.EdgeCollector.Buffering;
using PlantAX.EdgeCollector.Collection;
using PlantAX.EdgeCollector.Mqtt;
using PlantAX.EdgeCollector.OpcUa;

namespace PlantAX.EdgeCollector.Hosting;

public static class CollectorServiceCollectionExtensions
{
    public static IServiceCollection AddEdgeCollector(this IServiceCollection services, CollectorOptions options)
    {
        services.AddSingleton(options);
        services.TryAddSingleton(TimeProvider.System);
        services.AddSingleton<CollectorState>();
        services.AddSingleton<EdgeMetrics>();
        services.AddSingleton(_ => new DeadbandFilter(options.Deadbands));
        services.AddSingleton<TagValueStore>();
        services.AddSingleton(provider => new StoreAndForwardBuffer(
            options.BufferPath,
            options.BufferMaxAge,
            options.BufferMaxRows,
            provider.GetRequiredService<TimeProvider>()));
        services.TryAddSingleton<ISparkplugTransport, MqttnetSparkplugTransport>();
        services.AddHostedService<OpcUaCollectorService>();
        services.AddHostedService<SparkplugPublisherService>();

        services.AddOpcUa().AddClient(client =>
        {
            client.ApplicationName = "PlantAX Edge Collector";
            client.ApplicationUri = "urn:plantax:edge-collector";
            client.ProductUri = "urn:plantax:edge-collector:product";
            client.SubjectName = "CN=edge-collector, O=PlantAX, DC=localhost";
            client.PkiRoot = options.PkiRoot;
            client.AutoAcceptUntrustedCertificates = true;
        });
        return services;
    }
}
