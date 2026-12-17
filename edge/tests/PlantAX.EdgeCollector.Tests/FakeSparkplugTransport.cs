using System.Collections.Concurrent;
using System.Text.Json;
using PlantAX.EdgeCollector.Mqtt;

namespace PlantAX.EdgeCollector.Tests;

public sealed class FakeSparkplugTransport : ISparkplugTransport
{
    private volatile bool connected;

    public volatile bool AcceptConnections = true;

    public ConcurrentQueue<TransportConnectRequest> ConnectRequests { get; } = new();

    public ConcurrentQueue<PublishedMessage> Published { get; } = new();

    public bool IsConnected => connected;

    public event Func<Task>? Disconnected;

    public event Func<string, ReadOnlyMemory<byte>, Task>? MessageReceived;

    public Task ConnectAsync(TransportConnectRequest request, CancellationToken cancellationToken)
    {
        ConnectRequests.Enqueue(request);
        if (!AcceptConnections)
        {
            throw new InvalidOperationException("broker unavailable");
        }
        connected = true;
        return Task.CompletedTask;
    }

    public Task<bool> PublishAsync(string topic, byte[] payload, CancellationToken cancellationToken)
    {
        if (!connected)
        {
            return Task.FromResult(false);
        }
        Published.Enqueue(new PublishedMessage(topic, JsonDocument.Parse(payload).RootElement.Clone()));
        return Task.FromResult(true);
    }

    public async Task DropConnectionAsync()
    {
        AcceptConnections = false;
        connected = false;
        if (Disconnected is { } handler)
        {
            await handler();
        }
    }

    public Task DeliverAsync(string topic, string json) =>
        MessageReceived?.Invoke(topic, System.Text.Encoding.UTF8.GetBytes(json)) ?? Task.CompletedTask;

    public ValueTask DisposeAsync()
    {
        connected = false;
        return ValueTask.CompletedTask;
    }

    public sealed record PublishedMessage(string Topic, JsonElement Payload)
    {
        public string Type => Topic.Split('/')[2];

        public int? Seq => Payload.TryGetProperty("seq", out var seq) ? seq.GetInt32() : null;

        public bool Historical => Payload.TryGetProperty("historical", out var historical) && historical.GetBoolean();
    }
}
