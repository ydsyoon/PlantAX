namespace PlantAX.PlantSimOpcUa.AddressSpace;

public static class PlantAddressSpace
{
    public const string Site = "ULSAN";
    public const string Area = "CDU";
    public const string Unit = "CDU-1";
    public const string SimClockTag = "CDU-1.SIM_CLOCK_H";
    public const string SimClockMeasurement = "SIM_CLOCK_H";

    public static string SitePath => Site;
    public static string AreaPath => $"{Site}/{Area}";
    public static string UnitPath => $"{Site}/{Area}/{Unit}";

    public static string EquipmentPath(string equipmentId) => $"{UnitPath}/{equipmentId}";

    public static string EngineeringUnitsNodeName(string tag) => $"{tag}.EngineeringUnits";

    public static string EuRangeNodeName(string tag) => $"{tag}.EURange";
}
