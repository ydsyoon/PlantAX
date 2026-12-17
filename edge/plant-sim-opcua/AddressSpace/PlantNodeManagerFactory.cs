using Opc.Ua;
using Opc.Ua.Server;
using PlantAX.PlantSimOpcUa.Hosting;
using PlantAX.PlantSimOpcUa.Simulation;

namespace PlantAX.PlantSimOpcUa.AddressSpace;

public sealed class PlantNodeManagerFactory(SimDataHub hub) : IAsyncNodeManagerFactory
{
    public ArrayOf<string> NamespacesUris => [PlantSimOptions.NamespaceUri];

    public ValueTask<IAsyncNodeManager> CreateAsync(
        IServerInternal server,
        ApplicationConfiguration configuration,
        CancellationToken cancellationToken = default)
    {
        IAsyncNodeManager nodeManager = new PlantNodeManager(server, configuration, hub);
        return ValueTask.FromResult(nodeManager);
    }
}
