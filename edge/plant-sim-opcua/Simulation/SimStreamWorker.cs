using Grpc.Core;
using Grpc.Net.Client;
using PlantAX.PlantSimOpcUa.Hosting;
using PlantAX.Sim.V1;

namespace PlantAX.PlantSimOpcUa.Simulation;

public sealed partial class SimStreamWorker(
    PlantSimOptions options,
    SimDataHub hub,
    ILogger<SimStreamWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var channel = GrpcChannel.ForAddress(options.SimGrpcUri);
        var client = new PlantSim.PlantSimClient(channel);
        try
        {
            await LoadTagDefinitionsAsync(client, stoppingToken);
            await StreamSnapshotsAsync(client, stoppingToken);
        }
        catch (Exception exception) when (stoppingToken.IsCancellationRequested && exception is OperationCanceledException or RpcException)
        {
            hub.OnStreamLost();
        }
    }

    private async Task LoadTagDefinitionsAsync(PlantSim.PlantSimClient client, CancellationToken stoppingToken)
    {
        var backoff = new ExponentialBackoff(options.InitialBackoff, options.MaxBackoff);
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var response = await client.GetTagMetaAsync(new TagMetaRequest(), deadline: DateTime.UtcNow.AddSeconds(10), cancellationToken: stoppingToken);
                var definitions = response.Tags
                    .Where(tag => !string.IsNullOrWhiteSpace(tag.Name))
                    .Select(ToDefinition)
                    .ToList();
                if (definitions.Count > 0)
                {
                    LogTagMetaLoaded(definitions.Count);
                    hub.PublishTagDefinitions(definitions);
                    return;
                }
                LogTagMetaEmpty();
            }
            catch (RpcException exception) when (!stoppingToken.IsCancellationRequested)
            {
                LogTagMetaUnavailable(options.SimGrpcAddress, exception.StatusCode);
            }
            await Task.Delay(backoff.NextDelay(), stoppingToken);
        }
    }

    private async Task StreamSnapshotsAsync(PlantSim.PlantSimClient client, CancellationToken stoppingToken)
    {
        var backoff = new ExponentialBackoff(options.InitialBackoff, options.MaxBackoff);
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var call = client.StreamTags(new StreamTagsRequest { IntervalMs = options.StreamIntervalMs }, cancellationToken: stoppingToken);
                await foreach (var snapshot in call.ResponseStream.ReadAllAsync(stoppingToken))
                {
                    backoff.Reset();
                    hub.OnSnapshot(ToSnapshotData(snapshot));
                }
                LogStreamEnded();
            }
            catch (RpcException exception) when (!stoppingToken.IsCancellationRequested)
            {
                LogStreamLost(exception.StatusCode);
            }
            hub.OnStreamLost();
            var delay = backoff.NextDelay();
            LogReconnecting(delay.TotalSeconds);
            await Task.Delay(delay, stoppingToken);
        }
    }

    internal static TagDefinition ToDefinition(TagMeta tag) => new(
        tag.Name,
        tag.Unit,
        string.IsNullOrWhiteSpace(tag.Equipment) ? EquipmentOf(tag.Name) : tag.Equipment,
        tag.Description,
        string.IsNullOrWhiteSpace(tag.Uom) ? tag.Unit : tag.Uom,
        tag.HasLo ? tag.Lo : null,
        tag.HasHi ? tag.Hi : null);

    internal static TagSnapshotData ToSnapshotData(TagSnapshot snapshot) => new(
        snapshot.Ts,
        snapshot.SimTimeMs,
        snapshot.SimClockH,
        snapshot.Values.ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal));

    private static string EquipmentOf(string tagName)
    {
        var separator = tagName.IndexOf('.', StringComparison.Ordinal);
        return separator > 0 ? tagName[..separator] : tagName;
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Loaded {Count} tag definitions from process-sim")]
    private partial void LogTagMetaLoaded(int count);

    [LoggerMessage(Level = LogLevel.Warning, Message = "process-sim returned no tag definitions, retrying")]
    private partial void LogTagMetaEmpty();

    [LoggerMessage(Level = LogLevel.Warning, Message = "GetTagMeta failed at {Address} ({Status}), retrying")]
    private partial void LogTagMetaUnavailable(string address, StatusCode status);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Tag stream ended by server")]
    private partial void LogStreamEnded();

    [LoggerMessage(Level = LogLevel.Warning, Message = "Tag stream lost ({Status})")]
    private partial void LogStreamLost(StatusCode status);

    [LoggerMessage(Level = LogLevel.Information, Message = "Reconnecting tag stream in {Seconds:F1}s")]
    private partial void LogReconnecting(double seconds);
}
