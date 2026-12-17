using Opc.Ua;
using Opc.Ua.Client;

namespace PlantAX.EdgeCollector.OpcUa;

public sealed class TagDiscovery(Opc.Ua.Client.ISession session, string namespaceUri, string unitBrowseName, int maxDepth = 8)
{
    public async Task<IReadOnlyList<DiscoveredTag>> DiscoverAsync(CancellationToken cancellationToken)
    {
        var namespaceIndex = session.NamespaceUris.GetIndex(namespaceUri);
        if (namespaceIndex < 0)
        {
            throw new InvalidOperationException($"Namespace {namespaceUri} is not exposed by the server");
        }
        var unit = await FindUnitAsync(ObjectIds.ObjectsFolder, (ushort)namespaceIndex, 0, cancellationToken)
            ?? throw new InvalidOperationException($"Unit {unitBrowseName} not found in namespace {namespaceUri}");

        var variables = new List<NodeId>();
        await CollectVariablesAsync(unit, (ushort)namespaceIndex, 0, variables, cancellationToken);

        var tags = new List<DiscoveredTag>();
        foreach (var variable in variables)
        {
            if (variable.TryGetValue(out string identifier))
            {
                tags.Add(new DiscoveredTag(identifier, variable, await ReadUnitAsync(variable, cancellationToken)));
            }
        }
        return tags.OrderBy(tag => tag.Name, StringComparer.Ordinal).ToList();
    }

    private async Task<NodeId?> FindUnitAsync(NodeId parent, ushort namespaceIndex, int depth, CancellationToken cancellationToken)
    {
        if (depth > maxDepth)
        {
            return null;
        }
        foreach (var child in await BrowseAsync(parent, cancellationToken))
        {
            if (child.NodeClass != NodeClass.Object)
            {
                continue;
            }
            var childId = ExpandedNodeId.ToNodeId(child.NodeId, session.NamespaceUris);
            if (childId.NamespaceIndex != namespaceIndex)
            {
                continue;
            }
            if (child.BrowseName.Name == unitBrowseName)
            {
                return childId;
            }
            var nested = await FindUnitAsync(childId, namespaceIndex, depth + 1, cancellationToken);
            if (nested is not null)
            {
                return nested;
            }
        }
        return null;
    }

    private async Task CollectVariablesAsync(NodeId parent, ushort namespaceIndex, int depth, List<NodeId> variables, CancellationToken cancellationToken)
    {
        if (depth > maxDepth)
        {
            return;
        }
        foreach (var child in await BrowseAsync(parent, cancellationToken))
        {
            var childId = ExpandedNodeId.ToNodeId(child.NodeId, session.NamespaceUris);
            if (childId.NamespaceIndex != namespaceIndex || child.ReferenceTypeId == ReferenceTypeIds.HasProperty)
            {
                continue;
            }
            if (child.NodeClass == NodeClass.Variable)
            {
                variables.Add(childId);
            }
            else if (child.NodeClass == NodeClass.Object)
            {
                await CollectVariablesAsync(childId, namespaceIndex, depth + 1, variables, cancellationToken);
            }
        }
    }

    private async Task<string> ReadUnitAsync(NodeId variable, CancellationToken cancellationToken)
    {
        foreach (var property in await BrowseAsync(variable, cancellationToken))
        {
            if (property.BrowseName.Name != BrowseNames.EngineeringUnits)
            {
                continue;
            }
            var propertyId = ExpandedNodeId.ToNodeId(property.NodeId, session.NamespaceUris);
            var value = await session.ReadValueAsync(propertyId, cancellationToken);
            if (value.WrappedValue.TryGetValue(out ExtensionObject extension)
                && extension.TryGetValue(out EUInformation? information, session.MessageContext)
                && information is not null)
            {
                return !string.IsNullOrWhiteSpace(information.Description.Text)
                    ? information.Description.Text
                    : information.DisplayName.Text ?? string.Empty;
            }
        }
        return string.Empty;
    }

    private async Task<IReadOnlyList<ReferenceDescription>> BrowseAsync(NodeId nodeId, CancellationToken cancellationToken)
    {
        var browser = new Browser(session)
        {
            BrowseDirection = BrowseDirection.Forward,
            ReferenceTypeId = ReferenceTypeIds.HierarchicalReferences,
            IncludeSubtypes = true,
            NodeClassMask = (uint)(NodeClass.Object | NodeClass.Variable),
        };
        var references = await browser.BrowseAsync(nodeId, cancellationToken);
        return [.. references];
    }
}
