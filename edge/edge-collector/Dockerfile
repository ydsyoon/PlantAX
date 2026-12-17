FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
WORKDIR /src
COPY edge/global.json edge/Directory.Build.props edge/Directory.Packages.props edge/
COPY edge/edge-collector/PlantAX.EdgeCollector.csproj edge/edge-collector/
RUN dotnet restore edge/edge-collector/PlantAX.EdgeCollector.csproj
COPY edge/edge-collector/ edge/edge-collector/
RUN dotnet publish edge/edge-collector/PlantAX.EdgeCollector.csproj -c Release -o /app/publish --no-restore -p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:11.0 AS runtime
WORKDIR /app
RUN mkdir -p /app/pki /data && chown -R ${APP_UID} /app/pki /data
COPY --from=build /app/publish .
ENV DOTNET_ENVIRONMENT=Production \
    OPCUA_PKI_ROOT=/app/pki \
    BUFFER_PATH=/data/buffer.db \
    OPCUA_ENDPOINT=opc.tcp://plant-sim-opcua:4840/plantax \
    MQTT_HOST=hivemq \
    MQTT_PORT=1883
USER ${APP_UID}
VOLUME ["/data", "/app/pki"]
EXPOSE 8110
ENTRYPOINT ["dotnet", "PlantAX.EdgeCollector.dll"]
