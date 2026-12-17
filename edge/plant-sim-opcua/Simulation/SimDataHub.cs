namespace PlantAX.PlantSimOpcUa.Simulation;

public sealed class SimDataHub
{
    private readonly TaskCompletionSource<IReadOnlyList<TagDefinition>> tagDefinitions =
        new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly Lock gate = new();
    private ITagSnapshotSink? sink;
    private TagSnapshotData? lastSnapshot;
    private bool streamConnected;
    private long snapshotsReceived;

    public bool StreamConnected
    {
        get { lock (gate) { return streamConnected; } }
    }

    public long SnapshotsReceived => Interlocked.Read(ref snapshotsReceived);

    public TagSnapshotData? LastSnapshot
    {
        get { lock (gate) { return lastSnapshot; } }
    }

    public bool AddressSpaceReady
    {
        get { lock (gate) { return sink is not null; } }
    }

    public int TagCount => tagDefinitions.Task.IsCompletedSuccessfully ? tagDefinitions.Task.Result.Count : 0;

    public Task<IReadOnlyList<TagDefinition>> WaitForTagDefinitionsAsync(CancellationToken cancellationToken) =>
        tagDefinitions.Task.WaitAsync(cancellationToken);

    public void PublishTagDefinitions(IReadOnlyList<TagDefinition> definitions) =>
        tagDefinitions.TrySetResult(definitions);

    public void AttachSink(ITagSnapshotSink snapshotSink)
    {
        TagSnapshotData? pending;
        bool connected;
        lock (gate)
        {
            sink = snapshotSink;
            pending = lastSnapshot;
            connected = streamConnected;
        }
        if (pending is not null)
        {
            snapshotSink.ApplySnapshot(pending);
            if (!connected)
            {
                snapshotSink.MarkLastUsable();
            }
        }
    }

    public void DetachSink(ITagSnapshotSink snapshotSink)
    {
        lock (gate)
        {
            if (ReferenceEquals(sink, snapshotSink))
            {
                sink = null;
            }
        }
    }

    public void OnSnapshot(TagSnapshotData snapshot)
    {
        ITagSnapshotSink? target;
        lock (gate)
        {
            lastSnapshot = snapshot;
            streamConnected = true;
            target = sink;
        }
        Interlocked.Increment(ref snapshotsReceived);
        target?.ApplySnapshot(snapshot);
    }

    public void OnStreamLost()
    {
        ITagSnapshotSink? target;
        lock (gate)
        {
            var wasConnected = streamConnected;
            streamConnected = false;
            target = wasConnected ? sink : null;
        }
        target?.MarkLastUsable();
    }
}
