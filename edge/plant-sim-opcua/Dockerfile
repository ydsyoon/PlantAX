FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
WORKDIR /src
COPY proto/ proto/
COPY edge/global.json edge/Directory.Build.props edge/Directory.Packages.props edge/
COPY edge/plant-sim-opcua/PlantAX.PlantSimOpcUa.csproj edge/plant-sim-opcua/
RUN dotnet restore edge/plant-sim-opcua/PlantAX.PlantSimOpcUa.csproj
COPY edge/plant-sim-opcua/ edge/plant-sim-opcua/
RUN dotnet publish edge/plant-sim-opcua/PlantAX.PlantSimOpcUa.csproj -c Release -o /app/publish --no-restore -p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:11.0 AS runtime
WORKDIR /app
RUN mkdir -p /app/pki && chown -R ${APP_UID} /app/pki
COPY --from=build /app/publish .
ENV DOTNET_ENVIRONMENT=Production \
    OPCUA_PKI_ROOT=/app/pki \
    OPCUA_ADVERTISED_HOST=plant-sim-opcua \
    SIM_GRPC=process-sim:50051
USER ${APP_UID}
VOLUME ["/app/pki"]
EXPOSE 4840 8111
ENTRYPOINT ["dotnet", "PlantAX.PlantSimOpcUa.dll"]
