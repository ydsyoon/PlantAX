import { describe, expect, it, vi } from "vitest";
import ReactThreeTestRenderer from "@react-three/test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ServicesContext, type AppServices } from "../app/services";
import { createDevSession } from "../auth/auth";
import { resolveConfig } from "../config/runtimeConfig";
import { createLiveStore } from "../live/liveStore";
import { createTwinApi } from "../api/twinApi";
import { createApiClient } from "../api/http";
import { createMockTransport } from "../mock/mockBackend";
import { MockPlant } from "../mock/mockPlant";
import { ProceduralPlant } from "./PlantModel";
import { HeaterFlame } from "./HeaterFlame";
import { GasDetectors } from "./GasDetectors";

function createTestServices(): AppServices {
  const config = resolveConfig({ mock: true }, { protocol: "http:", host: "localhost", search: "" });
  const plant = new MockPlant({ now: Date.now(), scheduledLeaks: false });
  const session = createDevSession(config);
  return {
    config,
    session,
    api: createTwinApi(createApiClient(createMockTransport(plant, 0), session.getAccessToken)),
    liveStore: createLiveStore(),
    mockPlant: plant
  };
}

function Providers({ services, children }: { services: AppServices; children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>
    </QueryClientProvider>
  );
}

describe("scene smoke test (@react-three/test-renderer)", () => {
  it("renders the procedural plant, flames and detectors and selects equipment on click", async () => {
    const services = createTestServices();
    services.liveStore.dispatch({ type: "snapshot", snapshot: services.mockPlant!.snapshot(), receivedAt: Date.now() });
    const onSelect = vi.fn();
    const detectors = await services.api.gasDetectors();
    const renderer = await ReactThreeTestRenderer.create(
      <Providers services={services}>
        <ProceduralPlant selectedId={null} onSelect={onSelect} equipment={undefined} xray={false} />
        <HeaterFlame />
        <GasDetectors detectors={detectors} selectedId={null} onSelect={onSelect} />
      </Providers>
    );
    const scene = renderer.scene;
    const plantRoot = scene.findAll((node) => node.instance?.name === "PlantAX-CDU-1")[0];
    const pumpMesh = scene.instance.getObjectByName("P-101:steel");
    expect(pumpMesh).toBeDefined();
    await renderer.fireEvent(plantRoot, "onClick", { object: pumpMesh, stopPropagation: () => undefined });
    expect(onSelect).toHaveBeenCalledWith("P-101");
    expect(scene.findAll((node) => node.instance?.name === "GD-101")).toHaveLength(1);
    const flames = scene.findAll((node) => node.instance?.name === "heater-flames");
    expect(flames).toHaveLength(1);
    await renderer.unmount();
  });
});
