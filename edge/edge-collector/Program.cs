using PlantAX.EdgeCollector.Buffering;
using PlantAX.EdgeCollector.Hosting;
using Prometheus;

var builder = WebApplication.CreateBuilder(args);
var options = CollectorOptions.FromConfiguration(builder.Configuration, builder.Environment.ContentRootPath);

builder.WebHost.UseUrls($"http://0.0.0.0:{options.HealthPort}");
builder.Services.Configure<HostOptions>(host =>
{
    host.ServicesStartConcurrently = true;
    host.ServicesStopConcurrently = true;
});
builder.Services.AddEdgeCollector(options);

var app = builder.Build();
var metrics = app.Services.GetRequiredService<EdgeMetrics>();
var state = app.Services.GetRequiredService<CollectorState>();
var buffer = app.Services.GetRequiredService<StoreAndForwardBuffer>();
Metrics.DefaultRegistry.AddBeforeCollectCallback(() => metrics.Capture(state, buffer.RowCount));

app.MapCollectorHealth();
app.MapMetrics("/metrics");

await app.RunAsync();

public partial class Program;
