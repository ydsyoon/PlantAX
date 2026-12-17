namespace PlantAX.EdgeCollector.Mqtt;

public interface ISparkplugTransport : IAsyncDisposable
{
    bool IsConnected { get; }

    event Func<Task>? Disconnected;

    event Func<string, ReadOnlyMemory<byte>, Task>? MessageReceived;

    Task ConnectAsync(TransportConnectRequest request, CancellationToken cancellationToken);

    Task<bool> PublishAsync(string topic, byte[] payload, CancellationToken cancellationToken);
}

public sealed record TransportConnectRequest(
    string ClientId,
    string WillTopic,
    byte[] WillPayload,
    IReadOnlyList<string> CommandTopics);
