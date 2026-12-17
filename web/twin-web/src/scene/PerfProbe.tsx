import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";

export interface PerfSample {
  fps: number;
  drawCalls: number;
  triangles: number;
  frameloop: string;
}

export function PerfProbe({ onSample }: { onSample: (sample: PerfSample) => void }) {
  const gl = useThree((state) => state.gl);
  const frameloop = useThree((state) => state.frameloop);
  const frames = useRef(0);
  const windowStart = useRef<number | null>(null);
  useFrame(() => {
    frames.current += 1;
    const now = performance.now();
    windowStart.current ??= now;
    const elapsed = now - windowStart.current;
    if (elapsed >= 500) {
      onSample({
        fps: (frames.current * 1000) / elapsed,
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        frameloop
      });
      frames.current = 0;
      windowStart.current = now;
    }
  });
  return null;
}
