using Opc.Ua;
using StatusCodes = Opc.Ua.StatusCodes;
using Opc.Ua.Server;
using Opc.Ua.Server.Fluent;
using PlantAX.PlantSimOpcUa.Hosting;
using PlantAX.PlantSimOpcUa.Simulation;

namespace PlantAX.PlantSimOpcUa.AddressSpace;

public sealed class PlantNodeManager : FluentNodeManagerBase, ITagSnapshotSink
{
    private const string UnitsNamespace = "http://www.opcfoundation.org/UA/units/un/cefact";

    private readonly SimDataHub hub;
    private readonly Lock updateGate = new();
    private readonly Dictionary<string, BaseDataVariableState> variablesByTag = new(StringComparer.Ordinal);
    private BaseDataVariableState? simClockVariable;

    public PlantNodeManager(IServerInternal server, ApplicationConfiguration configuration, SimDataHub hub)
        : base(server, configuration, PlantSimOptions.NamespaceUri)
    {
        this.hub = hub;
    }

    public IReadOnlyCollection<string> TagNames
    {
        get { lock (updateGate) { return variablesByTag.Keys.ToList(); } }
    }

    protected override async ValueTask ConfigureAsync(INodeManagerBuilder builder, CancellationToken cancellationToken)
    {
        var definitions = await hub.WaitForTagDefinitionsAsync(cancellationToken);
        var namespaceIndex = NamespaceIndex;

        var site = CreateObject(null, PlantAddressSpace.SitePath, PlantAddressSpace.Site, namespaceIndex);
        var area = CreateObject(site, PlantAddressSpace.AreaPath, PlantAddressSpace.Area, namespaceIndex);
        var unit = CreateObject(area, PlantAddressSpace.UnitPath, PlantAddressSpace.Unit, namespaceIndex);

        simClockVariable = CreateMeasurement(
            unit,
            new TagDefinition(PlantAddressSpace.SimClockTag, "h", PlantAddressSpace.Unit, "Simulation clock (hours since start)", "h", null, null),
            namespaceIndex);

        foreach (var equipmentGroup in definitions.GroupBy(definition => definition.Equipment, StringComparer.Ordinal).OrderBy(group => group.Key, StringComparer.Ordinal))
        {
            var equipment = CreateObject(unit, PlantAddressSpace.EquipmentPath(equipmentGroup.Key), equipmentGroup.Key, namespaceIndex);
            foreach (var definition in equipmentGroup.OrderBy(definition => definition.Name, StringComparer.Ordinal))
            {
                var variable = CreateMeasurement(equipment, definition, namespaceIndex);
                lock (updateGate)
                {
                    variablesByTag[definition.Name] = variable;
                }
            }
        }

        builder.Add(site, ObjectIds.ObjectsFolder);
        hub.AttachSink(this);
    }

    public void ApplySnapshot(TagSnapshotData snapshot)
    {
        var sourceTimestamp = DateTimeOffset.FromUnixTimeMilliseconds(snapshot.TimestampMs).UtcDateTime;
        lock (updateGate)
        {
            foreach (var (tag, value) in snapshot.Values)
            {
                if (variablesByTag.TryGetValue(tag, out var variable))
                {
                    Publish(variable, value, StatusCodes.Good, sourceTimestamp);
                }
            }
            if (simClockVariable is not null)
            {
                Publish(simClockVariable, snapshot.SimClockHours, StatusCodes.Good, sourceTimestamp);
            }
        }
    }

    public void MarkLastUsable()
    {
        lock (updateGate)
        {
            foreach (var variable in variablesByTag.Values.Append(simClockVariable).OfType<BaseDataVariableState>())
            {
                if (StatusCode.IsGood(variable.StatusCode))
                {
                    variable.StatusCode = StatusCodes.UncertainLastUsableValue;
                    variable.ClearChangeMasks(SystemContext, false);
                }
            }
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            hub.DetachSink(this);
        }
        base.Dispose(disposing);
    }

    private void Publish(BaseDataVariableState variable, double value, StatusCode statusCode, DateTime sourceTimestamp)
    {
        variable.Value = Variant.From(value);
        variable.StatusCode = statusCode;
        variable.Timestamp = sourceTimestamp;
        variable.ClearChangeMasks(SystemContext, false);
    }

    private static BaseObjectState CreateObject(BaseObjectState? parent, string path, string name, ushort namespaceIndex)
    {
        var node = new BaseObjectState(parent)
        {
            SymbolicName = name,
            NodeId = new NodeId(path, namespaceIndex),
            BrowseName = new QualifiedName(name, namespaceIndex),
            DisplayName = new LocalizedText(name),
            TypeDefinitionId = ObjectTypeIds.BaseObjectType,
            ReferenceTypeId = ReferenceTypeIds.Organizes,
            EventNotifier = EventNotifiers.None,
        };
        parent?.AddChild(node);
        return node;
    }

    private BaseDataVariableState CreateMeasurement(BaseObjectState parent, TagDefinition definition, ushort namespaceIndex)
    {
        var variable = new AnalogUnitState(parent)
        {
            SymbolicName = definition.Measurement,
            NodeId = new NodeId(definition.Name, namespaceIndex),
            BrowseName = new QualifiedName(definition.Measurement, namespaceIndex),
            DisplayName = new LocalizedText(definition.Measurement),
            Description = new LocalizedText(definition.Description),
            TypeDefinitionId = VariableTypeIds.AnalogUnitType,
            ReferenceTypeId = ReferenceTypeIds.HasComponent,
            DataType = DataTypeIds.Double,
            ValueRank = ValueRanks.Scalar,
            AccessLevel = AccessLevels.CurrentRead,
            UserAccessLevel = AccessLevels.CurrentRead,
            MinimumSamplingInterval = 0,
            Historizing = false,
            Value = Variant.From(0.0),
            StatusCode = StatusCodes.BadWaitingForInitialData,
            Timestamp = DateTime.UtcNow,
        };
        var engineeringUnits = new EUInformation(definition.EngineeringUnitsDisplayName, definition.EngineeringUnitsDisplayName, UnitsNamespace)
        {
            Description = new LocalizedText(definition.Unit),
            UnitId = -1,
        };
        variable.AddEngineeringUnits(
            SystemContext,
            property => property.Value = engineeringUnits,
            new NodeId(PlantAddressSpace.EngineeringUnitsNodeName(definition.Name), namespaceIndex));
        if (definition.Low is { } low && definition.High is { } high)
        {
            variable.AddEURange(
                SystemContext,
                property => property.Value = new Opc.Ua.Range(high, low),
                new NodeId(PlantAddressSpace.EuRangeNodeName(definition.Name), namespaceIndex));
        }
        parent.AddChild(variable);
        return variable;
    }
}
