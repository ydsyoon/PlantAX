import { createContext, useContext, useEffect } from "react";

export interface AnimationDemand {
  set(key: string, active: boolean): void;
}

export const AnimationDemandContext = createContext<AnimationDemand>({ set: () => undefined });

export function createAnimationDemand(onChange: (animating: boolean) => void): AnimationDemand {
  const active = new Set<string>();
  return {
    set(key, isActive) {
      const before = active.size > 0;
      if (isActive) {
        active.add(key);
      } else {
        active.delete(key);
      }
      const after = active.size > 0;
      if (before !== after) {
        onChange(after);
      }
    }
  };
}

export function useAnimationDemand(key: string, active: boolean): void {
  const demand = useContext(AnimationDemandContext);
  useEffect(() => {
    demand.set(key, active);
    return () => demand.set(key, false);
  }, [demand, key, active]);
}

export function useAnimationDemandSetter(): AnimationDemand {
  return useContext(AnimationDemandContext);
}
