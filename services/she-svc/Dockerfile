FROM eclipse-temurin:25-jdk AS build
WORKDIR /workspace
COPY gradlew settings.gradle.kts build.gradle.kts gradle.properties ./
COPY gradle gradle
COPY common common
COPY she-svc she-svc
RUN --mount=type=cache,target=/root/.gradle chmod +x gradlew \
    && ./gradlew :she-svc:bootJar -x test --no-daemon --no-configuration-cache \
    && java -Djarmode=tools -jar she-svc/build/libs/she-svc-0.1.0.jar extract --layers --launcher --destination /workspace/extracted

FROM eclipse-temurin:25-jre
RUN groupadd --system plantax && useradd --system --gid plantax --home-dir /app --shell /usr/sbin/nologin plantax
WORKDIR /app
COPY --from=build /workspace/extracted/dependencies/ ./
COPY --from=build /workspace/extracted/spring-boot-loader/ ./
COPY --from=build /workspace/extracted/snapshot-dependencies/ ./
COPY --from=build /workspace/extracted/application/ ./
USER plantax
EXPOSE 8083
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/8083 || exit 1"]
ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
