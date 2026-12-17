import { useEffect } from "react";
import { useServices } from "../app/services";
import { startMockSource, startStompSource } from "./sources";

export function useLiveConnection(): void {
  const { config, session, api, liveStore, mockPlant } = useServices();
  useEffect(() => {
    const dispatch = liveStore.dispatch;
    if (mockPlant) {
      return startMockSource(dispatch, mockPlant);
    }
    let cancelled = false;
    Promise.allSettled([api.latestTags(), api.recentEvents(100)]).then(([latest, events]) => {
      if (cancelled) {
        return;
      }
      if (latest.status === "fulfilled" && latest.value?.values) {
        dispatch({ type: "snapshot", snapshot: latest.value, receivedAt: Date.now() });
      }
      if (events.status === "fulfilled" && Array.isArray(events.value)) {
        dispatch({ type: "seedEvents", envelopes: events.value.filter((envelope) => envelope && envelope.kind) });
      }
    });
    const stop = startStompSource(dispatch, { wsUrl: config.wsUrl, getAccessToken: () => session.getAccessToken() });
    return () => {
      cancelled = true;
      stop();
    };
  }, [api, config.wsUrl, liveStore, mockPlant, session]);
}
