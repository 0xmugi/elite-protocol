// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, cloudflare (build-only),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... } }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import type { Plugin } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

/**
 * Stub `@initia/interwovenkit-react` (and its proto sibling) on the SSR side.
 *
 * The package ships extensionless CJS-style subpath imports inside its ESM
 * build (e.g. `@initia/initia.proto/cosmos/authz/v1beta1/tx`), which Node's
 * ESM resolver rejects during server rendering. Returning an empty module
 * for these on the server is safe — the wallet UI is rendered client-only
 * via `WalletProvider.tsx` (lazy import, post-hydration), so the server
 * never needs the real implementation.
 */
function stubWalletOnServer(): Plugin {
  const STUB = `
export const __ssr_stub = true;
export const initiaPrivyWalletConnector = {};
export const injectStyles = () => undefined;
export const useInterwovenKit = () => ({
  address: null,
  initiaAddress: null,
  username: null,
  openConnect: () => undefined,
  openWallet: () => undefined,
  requestTxBlock: async () => { throw new Error("SSR"); },
});
export const InterwovenKitProvider = ({ children }) => children;
export const TESTNET = {};
export default {};
`;
  const matchers = [/^@initia\/interwovenkit-react(\/.*)?$/, /^@initia\/initia\.proto(\/.*)?$/];
  return {
    name: "elite:stub-wallet-ssr",
    enforce: "pre",
    resolveId(id, _importer, opts) {
      if (!opts?.ssr) return null;
      if (matchers.some((re) => re.test(id))) {
        return { id: `\0elite-wallet-stub:${id}`, moduleSideEffects: false };
      }
      return null;
    },
    load(id) {
      if (id.startsWith("\0elite-wallet-stub:")) return STUB;
      return null;
    },
  };
}

export default defineConfig({
  vite: {
    plugins: [
      stubWalletOnServer(),
      nodePolyfills({
        include: ["buffer", "process", "util", "events"],
        globals: { Buffer: true, global: true, process: true },
        protocolImports: false,
      }),
    ],
  },
});
