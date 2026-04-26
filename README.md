# ELITE — Underground DeFi Terminal

> Terminal-grade DeFi interface on `elite-1` — a custom Initia Minievm rollup.

```
boot://elite-1 · initia minievm rollup · autosign native · skip go powered
```

---

## Initia Hackathon Submission

- **Project Name**: ELITE — Underground DeFi Terminal

### Project Overview

ELITE is a monochrome, terminal-grade DeFi front-end running on its own Initia **Minievm rollup** (`elite-1`). It bundles a Move/EVM-style savings vault, a Skip-powered cross-chain swap, an OP bridge, a multi-chain portfolio view, and an on-chain AI agent console into one cohesive UI — built for power users who want keyboard-first DeFi across the entire Interwoven ecosystem from a single `init1…` address.

### Implementation Detail

- **The Custom Implementation**: We deployed our own Initia Minievm appchain (`elite-1`, OP bridge id `1846`) with a custom **MiniBank vault contract** (built in `src/lib/minibank.ts`, deployed at `0x010b0DC899564443ac322e404A463Ea4d65757cb`). On top of that:
  - A **Skip Go** integrated swap router that normalizes Skip's snake_case JSON into the camelCase + `Uint8Array` shape Initia's proto encoder expects (`src/lib/skip-execute.ts`), then signs and polls every hop until terminal state.
  - A **multi-provider AI agent** (`src/server/agent.ts` + `/ai` route) backed by Gemini → Groq → Bluesminds waterfall with 5-minute caching and live wallet/swap context injection.
  - A **terminal-grade UX** — boot overlay, CRT grain, monospace tokens, agent feed — intentionally different from the standard Initia template.
  - A **streak-multiplier points system** on MiniBank: consecutive daily deposits unlock up to 2× point multiplier (base 10 pts/ELT/day).

- **The Native Feature**: **Auto-Signing** via InterwovenKit. Configured in `src/components/WalletProviderInner.tsx` using `enableAutoSign` across `elite-1`, `initiation-2`, `inertiation-13`, and `echelon-1` for `MsgSend`, `MsgExecute`, `MsgInitiateTokenDeposit`, and `MsgTransfer`. The user grants `authz` + `feegrant` to a deterministically derived AutoSign wallet **once per chain** — after that, every vault deposit, Skip swap hop, and OP bridge action is signed silently. No popups. No friction. This makes the AI agent's multi-step queued moves feel instantaneous and enables high-frequency cross-chain swaps.

### How to Run Locally

1. **Install deps**: `bun install` (or `npm install`)
2. **Configure env**: Copy the env template below into `.env` and fill in your RPC/REST/JSON-RPC URLs
3. **Start faucet server** (optional, for ELT faucet): `node faucet-server.mjs`
4. **Start dev server**: `bun run dev` — open the printed URL, click **Connect Wallet**, enable autosign in the InterwovenKit drawer (Settings → Autosign) for `elite-1` and `initiation-2`, then try `/savings`, `/swap`, and `/ai`

```env
VITE_APPCHAIN_ID=elite-1
VITE_NATIVE_DENOM=GAS
VITE_NATIVE_SYMBOL=ELT
VITE_NATIVE_DECIMALS=18
VITE_RPC_URL=https://<your-rpc>
VITE_REST_URL=https://<your-rest>
VITE_JSON_RPC_URL=https://<your-jsonrpc>
VITE_MINIBANK_CONTRACT=0x010b0DC899564443ac322e404A463Ea4d65757cb
VITE_OP_BRIDGE_ID=1846
VITE_BRIDGE_SRC_CHAIN_ID=initiation-2
VITE_BRIDGE_SRC_DENOM=uinit
VITE_BRIDGE_SRC_DECIMALS=6
VITE_FAUCET_SERVER_URL=http://localhost:3030

# AI providers (server-only)
GEMINI_API_KEYS=AIzaSy...key1,AIzaSy...key2
GROQ_API_KEYS=gsk_...key1
BLUESMINDS_API_KEYS=sk-...key1
```

---

## Initia Integration

| Requirement | How ELITE uses it |
|---|---|
| **InterwovenKit** | Wallet connection, autosign, bridge UI — all via `@initia/interwovenkit-react` |
| **Auto-signing** | User grants `authz` + `feegrant` once per chain. Every subsequent vault deposit, swap hop, and bridge action is silent — zero popups |
| **Interwoven Bridge** | OP bridge panel: `INIT` (initiation-2 L1) → `ELT` (elite-1 L2) via `MsgInitiateTokenDeposit`; withdrawal via `MsgInitiateTokenWithdrawal` |
| **Initia Usernames** | Wallet header resolves `.init` usernames via `src/lib/initia-username.ts` instead of showing raw `0x…` addresses |
| **MiniEVM Appchain** | Entire protocol deployed on `elite-1` rollup — its own chain ID, RPC, EVM JSON-RPC, and explorer |

