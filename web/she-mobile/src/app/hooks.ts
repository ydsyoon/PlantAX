import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { requestBackgroundSync, submitOrQueue, type OutboxItem, type ReplaySummary, type SubmitOutcome } from "../offline/outbox";
import { useServices } from "./services";

export function useHashRoute(): [string[], (path: string) => void] {
  const read = () => window.location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  const route = useSyncExternalStore(
    (listener) => {
      window.addEventListener("hashchange", listener);
      return () => window.removeEventListener("hashchange", listener);
    },
    () => window.location.hash,
    () => ""
  );
  const navigate = useCallback((path: string) => {
    window.location.hash = path.startsWith("/") ? path : `/${path}`;
    window.scrollTo({ top: 0 });
  }, []);
  void route;
  return [read(), navigate];
}

export function useOnline(): boolean {
  const { mock } = useServices();
  const [mockOffline, setMockOffline] = useState(mock?.offline ?? false);
  const browserOnline = useSyncExternalStore(
    (listener) => {
      window.addEventListener("online", listener);
      window.addEventListener("offline", listener);
      return () => {
        window.removeEventListener("online", listener);
        window.removeEventListener("offline", listener);
      };
    },
    () => navigator.onLine,
    () => true
  );
  useEffect(() => {
    if (!mock) {
      return;
    }
    const listener = () => setMockOffline(mock.offline);
    window.addEventListener("plantax:mock-network", listener);
    return () => window.removeEventListener("plantax:mock-network", listener);
  }, [mock]);
  return browserOnline && !mockOffline;
}

export function setMockOffline(mock: { offline: boolean } | null, offline: boolean): void {
  if (!mock) {
    return;
  }
  mock.offline = offline;
  window.dispatchEvent(new Event("plantax:mock-network"));
  if (!offline) {
    window.dispatchEvent(new Event("online"));
  }
}

export function useOutboxItems(): OutboxItem[] {
  const { outbox } = useServices();
  const [items, setItems] = useState<OutboxItem[]>([]);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void outbox.list().then((list) => {
        if (active) {
          setItems(list);
        }
      });
    };
    refresh();
    const unsubscribe = outbox.subscribe(refresh);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [outbox]);
  return items;
}

export function useOutboxSync(): () => Promise<ReplaySummary> {
  const { outbox, api } = useServices();
  const queryClient = useQueryClient();
  return useCallback(async () => {
    const summary = await outbox.replay((item) => api.post(item.path, item.body));
    if (summary.sent.length > 0 || summary.failed.length > 0) {
      await queryClient.invalidateQueries({ queryKey: ["permits"] });
      await queryClient.invalidateQueries({ queryKey: ["permit"] });
    }
    return summary;
  }, [outbox, api, queryClient]);
}

export function useAutoReplay(online: boolean): void {
  const sync = useOutboxSync();
  useEffect(() => {
    if (!online) {
      return;
    }
    void sync();
    const timer = setInterval(() => void sync(), 30_000);
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "REPLAY_OUTBOX") {
        void sync();
      }
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => {
      clearInterval(timer);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
    };
  }, [online, sync]);
}

export function useSubmitOrQueue() {
  const { outbox } = useServices();
  const online = useOnline();
  return useCallback(
    <T,>(entry: Pick<OutboxItem, "kind" | "permitNo" | "path" | "body">, send: () => Promise<T>): Promise<SubmitOutcome<T>> =>
      submitOrQueue(outbox, entry, send, { isOnline: () => online, requestBackgroundSync }),
    [outbox, online]
  );
}
