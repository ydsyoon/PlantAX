using System.Threading.Channels;
using PlantAX.EdgeCollector.Buffering;
using PlantAX.EdgeCollector.Collection;
using PlantAX.EdgeCollector.Hosting;
using PlantAX.EdgeCollector.Sparkplug;

namespace PlantAX.EdgeCollector.Mqtt;

public sealed partial class SparkplugPublisherService : BackgroundService
{
    private readonly CollectorOptions options;
    private readonly ISparkplugTransport transport;
    private readonly TagValueStore store;
    private readonly StoreAndForwardBuffer buffer;
    private readonly CollectorState state;
    private readonly EdgeMetrics metrics;
    private readonly TimeProvider timeProvider;
    private readonly ILogger<SparkplugPublisherService> logger;
    private readonly SparkplugTopics topics;
    private readonly SparkplugPayloadFactory payloads;
    private readonly SequenceCounter sequence = new();
    private readonly Channel<MetricBatch> liveBatches = Channel.CreateUnbounded<MetricBatch>(new UnboundedChannelOptions { SingleReader = true, SingleWriter = true });
    private readonly SemaphoreSlim disconnectSignal = new(0);
    private long birthDeathSequence = -1;
    private volatile bool nodeBirthPending;
    private volatile bool rebirthRequested;
    private int deviceBirthCatalogVersion = -1;

    public SparkplugPublisherService(
        CollectorOptions options,
        ISparkplugTransport transport,
        TagValueStore store,
        StoreAndForwardBuffer buffer,
        CollectorState state,
        EdgeMetrics metrics,
        TimeProvider timeProvider,
        ILogger<SparkplugPublisherService> logger)
    {
        this.options = options;
        this.transport = transport;
        this.store = store;
        this.buffer = buffer;
        this.state = state;
        this.metrics = metrics;
        this.timeProvider = timeProvider;
        this.logger = logger;
        topics = new SparkplugTopics(options.GroupId, options.EdgeNodeId, options.DeviceId);
        payloads = new SparkplugPayloadFactory(options.GroupId, options.EdgeNodeId, options.DeviceId);
        transport.Disconnected += OnTransportDisconnectedAsync;
        transport.MessageReceived += OnMessageReceivedAsync;
    }

    public long BirthDeathSequence => Interlocked.Read(ref birthDeathSequence);

