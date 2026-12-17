import type { ApiClient } from "./http";
import type { Equipment, GasTestRequest, GasTestResponse, LotoRequest, NewPermitRequest, Permit, WorkOrder } from "../domain/types";

const permitPath = (permitNo: string) => `/api/she/permits/${encodeURIComponent(permitNo)}`;

export function gasTestPath(permitNo: string): string {
  return `${permitPath(permitNo)}/gas-tests`;
}

export function lotoPath(permitNo: string): string {
  return `${permitPath(permitNo)}/loto`;
}

export function createSheApi(client: ApiClient) {
  return {
    permits: (status?: string) => client.get<Permit[]>(`/api/she/permits${status ? `?status=${encodeURIComponent(status)}` : ""}`),
    permit: (permitNo: string) => client.get<Permit>(permitPath(permitNo)),
    createPermit: (request: NewPermitRequest) => client.post<Permit>("/api/she/permits", request),
    confirmRisk: (permitNo: string) => client.post<Permit>(`${permitPath(permitNo)}/risk-assessment/confirm`),
    regenerateRisk: (permitNo: string) => client.post<Permit>(`${permitPath(permitNo)}/risk-assessment/regenerate`),
    submitGasTest: (permitNo: string, request: GasTestRequest) => client.post<GasTestResponse>(gasTestPath(permitNo), request),
    submitLoto: (permitNo: string, request: LotoRequest) => client.post<Permit>(lotoPath(permitNo), request),
    approve: (permitNo: string) => client.post<Permit>(`${permitPath(permitNo)}/approve`),
    reject: (permitNo: string, reason: string) => client.post<Permit>(`${permitPath(permitNo)}/reject`, { reason }),
    transition: (permitNo: string, action: "start" | "close" | "cancel") => client.post<Permit>(`${permitPath(permitNo)}/${action}`),
    equipment: (id: string) => client.get<Equipment>(`/api/asset/equipment/${encodeURIComponent(id)}`),
    equipmentList: () => client.get<Equipment[]>("/api/asset/equipment"),
    workOrders: () => client.get<WorkOrder[]>("/api/asset/work-orders"),
    post: <T>(path: string, body: unknown) => client.post<T>(path, body)
  };
}

export type SheApi = ReturnType<typeof createSheApi>;
