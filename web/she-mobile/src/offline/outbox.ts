import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { ApiError, isNetworkError } from "../api/http";

export type OutboxKind = "GAS_TEST" | "LOTO";
export type OutboxStatus = "PENDING" | "FAILED";

export interface OutboxItem {
  id: string;
  kind: OutboxKind;
  permitNo: string;
  path: string;
  body: unknown;
  createdAt: number;
  attempts: number;
  status: OutboxStatus;
  lastError?: { status: number; code: string; message: string };
}

interface OutboxSchema extends DBSchema {
  outbox: {
    key: string;
    value: OutboxItem;
    indexes: { "by-created": number };
  };
}

export const OUTBOX_DB = "plantax-she-offline";
export const OUTBOX_SYNC_TAG = "plantax-outbox";

export type Sender = (item: OutboxItem) => Promise<unknown>;

export interface ReplaySummary {
  sent: string[];
  failed: string[];
  remaining: number;
  offline: boolean;
}

export type Listener = () => void;

let fallbackCounter = 0;
const newId = () => globalThis.crypto?.randomUUID?.() ?? `outbox-${Date.now()}-${(fallbackCounter += 1)}`;

export class Outbox {
  private readonly dbPromise: Promise<IDBPDatabase<OutboxSchema>>;
  private readonly listeners = new Set<Listener>();
  private replaying: Promise<ReplaySummary> | null = null;

  constructor(dbName = OUTBOX_DB) {
    this.dbPromise = openDB<OutboxSchema>(dbName, 1, {
      upgrade(db) {
        const store = db.createObjectStore("outbox", { keyPath: "id" });
        store.createIndex("by-created", "createdAt");
      }
    });
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }

  async enqueue(entry: Pick<OutboxItem, "kind" | "permitNo" | "path" | "body">, now = Date.now()): Promise<OutboxItem> {
    const item: OutboxItem = { ...entry, id: newId(), createdAt: now, attempts: 0, status: "PENDING" };
    const db = await this.dbPromise;
    await db.put("outbox", item);
    this.notify();
    return item;
  }

  async list(): Promise<OutboxItem[]> {
    const db = await this.dbPromise;
    return db.getAllFromIndex("outbox", "by-created");
  }

  async pendingCount(): Promise<number> {
    return (await this.list()).filter((item) => item.status === "PENDING").length;
  }

  async remove(id: string): Promise<void> {
    const db = await this.dbPromise;
    await db.delete("outbox", id);
    this.notify();
  }

  async retry(id: string): Promise<void> {
    const db = await this.dbPromise;
    const item = await db.get("outbox", id);
    if (item) {
      await db.put("outbox", { ...item, status: "PENDING", lastError: undefined });
      this.notify();
    }
  }

  replay(send: Sender): Promise<ReplaySummary> {
    if (!this.replaying) {
      this.replaying = this.replayOnce(send).finally(() => {
        this.replaying = null;
      });
    }
    return this.replaying;
  }

  private async replayOnce(send: Sender): Promise<ReplaySummary> {
    const db = await this.dbPromise;
    const pending = (await this.list()).filter((item) => item.status === "PENDING");
    const summary: ReplaySummary = { sent: [], failed: [], remaining: 0, offline: false };
    for (const item of pending) {
      try {
        await send(item);
        await db.delete("outbox", item.id);
        summary.sent.push(item.id);
      } catch (error) {
        if (isNetworkError(error) || (error instanceof ApiError && error.status >= 500)) {
          await db.put("outbox", { ...item, attempts: item.attempts + 1 });
          summary.offline = isNetworkError(error);
          break;
        }
        const apiError = error instanceof ApiError ? error : new ApiError(0, { code: "UNKNOWN", message: String(error) });
        await db.put("outbox", {
          ...item,
          attempts: item.attempts + 1,
          status: "FAILED",
          lastError: { status: apiError.status, code: apiError.code, message: apiError.message }
        });
        summary.failed.push(item.id);
      }
    }
    summary.remaining = await this.pendingCount();
    this.notify();
    return summary;
  }
}

export type SubmitOutcome<T> = { status: "sent"; result: T } | { status: "queued"; item: OutboxItem };

export interface SubmitOptions {
  isOnline: () => boolean;
  requestBackgroundSync?: () => Promise<void>;
}

export async function submitOrQueue<T>(
  outbox: Outbox,
  entry: Pick<OutboxItem, "kind" | "permitNo" | "path" | "body">,
  send: () => Promise<T>,
  options: SubmitOptions
): Promise<SubmitOutcome<T>> {
  const queue = async (): Promise<SubmitOutcome<T>> => {
    const item = await outbox.enqueue(entry);
    void options.requestBackgroundSync?.().catch(() => undefined);
    return { status: "queued", item };
  };
  if (!options.isOnline()) {
    return queue();
  }
  try {
    return { status: "sent", result: await send() };
  } catch (error) {
    if (isNetworkError(error)) {
      return queue();
    }
    throw error;
  }
}

export async function requestBackgroundSync(): Promise<void> {
  if (!("serviceWorker" in navigator)) {
    return;
  }
  const registration = (await navigator.serviceWorker.getRegistration()) as
    | (ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } })
    | undefined;
  if (!registration?.active) {
    return;
  }
  await registration.sync?.register(OUTBOX_SYNC_TAG);
}
