rootProject.name = "plantax-services"

listOf(
    "common",
    "api-gateway",
    "historian-svc",
    "production-svc",
    "asset-svc",
    "she-svc",
    "batch-svc",
).filter { file(it).isDirectory }.forEach { include(it) }
