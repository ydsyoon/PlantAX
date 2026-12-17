FROM eclipse-temurin:25-jdk AS build
WORKDIR /workspace
COPY gradlew settings.gradle.kts build.gradle.kts gradle.properties ./
COPY gradle gradle
COPY api-gateway api-gateway
RUN --mount=type=cache,target=/root/.gradle \
    chmod +x gradlew && ./gradlew :api-gateway:bootJar --no-daemon --no-configuration-cache -x test
RUN java -Djarmode=tools -jar api-gateway/build/libs/api-gateway-0.1.0.jar extract --layers --launcher --destination /workspace/extracted

FROM eclipse-temurin:25-jre
RUN groupadd --system --gid 10001 plantax && useradd --system --uid 10001 --gid plantax --no-create-home plantax
WORKDIR /app
COPY --from=build /workspace/extracted/dependencies/ ./
COPY --from=build /workspace/extracted/spring-boot-loader/ ./
COPY --from=build /workspace/extracted/snapshot-dependencies/ ./
COPY --from=build /workspace/extracted/application/ ./
USER 10001:10001
EXPOSE 8080
ENV TZ=UTC
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/8080 || exit 1"]
ENTRYPOINT ["java", "-Duser.timezone=UTC", "org.springframework.boot.loader.launch.JarLauncher"]