---

## Module Map

| Route | Module | Chain | Powered By |
|---|---|---|---|
| `/savings` | MiniBank Stake | elite-1 | MiniBank contract |
| `/vault` | ERC-20 Vault | elite-1 | ETH · USDC vaults *(coming soon)* |
| `/swap` | Local AMM | elite-1 | x·y=k pool contract |
| `/swap` | Cross-chain Swap | multi-chain | Skip Go API |
| `/swap` | OP Bridge Panel | L1 → L2 | MsgInitiateTokenDeposit |
| `/portfolio` | Portfolio | 8 chains | Initia REST + eth_call |
| `/ai` | AI Agent Console | server-side | Gemini · Groq · Bluesminds |
| `/faucet` | Testnet Faucet | elite-1 | gas-station + ERC-20 |
| `/docs` | Reference Docs | — | in-app |

---

## Architecture

```
src/
├── routes/                       # File-based TanStack routes
│   ├── __root.tsx                # HTML shell + providers
│   ├── index.tsx                 # Landing
│   ├── savings.tsx               # MiniBank vault UI
│   ├── vault.tsx                 # ERC-20 vault UI
│   ├── swap.tsx                  # Skip-powered swap + local AMM
│   ├── portfolio.tsx             # Multi-chain balances
│   ├── ai.tsx                    # Full agent terminal
│   ├── faucet.tsx                # Testnet token faucet
│   └── docs.tsx                  # In-app reference docs
├── components/
│   ├── WalletProvider.tsx        # SSR-safe lazy wrapper
│   ├── WalletProviderInner.tsx   # InterwovenKit + autosign config ← native feature
│   ├── AIPanel.tsx               # Slide-in AI panel
│   ├── OpBridgePanel.tsx         # OP bridge deposit/withdraw
│   ├── Eliteswappanel.tsx        # Local AMM swap UI
│   ├── ChainTokenSelector.tsx
│   └── …
├── lib/
│   ├── minibank.ts               # ← core: deposit/withdraw msg builders
│   ├── op-bridge.ts              # MsgInitiateTokenDeposit builder
│   ├── op-withdraw.ts            # MsgInitiateTokenWithdrawal builder
│   ├── skip-swap.ts              # Quote / chain registry / unit conversion
│   ├── skip-execute.ts           # msgs_direct → sign → poll Skip status
│   ├── chain-balance.ts          # Bank balance fetch across testnet REST
│   ├── prices.ts                 # CoinGecko batch price + USD format
│   └── initia-username.ts        # @username ↔ init1… resolver
└── server/
    └── agent.ts                  # AI agent server function (multi-provider)
```

---

## Key Features

### MiniBank Stake — `/savings`

Deposit native **ELT** into the on-chain MiniBank vault on elite-1. Earn points per ELT per day with a streak-multiplier system:

| Consecutive Days | Multiplier | Pts/ELT/day |
|---|---|---|
| 1–2 days | 1.0× | 10 |
| 3 days | 1.25× | 12.5 |
| 5 days | 1.5× | 15 |
| 7 days | 2.0× ★ | 20 |

Contract: `0x010b0DC899564443ac322e404A463Ea4d65757cb` · No lockup · Withdraw anytime.

### Cross-chain Swap — Skip Go

Real cross-chain swaps routed via Skip Go API across `initiation-2`, `inertiation-13`, `echelon-1`, and more. Each swap is broken into per-hop messages, signed sequentially — silently if autosign is active. Live USD quotes update as you type.

```
POST /fungible/route → live quote → POST /fungible/msgs_direct → sign each hop
→ broadcast → poll /tx/status every 2s (max 3min) → terminal state
```

### OP Bridge — L1 ↔ L2

- **Deposit** (L1 → L2): `MsgInitiateTokenDeposit` on `initiation-2`. ELT balance updates in ~30s after L1 confirmation.
- **Withdraw** (L2 → L1): `MsgInitiateTokenWithdrawal` on `elite-1`. L2 confirms in seconds; funds arrive on L1 after the challenge period (~1h on testnet).

### AI Agent Console — `/ai`

Not a chatbot — an on-chain operator console. Reads live wallet balances, active swap context, and vault state. Returns risk audits, yield strategies, and transaction drafts. Provider waterfall with 5-minute response caching:

```
Gemini 1.5 Flash (primary)
  └─ Groq llama-3.1-8b (fallback 1)
       └─ Bluesminds gpt-4o-mini (fallback 2)
```

Rate limit: 20 messages/user/rolling hour. Context injected per request: wallet address, ELT balance, vault balance, active swap fields.

### Portfolio — `/portfolio`

