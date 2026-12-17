using Opc.Ua;
using Opc.Ua.Client.Subscriptions;
using PlantAX.EdgeCollector.Collection;
using PlantAX.EdgeCollector.Sparkplug;

namespace PlantAX.EdgeCollector.OpcUa;

public sealed class TagNotificationHandler(TagValueStore store, string simClockTag, TimeProvider timeProvider) : ISubscriptionNotificationHandler
{
    private long notificationsReceived;

    public long NotificationsReceived => Interlocked.Read(ref notificationsReceived);

    public ValueTask OnDataChangeNotificationAsync(
        ISubscription subscription,
        uint sequenceNumber,
        DateTime publishTime,
        ReadOnlyMemory<DataValueChange> notification,
        PublishState publishStateMask,
        IReadOnlyList<string> stringTable)
    {
        foreach (var change in notification.Span)
        {
            var tag = change.MonitoredItem?.Name;
            if (string.IsNullOrEmpty(tag))
            {
                continue;
            }
            Interlocked.Increment(ref notificationsReceived);
            Apply(tag, change.Value);
        }
        return ValueTask.CompletedTask;
    }

    public void Apply(string tag, DataValue dataValue)
    {
        var hasNumber = dataValue.WrappedValue.TryGetValue(out double reading);
        if (tag == simClockTag)
        {
            if (hasNumber && !StatusCode.IsBad(dataValue.StatusCode))
            {
                store.RecordSimClock(reading);
            }
            return;
        }
        var timestampMs = dataValue.SourceTimestamp.IsNull
            ? timeProvider.GetUtcNow().ToUnixTimeMilliseconds()
            : dataValue.SourceTimestamp.ToDateTimeOffset().ToUnixTimeMilliseconds();
        var quality = hasNumber ? SparkplugQuality.FromStatusCode(dataValue.StatusCode.Code) : SparkplugQuality.Bad;
        store.Record(new TagValue(tag, hasNumber ? reading : double.NaN, timestampMs, quality));
    }

    public ValueTask OnEventDataNotificationAsync(
        ISubscription subscription,
        uint sequenceNumber,
        DateTime publishTime,
        ReadOnlyMemory<EventNotification> notification,
        PublishState publishStateMask,
        IReadOnlyList<string> stringTable) => ValueTask.CompletedTask;

    public ValueTask OnKeepAliveNotificationAsync(
        ISubscription subscription,
        uint sequenceNumber,
        DateTime publishTime,
        PublishState publishStateMask) => ValueTask.CompletedTask;

    public ValueTask OnSubscriptionStateChangedAsync(
        ISubscription subscription,
        SubscriptionState state,
        PublishState publishStateMask,
        CancellationToken ct) => ValueTask.CompletedTask;
}
