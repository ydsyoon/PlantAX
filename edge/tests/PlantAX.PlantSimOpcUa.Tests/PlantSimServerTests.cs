using Opc.Ua;
using Opc.Ua.Client;
using PlantAX.PlantSimOpcUa.AddressSpace;
using StatusCodes = Opc.Ua.StatusCodes;

namespace PlantAX.PlantSimOpcUa.Tests;

[Collection(PlantSimServerCollection.Name)]
public sealed class PlantSimServerTests(PlantSimServerFixture fixture)
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task AddressSpaceFollowsIsa95Hierarchy()
    {
        var namespaceIndex = fixture.NamespaceIndex;
        Assert.True(namespaceIndex > 0);

        var site = await FindChildAsync(ObjectIds.ObjectsFolder, "ULSAN");
        var area = await FindChildAsync(site, "CDU");
        var unit = await FindChildAsync(area, "CDU-1");
        var unitChildren = await BrowseAsync(unit);
        Assert.Contains(unitChildren, reference => reference.BrowseName.Name == "SIM_CLOCK_H");
        var equipmentNames = unitChildren.Where(reference => reference.NodeClass == NodeClass.Object).Select(reference => reference.BrowseName.Name).ToList();
        Assert.Equal(["C-101", "H-101", "P-101"], equipmentNames.Order(StringComparer.Ordinal));

        var pump = await FindChildAsync(unit, "P-101");
        var pumpVariables = (await BrowseAsync(pump)).Where(reference => reference.NodeClass == NodeClass.Variable).ToList();
        var vibration = Assert.Single(pumpVariables);
        Assert.Equal("VIB", vibration.BrowseName.Name);
        Assert.Equal(new NodeId("P-101.VIB", namespaceIndex), ExpandedNodeId.ToNodeId(vibration.NodeId, fixture.Session.NamespaceUris));
    }

    [Fact]
    public async Task TagVariableHasDoubleTypeDescriptionAndEngineeringUnits()
    {
        var nodeId = fixture.TagNodeId("P-101.VIB");
        var node = await fixture.Session.ReadNodeAsync(nodeId, Token);
        var variable = Assert.IsType<VariableNode>(node);
        Assert.Equal(DataTypeIds.Double, variable.DataType);
        Assert.Equal("베어링 진동 RMS", variable.Description.Text);

        var properties = await BrowseAsync(nodeId);
        var engineeringUnitsReference = Assert.Single(properties, reference => reference.BrowseName.Name == BrowseNames.EngineeringUnits);
        var engineeringUnitsId = ExpandedNodeId.ToNodeId(engineeringUnitsReference.NodeId, fixture.Session.NamespaceUris);
        var engineeringUnits = await fixture.Session.ReadValueAsync(engineeringUnitsId, Token);
        Assert.True(engineeringUnits.WrappedValue.TryGetValue(out ExtensionObject extension));
        Assert.True(extension.TryGetValue(out EUInformation? information, fixture.Session.MessageContext));
        Assert.NotNull(information);
        Assert.Equal("mm/s", information.DisplayName.Text);
        Assert.Equal("mm/s", information.Description.Text);
        Assert.Contains(properties, reference => reference.BrowseName.Name == BrowseNames.EURange);
    }

    [Fact]
    public async Task ValuesFollowStreamWithSnapshotSourceTimestamp()
    {
        var nodeId = fixture.TagNodeId("C-101.TOP_TEMP");
        var value = await PlantSimServerFixture.EventuallyAsync(
            () => fixture.Session.ReadValueAsync(nodeId, Token),
            dataValue => StatusCode.IsGood(dataValue.StatusCode) && dataValue.WrappedValue.TryGetValue(out double reading) && reading > 121,
            TimeSpan.FromSeconds(20));
        var lastSnapshot = fixture.Hub.LastSnapshot;
        Assert.NotNull(lastSnapshot);
        var sourceMs = new DateTimeOffset(DateTime.SpecifyKind((DateTime)value.SourceTimestamp, DateTimeKind.Utc)).ToUnixTimeMilliseconds();
        Assert.True(sourceMs >= 1_765_000_000_000);
        Assert.Equal(0, sourceMs % 1000);

        var clock = await fixture.Session.ReadValueAsync(fixture.TagNodeId(PlantAddressSpace.SimClockTag), Token);
        Assert.True(clock.WrappedValue.TryGetValue(out double hours));
        Assert.True(hours > 0);
    }

    [Fact]
    public async Task SubscriptionReceivesDataChanges()
    {
        var nodeId = fixture.TagNodeId("P-101.VIB");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(Token);
        timeout.CancelAfter(TimeSpan.FromSeconds(30));
        var changes = new List<double>();
        await foreach (var change in fixture.Session.DefaultStreaming.SubscribeDataChangesAsync(nodeId, ct: timeout.Token).WithCancellation(timeout.Token))
        {
            if (StatusCode.IsGood(change.Value.StatusCode) && change.Value.WrappedValue.TryGetValue(out double reading))
            {
                changes.Add(reading);
            }
            if (changes.Distinct().Count() >= 3)
            {
                break;
            }
        }
        Assert.True(changes.Distinct().Count() >= 3);
    }

    [Fact]
    public async Task StreamLossMarksUncertainLastUsableValueAndRecovers()
    {
        var nodeId = fixture.TagNodeId("H-101.O2");
        await PlantSimServerFixture.EventuallyAsync(
            () => fixture.Session.ReadValueAsync(nodeId, Token),
            dataValue => StatusCode.IsGood(dataValue.StatusCode),
            TimeSpan.FromSeconds(20));

        fixture.Sim.State.RejectStreams = true;
        fixture.Sim.DropStreams();
        try
        {
            var stale = await PlantSimServerFixture.EventuallyAsync(
                () => fixture.Session.ReadValueAsync(nodeId, Token),
                dataValue => dataValue.StatusCode == StatusCodes.UncertainLastUsableValue,
                TimeSpan.FromSeconds(20));
            Assert.True(stale.WrappedValue.TryGetValue(out double lastValue));
            Assert.Equal(4.0, lastValue);
            Assert.False(fixture.Hub.StreamConnected);
        }
        finally
        {
            fixture.Sim.State.RejectStreams = false;
        }

        await PlantSimServerFixture.EventuallyAsync(
            () => fixture.Session.ReadValueAsync(nodeId, Token),
            dataValue => StatusCode.IsGood(dataValue.StatusCode),
            TimeSpan.FromSeconds(20));
        Assert.True(fixture.Hub.StreamConnected);
    }

    [Fact]
    public void TagMetaIsRetriedUntilAvailable()
    {
        Assert.True(fixture.Sim.State.MetaCalls >= 3);
        Assert.Equal(3, fixture.Hub.TagCount);
    }

    private async Task<NodeId> FindChildAsync(NodeId parent, string browseName)
    {
        var children = await BrowseAsync(parent);
        var child = Assert.Single(children, reference => reference.BrowseName.Name == browseName);
        return ExpandedNodeId.ToNodeId(child.NodeId, fixture.Session.NamespaceUris);
    }

    private async Task<List<ReferenceDescription>> BrowseAsync(NodeId nodeId)
    {
        var browser = new Browser(fixture.Session)
        {
            BrowseDirection = BrowseDirection.Forward,
            ReferenceTypeId = ReferenceTypeIds.HierarchicalReferences,
            IncludeSubtypes = true,
            NodeClassMask = (uint)(NodeClass.Object | NodeClass.Variable),
        };
        var references = await browser.BrowseAsync(nodeId, Token);
        return [.. references];
    }
}
