import { lazy, Suspense, useEffect, useState, type PropsWithChildren } from "react";

/**
 * Wallet provider — SSR-safe wrapper.
 *
 * The real InterwovenKit + wagmi stack lives in `WalletProviderInner.tsx`
 * and is loaded via `React.lazy` so the SSR bundle never touches
 * `@initia/interwovenkit-react` (its CJS-style subpath imports break under
 * Node ESM resolution during server rendering).
 */
const InnerWalletProvider = lazy(() =>
  import("./WalletProviderInner").then((m) => ({ default: m.WalletProviderInner })),
);

export function WalletProvider({ children }: PropsWithChildren) {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  if (!hydrated) return <>{children}</>;
  return (
    <Suspense fallback={<>{children}</>}>
      <InnerWalletProvider>{children}</InnerWalletProvider>
    </Suspense>
  );
}
