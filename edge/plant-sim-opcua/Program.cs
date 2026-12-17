using Opc.Ua;
using Opc.Ua.Server.Hosting;
using PlantAX.PlantSimOpcUa.AddressSpace;
using PlantAX.PlantSimOpcUa.Hosting;
using PlantAX.PlantSimOpcUa.Simulation;
using Prometheus;

var builder = WebApplication.CreateBuilder(args);
var options = PlantSimOptions.FromConfiguration(builder.Configuration, builder.Environment.ContentRootPath);

builder.WebHost.UseUrls($"http://0.0.0.0:{options.HealthPort}");
builder.Services.Configure<HostOptions>(host =>
{
    host.ServicesStartConcurrently = true;
    host.ServicesStopConcurrently = true;
});
builder.Services.AddPlantSimOpcUa(options);

var app = builder.Build();
var metrics = app.Services.GetRequiredService<PlantSimMetrics>();
var hub = app.Services.GetRequiredService<SimDataHub>();
Metrics.DefaultRegistry.AddBeforeCollectCallback(() => metrics.Capture(hub));

app.MapPlantSimHealth();
app.MapMetrics("/metrics");

await app.RunAsync();

public partial class Program;
