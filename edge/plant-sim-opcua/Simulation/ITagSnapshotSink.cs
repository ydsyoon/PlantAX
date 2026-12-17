namespace PlantAX.PlantSimOpcUa.Simulation;

public interface ITagSnapshotSink
{
    void ApplySnapshot(TagSnapshotData snapshot);

    void MarkLastUsable();
}
