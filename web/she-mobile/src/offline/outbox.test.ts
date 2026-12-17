import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError } from "../api/http";
import { Outbox, submitOrQueue } from "./outbox";

let dbCounter = 0;
const freshOutbox = () => new Outbox(`test-outbox-${(dbCounter += 1)}`);
const entry = (permitNo: string) => ({ kind: "GAS_TEST" as const, permitNo, path: `/api/she/permits/${permitNo}/gas-tests`, body: { h2sPpm: 0.1 } });

describe("Outbox (IndexedDB)", () => {
  it("persists items in creation order and survives a new instance", async () => {
    const name = `persist-${(dbCounter += 1)}`;
    const first = new Outbox(name);
    await first.enqueue(entry("PTW-2"), 2000);
    await first.enqueue(entry("PTW-1"), 1000);
    const reopened = new Outbox(name);
    expect((await reopened.list()).map((item) => item.permitNo)).toEqual(["PTW-1", "PTW-2"]);
    expect(await reopened.pendingCount()).toBe(2);
  });

  it("replays in order and removes sent items", async () => {
    const outbox = freshOutbox();
    await outbox.enqueue(entry("PTW-1"), 1);
    await outbox.enqueue(entry("PTW-2"), 2);
    const sent: string[] = [];
    const summary = await outbox.replay(async (item) => {
      sent.push(item.permitNo);
    });
    expect(sent).toEqual(["PTW-1", "PTW-2"]);
    expect(summary).toMatchObject({ remaining: 0, offline: false });
    expect(await outbox.list()).toEqual([]);
  });

  it("stops on network errors and keeps the remaining items pending", async () => {
    const outbox = freshOutbox();
    await outbox.enqueue(entry("PTW-1"), 1);
    await outbox.enqueue(entry("PTW-2"), 2);
    const send = vi.fn(async () => {
      throw new NetworkError();
    });
    const summary = await outbox.replay(send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(summary).toMatchObject({ sent: [], remaining: 2, offline: true });
    expect((await outbox.list())[0].attempts).toBe(1);
  });

  it("marks business rejections as FAILED with the server error and continues", async () => {
    const outbox = freshOutbox();
    await outbox.enqueue(entry("PTW-1"), 1);
    await outbox.enqueue(entry("PTW-2"), 2);
    const summary = await outbox.replay(async (item) => {
      if (item.permitNo === "PTW-1") {
        throw new ApiError(409, { code: "INVALID_STATE", message: "status CLOSED" });
      }
    });
    expect(summary.failed).toHaveLength(1);
    expect(summary.sent).toHaveLength(1);
    const [failed] = await outbox.list();
    expect(failed).toMatchObject({ status: "FAILED", lastError: { status: 409, code: "INVALID_STATE" } });
    expect(await outbox.pendingCount()).toBe(0);
    await outbox.retry(failed.id);
    expect(await outbox.pendingCount()).toBe(1);
    await outbox.remove(failed.id);
    expect(await outbox.list()).toEqual([]);
  });

  it("keeps items pending on 5xx so they retry later", async () => {
    const outbox = freshOutbox();
    await outbox.enqueue(entry("PTW-1"), 1);
    await outbox.replay(async () => {
      throw new ApiError(503, { code: "UNAVAILABLE" });
    });
    expect((await outbox.list())[0].status).toBe("PENDING");
  });

  it("notifies subscribers and coalesces concurrent replays", async () => {
    const outbox = freshOutbox();
    const listener = vi.fn();
    outbox.subscribe(listener);
    await outbox.enqueue(entry("PTW-1"), 1);
    expect(listener).toHaveBeenCalled();
    const send = vi.fn(async () => undefined);
    const [a, b] = await Promise.all([outbox.replay(send), outbox.replay(send)]);
    expect(a).toBe(b);
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("submitOrQueue", () => {
  it("sends directly when online", async () => {
    const outbox = freshOutbox();
    const outcome = await submitOrQueue(outbox, entry("PTW-1"), async () => ({ result: "PASS" }), { isOnline: () => true });
    expect(outcome).toEqual({ status: "sent", result: { result: "PASS" } });
    expect(await outbox.list()).toEqual([]);
  });

  it("queues without calling the server when offline and requests background sync", async () => {
    const outbox = freshOutbox();
    const send = vi.fn();
    const requestBackgroundSync = vi.fn(async () => undefined);
    const outcome = await submitOrQueue(outbox, entry("PTW-1"), send, { isOnline: () => false, requestBackgroundSync });
    expect(outcome.status).toBe("queued");
    expect(send).not.toHaveBeenCalled();
    expect(requestBackgroundSync).toHaveBeenCalled();
    expect(await outbox.pendingCount()).toBe(1);
  });

  it("queues when the request fails at the network layer but rethrows server errors", async () => {
    const outbox = freshOutbox();
    const queued = await submitOrQueue(outbox, entry("PTW-1"), async () => Promise.reject(new NetworkError()), { isOnline: () => true });
    expect(queued.status).toBe("queued");
    await expect(
      submitOrQueue(outbox, entry("PTW-2"), async () => Promise.reject(new ApiError(409, { code: "INVALID_STATE" })), { isOnline: () => true })
    ).rejects.toBeInstanceOf(ApiError);
    expect(await outbox.pendingCount()).toBe(1);
  });
});
