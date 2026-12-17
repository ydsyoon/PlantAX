using Prometheus;
using PlantAX.PlantSimOpcUa.Simulation;

namespace PlantAX.PlantSimOpcUa.Hosting;

public sealed class PlantSimMetrics
{
    private readonly Gauge simConnected = Metrics.CreateGauge("plantax_opcua_sim_connected", "1 when the process-sim gRPC stream is connected");
    private readonly Gauge tagCount = Metrics.CreateGauge("plantax_opcua_tags", "Number of tag variables exposed in the OPC UA address space");
    private readonly Gauge addressSpaceReady = Metrics.CreateGauge("plantax_opcua_address_space_ready", "1 when the OPC UA address space has been built");
    private readonly Gauge snapshotsReceived = Metrics.CreateGauge("plantax_opcua_snapshots_received", "Snapshots received from process-sim since start");

    public void Capture(SimDataHub hub)
    {
        simConnected.Set(hub.StreamConnected ? 1 : 0);
        tagCount.Set(hub.TagCount);
        addressSpaceReady.Set(hub.AddressSpaceReady ? 1 : 0);
        snapshotsReceived.Set(hub.SnapshotsReceived);
    }
}
