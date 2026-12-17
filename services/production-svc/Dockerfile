FROM eclipse-temurin:25-jdk AS build
WORKDIR /workspace
COPY gradlew settings.gradle.kts build.gradle.kts gradle.properties ./
COPY gradle gradle
COPY common common
COPY production-svc production-svc
RUN --mount=type=cache,target=/root/.gradle \
    chmod +x gradlew && ./gradlew :production-svc:bootJar --no-daemon --no-configuration-cache -x test
RUN java -Djarmode=tools -jar production-svc/build/libs/production-svc-0.1.0.jar extract --layers --launcher --destination /workspace/extracted

FROM eclipse-temurin:25-jre
RUN groupadd --system --gid 10001 plantax && useradd --system --uid 10001 --gid plantax --no-create-home plantax
WORKDIR /app
COPY --from=build /workspace/extracted/dependencies/ ./
COPY --from=build /workspace/extracted/spring-boot-loader/ ./
COPY --from=build /workspace/extracted/snapshot-dependencies/ ./
COPY --from=build /workspace/extracted/application/ ./
USER 10001:10001
EXPOSE 8081
ENV TZ=UTC
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/8081 || exit 1"]
ENTRYPOINT ["java", "-Duser.timezone=UTC", "org.springframework.boot.loader.launch.JarLauncher"]
