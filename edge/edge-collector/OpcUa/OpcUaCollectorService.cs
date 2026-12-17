using Opc.Ua;
using Opc.Ua.Client;
using Opc.Ua.Configuration;
using PlantAX.EdgeCollector.Collection;
using PlantAX.EdgeCollector.Hosting;
using PlantAX.EdgeCollector.Sparkplug;
using SubscriptionOptions = Opc.Ua.Client.Subscriptions.SubscriptionOptions;

namespace PlantAX.EdgeCollector.OpcUa;

public sealed partial class OpcUaCollectorService(
    CollectorOptions options,
    IOpcUaApplicationConfigurationProvider configurationProvider,
    ITelemetryContext telemetry,
    TagValueStore store,
    CollectorState state,
    TimeProvider timeProvider,
    ILogger<OpcUaCollectorService> logger) : BackgroundService
{
    private static readonly TimeSpan ConnectionPollInterval = TimeSpan.FromMilliseconds(500);
    private static readonly TimeSpan SessionAbandonAfter = TimeSpan.FromMinutes(3);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var configuration = await configurationProvider.GetAsync(stoppingToken);
        var (securityMode, securityPolicy) = OpcUaSecurity.Parse(options.OpcUaSecurityMode);
        var delay = options.InitialBackoff;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await RunSessionAsync(configuration, securityMode, securityPolicy, stoppingToken);
                delay = options.InitialBackoff;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception exception)
            {
                LogSessionFailed(exception, options.OpcUaEndpoint);
            }
            MarkDisconnected();
            await Task.Delay(delay, timeProvider, stoppingToken);
            delay = TimeSpan.FromTicks(Math.Min(delay.Ticks * 2, options.MaxBackoff.Ticks));
        }
    }

    private async Task RunSessionAsync(ApplicationConfiguration configuration, MessageSecurityMode securityMode, string securityPolicy, CancellationToken stoppingToken)
    {
        LogConnecting(options.OpcUaEndpoint, securityMode);
        await using var session = await new ManagedSessionBuilder(configuration, telemetry)
            .UseEndpoint(options.OpcUaEndpoint, securityMode, securityPolicy)
            .WithSessionName(options.MqttClientId)
            .WithCheckDomain(false)
            .WithReconnectPolicy(policy => policy with
            {
                Strategy = BackoffStrategy.Exponential,
                InitialDelay = options.InitialBackoff,
                MaxDelay = options.MaxBackoff,
                MaxTotalReconnectTime = TimeSpan.FromMinutes(2),
            })
            .ConnectAsync(stoppingToken);

        var tags = await new TagDiscovery(session, options.OpcUaNamespaceUri, options.OpcUaUnitBrowseName).DiscoverAsync(stoppingToken);
        var metricTags = tags.Where(tag => tag.Name != options.SimClockTag).ToList();
        if (metricTags.Count == 0)
        {
            throw new InvalidOperationException("No tag variables discovered");
        }
        store.ReplaceCatalog(metricTags.ToDictionary(tag => tag.Name, tag => tag.Unit, StringComparer.Ordinal));
        LogDiscovered(metricTags.Count, tags.Count - metricTags.Count);

        var handler = new TagNotificationHandler(store, options.SimClockTag, timeProvider);
        var subscription = session.AddSubscription(handler, new SubscriptionOptions
        {
            PublishingInterval = TimeSpan.FromMilliseconds(options.PublishingIntervalMs),
            KeepAliveCount = 10,
            LifetimeCount = 600,
            PublishingEnabled = true,
        });
        await using (subscription)
        {
            foreach (var tag in tags)
            {
                subscription.TryAddMonitoredItem(tag.Name, tag.NodeId, item => item with
                {
                    SamplingInterval = TimeSpan.FromMilliseconds(options.SamplingIntervalMs),
                    QueueSize = 1,
                    DiscardOldest = true,
                    TimestampsToReturn = TimestampsToReturn.Both,
                }, out _);
            }
            state.OpcUaConnected = true;
            await MonitorSessionAsync(session, stoppingToken);
        }
    }

    private async Task MonitorSessionAsync(ManagedSession session, CancellationToken stoppingToken)
    {
        var connected = true;
        var disconnectedSince = DateTimeOffset.MaxValue;
        while (!stoppingToken.IsCancellationRequested)
        {
            await Task.Delay(ConnectionPollInterval, timeProvider, stoppingToken);
            var nowConnected = session.Connected && !session.Reconnecting;
            if (!nowConnected && timeProvider.GetUtcNow() - disconnectedSince > SessionAbandonAfter)
            {
                throw new TimeoutException("OPC UA session did not recover, recreating");
            }
            if (nowConnected == connected)
            {
                continue;
            }
            disconnectedSince = nowConnected ? DateTimeOffset.MaxValue : timeProvider.GetUtcNow();
            connected = nowConnected;
            if (connected)
            {
                LogReconnected();
                state.OpcUaConnected = true;
            }
            else
            {
                LogConnectionLost();
                MarkDisconnected();
            }
        }
    }

    private void MarkDisconnected()
    {
        if (state.OpcUaConnected)
        {
            store.MarkAll(SparkplugQuality.Bad, timeProvider.GetUtcNow().ToUnixTimeMilliseconds());
        }
        state.OpcUaConnected = false;
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Connecting to OPC UA server {Endpoint} ({Mode})")]
    private partial void LogConnecting(string endpoint, MessageSecurityMode mode);

    [LoggerMessage(Level = LogLevel.Information, Message = "Discovered {Metrics} metric tags and {Auxiliary} auxiliary variables")]
    private partial void LogDiscovered(int metrics, int auxiliary);

    [LoggerMessage(Level = LogLevel.Warning, Message = "OPC UA session to {Endpoint} failed")]
    private partial void LogSessionFailed(Exception exception, string endpoint);

    [LoggerMessage(Level = LogLevel.Warning, Message = "OPC UA connection lost, values marked BAD")]
    private partial void LogConnectionLost();

    [LoggerMessage(Level = LogLevel.Information, Message = "OPC UA connection restored")]
    private partial void LogReconnected();
}
