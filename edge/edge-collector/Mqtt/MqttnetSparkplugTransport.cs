using System.Buffers;
using MQTTnet;
using MQTTnet.Formatter;
using MQTTnet.Protocol;
using PlantAX.EdgeCollector.Hosting;

namespace PlantAX.EdgeCollector.Mqtt;

public sealed partial class MqttnetSparkplugTransport : ISparkplugTransport
{
    private readonly CollectorOptions options;
    private readonly ILogger<MqttnetSparkplugTransport> logger;
    private readonly MqttClientFactory factory = new();
    private readonly IMqttClient client;

    public MqttnetSparkplugTransport(CollectorOptions options, ILogger<MqttnetSparkplugTransport> logger)
    {
        this.options = options;
        this.logger = logger;
        client = factory.CreateMqttClient();
        client.DisconnectedAsync += OnDisconnectedAsync;
        client.ApplicationMessageReceivedAsync += OnMessageReceivedAsync;
    }

    public bool IsConnected => client.IsConnected;

    public event Func<Task>? Disconnected;

    public event Func<string, ReadOnlyMemory<byte>, Task>? MessageReceived;

    public async Task ConnectAsync(TransportConnectRequest request, CancellationToken cancellationToken)
    {
        var connectOptions = new MqttClientOptionsBuilder()
            .WithTcpServer(options.MqttHost, options.MqttPort)
            .WithClientId(request.ClientId)
            .WithProtocolVersion(MqttProtocolVersion.V500)
            .WithCleanStart(false)
            .WithSessionExpiryInterval(options.MqttSessionExpirySeconds)
            .WithKeepAlivePeriod(TimeSpan.FromSeconds(15))
            .WithTimeout(TimeSpan.FromSeconds(10))
            .WithWillTopic(request.WillTopic)
            .WithWillPayload(request.WillPayload)
            .WithWillQualityOfServiceLevel(MqttQualityOfServiceLevel.AtLeastOnce)
            .WithWillRetain(false)
            .Build();
        var result = await client.ConnectAsync(connectOptions, cancellationToken);
        if (result.ResultCode != MqttClientConnectResultCode.Success)
        {
            throw new InvalidOperationException($"MQTT connect rejected: {result.ResultCode} {result.ReasonString}");
        }
        if (request.CommandTopics.Count > 0)
        {
            var subscribe = factory.CreateSubscribeOptionsBuilder();
            foreach (var topic in request.CommandTopics)
            {
                subscribe.WithTopicFilter(topic, MqttQualityOfServiceLevel.AtLeastOnce);
            }
            await client.SubscribeAsync(subscribe.Build(), cancellationToken);
        }
        LogConnected(options.MqttHost, options.MqttPort, result.IsSessionPresent);
    }

    public async Task<bool> PublishAsync(string topic, byte[] payload, CancellationToken cancellationToken)
    {
        if (!client.IsConnected)
        {
            return false;
        }
        try
        {
            var message = new MqttApplicationMessageBuilder()
                .WithTopic(topic)
                .WithPayload(payload)
                .WithContentType("application/json")
                .WithQualityOfServiceLevel(MqttQualityOfServiceLevel.AtLeastOnce)
                .Build();
            var result = await client.PublishAsync(message, cancellationToken);
            return result.IsSuccess;
        }
        catch (Exception exception) when (exception is MQTTnet.Exceptions.MqttCommunicationException or InvalidOperationException or OperationCanceledException && !cancellationToken.IsCancellationRequested)
        {
            LogPublishFailed(topic, exception.Message);
            return false;
        }
    }

    public async ValueTask DisposeAsync()
    {
        client.DisconnectedAsync -= OnDisconnectedAsync;
        client.ApplicationMessageReceivedAsync -= OnMessageReceivedAsync;
        if (client.IsConnected)
        {
            try
            {
                using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(3));
                await client.DisconnectAsync(new MqttClientDisconnectOptionsBuilder()
                    .WithReason(MqttClientDisconnectOptionsReason.DisconnectWithWillMessage)
                    .Build(), timeout.Token);
            }
            catch (Exception exception) when (exception is MQTTnet.Exceptions.MqttCommunicationException or OperationCanceledException)
            {
                LogPublishFailed("disconnect", exception.Message);
            }
        }
        client.Dispose();
    }

    private Task OnDisconnectedAsync(MqttClientDisconnectedEventArgs args)
    {
        LogDisconnected(args.Reason.ToString());
        return Disconnected?.Invoke() ?? Task.CompletedTask;
    }

    private Task OnMessageReceivedAsync(MqttApplicationMessageReceivedEventArgs args)
    {
        var payload = args.ApplicationMessage.Payload.ToArray();
        return MessageReceived?.Invoke(args.ApplicationMessage.Topic, payload) ?? Task.CompletedTask;
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "MQTT connected to {Host}:{Port} (session present: {SessionPresent})")]
    private partial void LogConnected(string host, int port, bool sessionPresent);

    [LoggerMessage(Level = LogLevel.Warning, Message = "MQTT disconnected ({Reason})")]
    private partial void LogDisconnected(string reason);

    [LoggerMessage(Level = LogLevel.Warning, Message = "MQTT publish to {Topic} failed: {Message}")]
    private partial void LogPublishFailed(string topic, string message);
}
