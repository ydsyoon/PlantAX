namespace PlantAX.PlantSimOpcUa.Simulation;

public sealed record TagDefinition(
    string Name,
    string Unit,
    string Equipment,
    string Description,
    string EngineeringUnitsDisplayName,
    double? Low,
    double? High)
{
    public string Measurement => Name.Contains('.', StringComparison.Ordinal)
        ? Name[(Name.IndexOf('.', StringComparison.Ordinal) + 1)..]
        : Name;
}
