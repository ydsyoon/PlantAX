using Opc.Ua;

namespace PlantAX.EdgeCollector.OpcUa;

public static class OpcUaSecurity
{
    public static (MessageSecurityMode Mode, string PolicyUri) Parse(string configuredMode) =>
        configuredMode.Trim().ToUpperInvariant() switch
        {
            "NONE" => (MessageSecurityMode.None, SecurityPolicies.None),
            "SIGN" => (MessageSecurityMode.Sign, SecurityPolicies.Basic256Sha256),
            _ => (MessageSecurityMode.SignAndEncrypt, SecurityPolicies.Basic256Sha256),
        };
}
