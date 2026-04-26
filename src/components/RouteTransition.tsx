import type { ReactNode } from "react";

/**
 * RouteTransition — passthrough. The previous AnimatePresence wrapper caused
 * a visible "old page renders for a tick, then refreshes" flicker because the
 * exiting route stayed mounted during the fade-out. Plain swap is instant.
 */
export function RouteTransition({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
