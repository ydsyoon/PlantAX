using Opc.Ua;

namespace PlantAX.EdgeCollector.OpcUa;

public sealed record DiscoveredTag(string Name, NodeId NodeId, string Unit);