Aggregated balances across 8 Initia ecosystem chains fetched in parallel every 30s: `elite-1`, `initiation-2`, `inertiation-13`, `echelon-1`, `evm-1`, `move-1`, `wasm-1`, `strat-testnet-1`. Elite-1 card includes ERC-20 extras (ETH, USDC) and vault position via `eth_call`.

---

## Auto-Signing — Native Feature

Configured once in `src/components/WalletProviderInner.tsx`:

```tsx
<InterwovenKitProvider
  enableAutoSign={{
  "elite-1": [
    "/cosmos.bank.v1beta1.MsgSend",
    "/minievm.evm.v1.MsgCall",
    "/minievm.evm.v1.MsgCreate",
    "/ibc.applications.transfer.v1.MsgTransfer",
  ],
  "initiation-2": [
    "/cosmos.bank.v1beta1.MsgSend",
    "/initia.move.v1.MsgExecute",
    "/opinit.ophost.v1.MsgInitiateTokenDeposit",
    "/ibc.applications.transfer.v1.MsgTransfer",
  ],
  "inertiation-13": [
    "/cosmos.bank.v1beta1.MsgSend",
    "/initia.move.v1.MsgExecute",
    "/cosmwasm.wasm.v1.MsgExecuteContract",
    "/ibc.applications.transfer.v1.MsgTransfer",
  ],
  "echelon-1": [
    "/cosmos.bank.v1beta1.MsgSend",
    "/initia.move.v1.MsgExecute",
    "/cosmwasm.wasm.v1.MsgExecuteContract",
    "/ibc.applications.transfer.v1.MsgTransfer",
  ],
  "evm-1": [
    "/cosmos.bank.v1beta1.MsgSend",
    "/minievm.evm.v1.MsgCall",
    "/minievm.evm.v1.MsgCreate",
    "/ibc.applications.transfer.v1.MsgTransfer",
  ],
  "move-1": [
    "/cosmos.bank.v1beta1.MsgSend",
    "/initia.move.v1.MsgExecute",
    "/ibc.applications.transfer.v1.MsgTransfer",
  ],
  "strat-testnet-1": [
    "/cosmos.bank.v1beta1.MsgSend",
    "/initia.move.v1.MsgExecute",
    "/cosmwasm.wasm.v1.MsgExecuteContract",
    "/ibc.applications.transfer.v1.MsgTransfer",
  ],
  "wasm-1": [
    "/cosmos.bank.v1beta1.MsgSend",
    "/cosmwasm.wasm.v1.MsgExecuteContract",
    "/ibc.applications.transfer.v1.MsgTransfer",
  ],
  }}
>
```

One signature grants `authz` + `feegrant` to a derived AutoSign wallet. After that, every whitelisted message type broadcasts silently — this is what makes the AI agent's multi-step moves feel instantaneous.

---

## Common Pitfalls — Already Solved

| Symptom | Root Cause | Fix |
|---|---|---|
| `invalid uint32: undefined` on Skip swap | Skip returns snake_case; Cosmos encoder needs camelCase | `snakeToCamelDeep()` + `normalizeSkipMsg()` in `skip-execute.ts` |
| `MsgExecute` failing with byte-decode error | `args` arrive as base64; encoder needs `Uint8Array` | Per-typeUrl normalizer decodes `args` to bytes |
| `bridgeId … too large` in OP deposit | Proto `uint64` passed as string | Pass `BigInt(OP_BRIDGE_ID)` in `op-bridge.ts` |
| InterwovenKit imports break SSR | Subpath ESM imports in `@initia/interwovenkit-react` | `WalletProvider` lazy-imports `WalletProviderInner` post-hydration |
| Balance `—` on `/swap` with connected wallet | Different REST endpoint per chain | `chain-balance.ts` selects correct REST URL per `chainId` |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | TanStack Start v1 + Vite 7 + React 19 + TypeScript (strict) |
| Styling | Tailwind v4 with oklch semantic tokens |
| Wallet | `@initia/interwovenkit-react` (Privy + wagmi under the hood) |
| Appchain | Initia Minievm · `elite-1` rollup |
| L1 | `initiation-2` (testnet) |
| Swap Router | Skip Go API v2 |
| AI Backend | Gemini / Groq / Bluesminds (waterfall) |
| Prices | CoinGecko free tier · 60s in-memory cache |
| Hosting | Cloudflare Workers via `@cloudflare/vite-plugin` |

---

## Scripts

```bash
npm run dev        # Vite dev server (workers runtime parity)
npm run build      # Production build
npm run preview    # Serve dist/
npm run lint
npm run format
node faucet-server.mjs  # Run ELT gas-station faucet backend
```

---

## Credits

- **Initia Labs** — InterwovenKit, the Minievm stack, testnet asset registry
- **Skip Protocol** — Go API powering every cross-chain quote
- Built with ❤️ for the Initia Hackathon