using Opc.Ua;
using Opc.Ua.Server.Hosting;
using PlantAX.PlantSimOpcUa.AddressSpace;
using PlantAX.PlantSimOpcUa.Simulation;

namespace PlantAX.PlantSimOpcUa.Hosting;

public static class PlantSimServiceCollectionExtensions
{
    public static IServiceCollection AddPlantSimOpcUa(this IServiceCollection services, PlantSimOptions options)
    {
        services.AddSingleton(options);
        services.AddSingleton<SimDataHub>();
        services.AddSingleton<PlantSimMetrics>();
        services.AddSingleton<PlantNodeManagerFactory>();
        services.AddHostedService<SimStreamWorker>();

        services
            .AddOpcUa()
            .AddServer(server =>
            {
                server.ApplicationName = "PlantAX Plant Simulator OPC UA Server";
                server.ApplicationUri = "urn:plantax:plant-sim-opcua";
                server.ProductUri = "urn:plantax:plant-sim-opcua:product";
                server.SubjectName = "CN=plant-sim-opcua, O=PlantAX, DC=localhost";
                server.PkiRoot = options.PkiRoot;
                server.AutoAcceptUntrustedCertificates = true;
                server.AnonymousAccess = AnonymousAccess.ReadOnly;
                server.IncludeUnsecurePolicyNone = true;
                server.IncludeSignAndEncryptPolicies = false;
                server.IncludeEccPolicies = false;
                server.UserTokenPolicies.Add(new OpcUaUserTokenPolicy { TokenType = UserTokenType.Anonymous });
                server.EndpointUrls.Add(options.EndpointUrl);
                server.ConfigureBuilder = configuration => configuration
                    .AddPolicy(MessageSecurityMode.Sign, SecurityPolicies.Basic256Sha256)
                    .AddPolicy(MessageSecurityMode.SignAndEncrypt, SecurityPolicies.Basic256Sha256);
            })
            .AddDefaultIdentityAuthenticators(identity =>
            {
                identity.EnableAnonymous = true;
                identity.EnableUserNamePassword = false;
                identity.EnableX509 = false;
                identity.EnableJwt = false;
            })
            .AddNodeManager<PlantNodeManagerFactory>();

        return services;
    }
}