    protected override Task ExecuteAsync(CancellationToken stoppingToken) => Task.WhenAll(
        RunConnectionLoopAsync(stoppingToken),
        RunBatchingLoopAsync(stoppingToken),
        RunSendLoopAsync(stoppingToken));

    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        await base.StopAsync(cancellationToken);
        await transport.DisposeAsync();
    }

    private async Task RunConnectionLoopAsync(CancellationToken stoppingToken)
    {
        var delay = options.InitialBackoff;
        while (!stoppingToken.IsCancellationRequested)
        {
            if (transport.IsConnected)
            {
                await disconnectSignal.WaitAsync(TimeSpan.FromSeconds(1), stoppingToken).ConfigureAwait(false);
                continue;
            }
            state.MqttConnected = false;
            var nextBirthDeathSequence = (Interlocked.Read(ref birthDeathSequence) + 1) % 256;
            try
            {
                var death = SparkplugPayloadFactory.NodeDeath(Now(), nextBirthDeathSequence);
                await transport.ConnectAsync(
                    new TransportConnectRequest(options.MqttClientId, topics.NodeDeath, SparkplugPayloadFactory.Encode(death), [topics.NodeCommand]),
                    stoppingToken);
                Interlocked.Exchange(ref birthDeathSequence, nextBirthDeathSequence);
                nodeBirthPending = true;
                state.MqttConnected = true;
                delay = options.InitialBackoff;
                LogConnected(nextBirthDeathSequence);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception exception)
            {
                LogConnectFailed(options.MqttHost, options.MqttPort, exception.Message, delay.TotalSeconds);
                await Task.Delay(delay, timeProvider, stoppingToken).ConfigureAwait(false);
                delay = TimeSpan.FromTicks(Math.Min(delay.Ticks * 2, options.MaxBackoff.Ticks));
            }
        }
    }

    private async Task RunBatchingLoopAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(options.BatchInterval, timeProvider);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken).ConfigureAwait(false))
            {
                var batch = store.DrainChanges(Now());
                if (batch is not null)
                {
                    liveBatches.Writer.TryWrite(batch);
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
        finally
        {
            liveBatches.Writer.TryComplete();
        }
    }

    private async Task RunSendLoopAsync(CancellationToken stoppingToken)
    {
        try
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                await PublishBirthsIfNeededAsync(stoppingToken).ConfigureAwait(false);
                if (liveBatches.Reader.TryRead(out var batch))
                {
                    await SendOrBufferAsync(batch, stoppingToken).ConfigureAwait(false);
                    continue;
                }
                if (CanPublishDeviceData() && !buffer.IsEmpty)
                {
                    await ReplayAsync(stoppingToken).ConfigureAwait(false);
                    continue;
                }
                using var wait = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
                wait.CancelAfter(TimeSpan.FromMilliseconds(250));
                try
                {
                    if (!await liveBatches.Reader.WaitToReadAsync(wait.Token).ConfigureAwait(false))
                    {
                        return;
                    }
                }
                catch (OperationCanceledException) when (!stoppingToken.IsCancellationRequested)
                {
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
        finally
        {
            while (liveBatches.Reader.TryRead(out var remaining))
            {
                buffer.Append(remaining);
            }
        }
    }

    internal async Task PublishBirthsIfNeededAsync(CancellationToken cancellationToken)
    {
        if (!transport.IsConnected)
        {
            return;
        }
        if (nodeBirthPending || rebirthRequested)
        {
            rebirthRequested = false;
            sequence.Reset();
            var birth = payloads.NodeBirth(Now(), sequence.Next(), Interlocked.Read(ref birthDeathSequence));
            if (!await PublishAsync(topics.NodeBirth, birth, "NBIRTH", cancellationToken).ConfigureAwait(false))
            {
                return;
            }
            nodeBirthPending = false;
            deviceBirthCatalogVersion = -1;
        }
        if (store.TagCount > 0 && deviceBirthCatalogVersion != store.CatalogVersion)
        {
            var timestamp = Now();
            var snapshot = store.SnapshotForBirth(timestamp);
            var deviceBirth = payloads.DeviceBirth(timestamp, sequence.Next(), snapshot.SimClockH, snapshot.Values, snapshot.Units);
            if (await PublishAsync(topics.DeviceBirth, deviceBirth, "DBIRTH", cancellationToken).ConfigureAwait(false))
            {
                deviceBirthCatalogVersion = snapshot.CatalogVersion;
                LogDeviceBirth(snapshot.Values.Count);
            }
        }
    }

    private async Task SendOrBufferAsync(MetricBatch batch, CancellationToken cancellationToken)
    {
        if (CanPublishDeviceData() && buffer.IsEmpty)
        {
            var payload = payloads.DeviceData(sequence.Next(), batch, historical: false);
            if (await PublishAsync(topics.DeviceData, payload, "DDATA", cancellationToken).ConfigureAwait(false))
            {
                return;
            }
        }
        buffer.Append(batch);
    }

    private async Task ReplayAsync(CancellationToken cancellationToken)
    {
        var pending = buffer.PeekOldest(options.ReplayBatchesPerTick);
        var delivered = new List<long>(pending.Count);
        foreach (var buffered in pending)
        {
            var payload = payloads.DeviceData(sequence.Next(), buffered.Batch, historical: true);
            if (!await PublishAsync(topics.DeviceData, payload, "DDATA_HISTORICAL", cancellationToken).ConfigureAwait(false))
            {
                break;
            }
            delivered.Add(buffered.Id);
        }
        buffer.Remove(delivered);
        if (delivered.Count > 0)
        {
            LogReplayed(delivered.Count, buffer.RowCount);
        }
    }

    private bool CanPublishDeviceData() =>
        transport.IsConnected && !nodeBirthPending && deviceBirthCatalogVersion >= 0 && deviceBirthCatalogVersion == store.CatalogVersion;

    private async Task<bool> PublishAsync(string topic, SparkplugPayload payload, string messageType, CancellationToken cancellationToken)
    {
        var published = await transport.PublishAsync(topic, SparkplugPayloadFactory.Encode(payload), cancellationToken).ConfigureAwait(false);
        if (published)
        {
            metrics.RecordPublished(messageType);
        }
        return published;
    }

    private Task OnTransportDisconnectedAsync()
    {
        state.MqttConnected = false;
        nodeBirthPending = true;
        disconnectSignal.Release();
        return Task.CompletedTask;
    }

    private Task OnMessageReceivedAsync(string topic, ReadOnlyMemory<byte> payload)
    {
        if (topic == topics.NodeCommand && RebirthCommand.IsRebirthRequest(payload.Span))
        {
            LogRebirthRequested();
            rebirthRequested = true;
        }
        return Task.CompletedTask;
    }

    private long Now() => timeProvider.GetUtcNow().ToUnixTimeMilliseconds();

    [LoggerMessage(Level = LogLevel.Information, Message = "MQTT session established (bdSeq {BirthDeathSequence})")]
    private partial void LogConnected(long birthDeathSequence);

    [LoggerMessage(Level = LogLevel.Warning, Message = "MQTT connect to {Host}:{Port} failed: {Message}; retrying in {Seconds:F0}s")]
    private partial void LogConnectFailed(string host, int port, string message, double seconds);

    [LoggerMessage(Level = LogLevel.Information, Message = "DBIRTH published with {Count} metrics")]
    private partial void LogDeviceBirth(int count);

    [LoggerMessage(Level = LogLevel.Information, Message = "Replayed {Count} buffered batches, {Remaining} rows remaining")]
    private partial void LogReplayed(int count, long remaining);

    [LoggerMessage(Level = LogLevel.Information, Message = "Rebirth requested via NCMD")]
    private partial void LogRebirthRequested();
}
