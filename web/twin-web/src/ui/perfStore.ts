import { createStore } from "../live/liveStore";
import type { PerfSample } from "../scene/PerfProbe";

export const perfStore = createStore<PerfSample | null, PerfSample>((_state, sample) => sample, null);
