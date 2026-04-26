import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { PageHeader } from "../components/PageHeader";

export const Route = createFileRoute("/docs")({
  head: () => ({
    meta: [
      { title: "ELITE // docs — reference" },
      { name: "description", content: "Documentation for the ELITE DeFi terminal on elite-1." },
      { property: "og:title", content: "ELITE // docs" },
    ],
  }),
  component: DocsPage,
});

const SECTIONS = [
  { id: "overview",  label: "overview",      index: "00" },
  { id: "stake",     label: "stake",         index: "02" },
  { id: "vault",     label: "vault",         index: "03" },
  { id: "swap",      label: "swap",          index: "04" },
  { id: "bridge",    label: "bridge",        index: "05" },
  { id: "ai",        label: "ai agent",      index: "06" },
  { id: "portfolio", label: "portfolio",     index: "07" },
  { id: "faucet",    label: "faucet",        index: "08" },
];

// ─── Styles ───────────────────────────────────────────────────────────────────
const DOCS_STYLES = `
  @keyframes docs-fade-up {
    from { opacity: 0; transform: translateY(10px); }
    to   { opacity: 1; transform: translateY(0); }
  }
  @keyframes docs-cursor {
    0%, 100% { opacity: 1; }
    50%       { opacity: 0; }
  }
  @keyframes docs-scan {
    0%   { transform: translateY(-100%); }
    100% { transform: translateY(100vh); }
  }

  .docs-enter { animation: docs-fade-up 400ms cubic-bezier(0.22,1,0.36,1) both; }
  .docs-s1    { animation: docs-fade-up 400ms 60ms  cubic-bezier(0.22,1,0.36,1) both; }
  .docs-s2    { animation: docs-fade-up 400ms 120ms cubic-bezier(0.22,1,0.36,1) both; }

  /* Terminal cursor blink */
  .docs-cursor::after {
    content: '▌';
    animation: docs-cursor 1s step-end infinite;
    opacity: 0.6;
    margin-left: 2px;
  }

  /* Sidebar nav item */
  .docs-nav-item {
    position: relative;
    transition: color 150ms ease, background 150ms ease;
  }
  .docs-nav-item::before {
    content: '';
    position: absolute;
    left: 0; top: 0; bottom: 0;
    width: 2px;
    background: currentColor;
    opacity: 0;
    transition: opacity 150ms ease;
  }
  .docs-nav-item.active::before { opacity: 1; }
  .docs-nav-item.active { background: color-mix(in srgb, currentColor 6%, transparent); }

  /* Section header */
  .docs-section-head {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 20px;
    padding-bottom: 10px;
    border-bottom: 1px solid color-mix(in srgb, currentColor 12%, transparent);
  }

  /* Table */
  .docs-table { width: 100%; border-collapse: collapse; }
  .docs-table th {
    text-align: left;
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.3em;
    color: color-mix(in srgb, currentColor 35%, transparent);
    padding: 8px 16px;
    border-bottom: 1px solid color-mix(in srgb, currentColor 10%, transparent);
    font-weight: 400;
  }
  .docs-table td {
    padding: 10px 16px;
    border-bottom: 1px solid color-mix(in srgb, currentColor 5%, transparent);
    font-size: 11px;
    font-family: var(--font-mono, monospace);
    vertical-align: middle;
  }
  .docs-table tr:last-child td { border-bottom: none; }
  .docs-table tr:hover td { background: color-mix(in srgb, currentColor 2%, transparent); }

  /* KV row */
  .docs-kv {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 24px;
    padding: 9px 0;
    border-bottom: 1px solid color-mix(in srgb, currentColor 6%, transparent);
  }
  .docs-kv:last-child { border-bottom: none; }
  .docs-kv-k {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.25em;
    color: color-mix(in srgb, currentColor 38%, transparent);
    white-space: nowrap;
    flex-shrink: 0;
    padding-top: 1px;
  }
  .docs-kv-v {
    font-size: 11.5px;
    font-family: var(--font-mono, monospace);
    text-align: right;
    word-break: break-all;
    color: color-mix(in srgb, currentColor 72%, transparent);
  }

  /* Tag pill */
  .docs-tag {
    display: inline-block;
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.18em;
    padding: 2px 7px;
    border: 1px solid color-mix(in srgb, currentColor 18%, transparent);
    color: color-mix(in srgb, currentColor 50%, transparent);
    font-family: var(--font-mono, monospace);
    line-height: 1.7;
  }

  /* Note / callout */
  .docs-note {
    border-left: 2px solid color-mix(in srgb, currentColor 25%, transparent);
    padding: 6px 14px;
    font-family: var(--font-mono, monospace);
    font-size: 11px;
    color: color-mix(in srgb, currentColor 50%, transparent);
    line-height: 1.8;
  }
  .docs-note code {
    background: color-mix(in srgb, currentColor 8%, transparent);
    padding: 1px 5px;
    font-size: 10.5px;
  }

  /* Warning note */
  .docs-warn {
    border-left: 2px solid color-mix(in srgb, currentColor 50%, transparent);
    background: color-mix(in srgb, currentColor 3%, transparent);
    padding: 8px 14px;
    font-family: var(--font-mono, monospace);
    font-size: 11px;
    color: color-mix(in srgb, currentColor 65%, transparent);
    line-height: 1.8;
  }

  /* Code block */
  .docs-code {
    background: color-mix(in srgb, currentColor 4%, transparent);
    border: 1px solid color-mix(in srgb, currentColor 10%, transparent);
    padding: 14px 16px;
    overflow-x: auto;
    position: relative;
  }
  .docs-code pre {
    font-family: var(--font-mono, monospace);
    font-size: 11px;
    line-height: 1.8;
    color: color-mix(in srgb, currentColor 65%, transparent);
    white-space: pre;
    margin: 0;
  }
  .docs-code-label {
    position: absolute;
    top: 8px; right: 12px;
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.3em;
    color: color-mix(in srgb, currentColor 25%, transparent);
    font-family: var(--font-mono, monospace);
  }

  /* Sublabel */
  .docs-sub {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 24px 0 10px;
  }
  .docs-sub-line { flex: 1; height: 1px; background: color-mix(in srgb, currentColor 6%, transparent); }
  .docs-sub-text {
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.35em;
    color: color-mix(in srgb, currentColor 40%, transparent);
    font-family: var(--font-mono, monospace);
  }

  /* Panel variants */
  .docs-panel {
    border: 1px solid color-mix(in srgb, currentColor 12%, transparent);
    padding: 20px;
  }
  .docs-panel-inset {
    background: color-mix(in srgb, currentColor 3%, transparent);
    border: 1px solid color-mix(in srgb, currentColor 8%, transparent);
    padding: 16px;
  }
  .docs-panel-flat {
    background: color-mix(in srgb, currentColor 2%, transparent);
    border: 1px solid color-mix(in srgb, currentColor 8%, transparent);
    padding: 16px;
  }

  /* Flow diagram */
  .docs-flow {
    display: flex;
    align-items: center;
    gap: 0;
    flex-wrap: wrap;
    font-family: var(--font-mono, monospace);
    font-size: 11px;
  }
  .docs-flow-node {
    padding: 6px 12px;
    border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
    color: color-mix(in srgb, currentColor 70%, transparent);
    white-space: nowrap;
  }
  .docs-flow-node.active {
    border-color: color-mix(in srgb, currentColor 50%, transparent);
    color: currentColor;
    background: color-mix(in srgb, currentColor 5%, transparent);
  }
  .docs-flow-arrow {
    padding: 0 6px;
    color: color-mix(in srgb, currentColor 30%, transparent);
    font-size: 13px;
  }

  /* Scrollbar */
  .docs-scroll { scrollbar-width: thin; scrollbar-color: color-mix(in srgb, currentColor 15%, transparent) transparent; }
  .docs-scroll::-webkit-scrollbar { width: 3px; }
  .docs-scroll::-webkit-scrollbar-thumb { background: color-mix(in srgb, currentColor 15%, transparent); border-radius: 2px; }
`;

let stylesInjected = false;
function injectStyles() {
  if (stylesInjected || typeof document === "undefined") return;
  const el = document.createElement("style");
  el.textContent = DOCS_STYLES;
  document.head.appendChild(el);
  stylesInjected = true;
}

// ─── Primitives ───────────────────────────────────────────────────────────────

function SectionAnchor({ id }: { id: string }) {
  return <span id={id} className="block" style={{ scrollMarginTop: "5rem" }} />;
}

function SH({ index, title }: { index: string; title: string }) {
  return (
    <div className="docs-section-head">
      <span className="font-mono text-[9px] tracking-[0.4em] uppercase" style={{ color: "color-mix(in srgb, currentColor 25%, transparent)" }}>
        {index}
      </span>
      <span className="font-mono text-[13px] tracking-[0.2em] uppercase" style={{ color: "color-mix(in srgb, currentColor 70%, transparent)" }}>
        {title}
      </span>
      <span className="flex-1 border-t border-current/10" />
      <span className="font-mono text-[9px] tracking-[0.3em]" style={{ color: "color-mix(in srgb, currentColor 18%, transparent)" }}>
        elite-1.docs
      </span>
    </div>
  );
}

function Sub({ title }: { title: string }) {
  return (
    <div className="docs-sub">
      <span className="font-mono text-[9px]" style={{ color: "color-mix(in srgb, currentColor 25%, transparent)" }}>›</span>
      <span className="docs-sub-text">{title}</span>
      <span className="docs-sub-line" />
    </div>
  );
}

function Tag({ children }: { children: string }) {
  return <span className="docs-tag">{children}</span>;
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div className="docs-kv">
      <span className="docs-kv-k">{k}</span>
      <span className="docs-kv-v">{v}</span>
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <div className="docs-note">{children}</div>;
}

function Warn({ children }: { children: React.ReactNode }) {
  return <div className="docs-warn">{children}</div>;
}

function Code({ label, children }: { label?: string; children: string }) {
  return (
    <div className="docs-code">
      {label && <span className="docs-code-label">{label}</span>}
      <pre>{children}</pre>
    </div>
  );
}

function FlowNode({ label, active }: { label: string; active?: boolean }) {
  return <span className={`docs-flow-node ${active ? "active" : ""}`}>{label}</span>;
}

function Arrow() {
  return <span className="docs-flow-arrow">→</span>;
}

// ─── Component ────────────────────────────────────────────────────────────────

function DocsPage() {
  injectStyles();
  const [active, setActive] = useState("overview");

  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => { entries.forEach((e) => { if (e.isIntersecting) setActive(e.target.id); }); },
      { rootMargin: "-20% 0px -70% 0px", threshold: 0 },
    );
    SECTIONS.forEach(({ id }) => { const el = document.getElementById(id); if (el) observer.observe(el); });
    return () => observer.disconnect();
  }, []);

  return (
    <div className="space-y-10 docs-enter">
      <PageHeader
        module="module.ref"
        title="/docs"
        bootLine="boot://reference — system documentation · elite-1"
        description="// complete reference for the ELITE DeFi terminal. every module, every flow, explained."
      />

      <div className="grid grid-cols-12 gap-6">

        {/* ── Sidebar ── */}
        <aside className="hidden lg:block col-span-3 docs-s1">
          <div className="sticky top-6 docs-panel overflow-hidden p-0">
            {/* Sidebar header */}
            <div className="px-4 py-3 border-b border-current/8 flex items-center justify-between">
              <span className="font-mono text-[9px] tracking-[0.4em] uppercase" style={{ color: "color-mix(in srgb, currentColor 30%, transparent)" }}>
                contents
              </span>
              <span className="font-mono text-[9px]" style={{ color: "color-mix(in srgb, currentColor 20%, transparent)" }}>
                {SECTIONS.length} sections
              </span>
            </div>
            <nav className="py-1">
              {SECTIONS.map((s) => (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  className={`docs-nav-item flex items-center gap-3 px-4 py-2.5 transition-colors duration-150 ${
                    active === s.id ? "active" : ""
                  }`}
                  style={{
                    color: active === s.id
                      ? "currentColor"
                      : "color-mix(in srgb, currentColor 35%, transparent)",
                  }}
                >
                  <span className="font-mono text-[9px]" style={{ color: "color-mix(in srgb, currentColor 30%, transparent)", minWidth: "20px" }}>
                    {s.index}
                  </span>
                  <span className="font-mono text-[11px] tracking-[0.1em]">{s.label}</span>
                  {active === s.id && (
                    <span className="ml-auto font-mono text-[9px]" style={{ color: "color-mix(in srgb, currentColor 40%, transparent)" }}>
                      ●
                    </span>
                  )}
                </a>
              ))}
            </nav>
            {/* Sidebar footer */}
            <div className="px-4 py-3 border-t border-current/8">
              <div className="font-mono text-[9px] space-y-1" style={{ color: "color-mix(in srgb, currentColor 25%, transparent)" }}>
                <div>elite-1 · initia minievm rollup</div>
                <div>docs v2.0 · terminal edition</div>
              </div>
            </div>
          </div>
        </aside>

        {/* ── Main ── */}
        <main className="col-span-12 lg:col-span-9 space-y-16 docs-s2">

          {/* ════════════════════════════════════════════════
              00 — OVERVIEW
          ════════════════════════════════════════════════ */}
          <section>
            <SectionAnchor id="overview" />
            <SH index="00" title="overview — what is elite" />

            {/* Hero description */}
            <div className="docs-panel mb-5" style={{ borderLeftWidth: "3px" }}>
              <div className="font-mono text-[12px] leading-[2] mb-4" style={{ color: "color-mix(in srgb, currentColor 75%, transparent)" }}>
                <span className="text-current font-mono text-[11px] tracking-[0.2em] uppercase mr-3" style={{ color: "color-mix(in srgb, currentColor 35%, transparent)" }}>
                  TLDR
                </span>
                ELITE is a terminal-grade DeFi interface built on{" "}
                <code className="bg-foreground/8 px-1.5 py-0.5 text-[11px]">elite-1</code> — a custom
                Initia Minievm L2 rollup. It unifies staking, ERC-20 yield, cross-chain swaps,
                OP bridging, multi-chain portfolio tracking, and an AI operator console into one
                cohesive UI designed for power users who prefer data over dashboards.
              </div>
              <div className="font-mono text-[11.5px] leading-[2]" style={{ color: "color-mix(in srgb, currentColor 55%, transparent)" }}>
                Connect once with your{" "}
                <code className="bg-foreground/8 px-1 py-0.5 text-[10.5px]">init1…</code> address.
                Every module shares the same identity. Autosign grants silent transaction execution
                after a one-time <code className="bg-foreground/8 px-1 py-0.5 text-[10.5px]">authz</code> +{" "}
                <code className="bg-foreground/8 px-1 py-0.5 text-[10.5px]">feegrant</code> delegation
                per chain — no popups, no friction.
              </div>
            </div>

            {/* Architecture flow */}
            <Sub title="architecture · high level" />
            <div className="docs-panel-inset mb-5">
              <div className="docs-flow mb-4">
                <FlowNode label="user wallet" active />
                <Arrow />
                <FlowNode label="interwovenkit" />
                <Arrow />
                <FlowNode label="elite-1" active />
                <Arrow />
                <FlowNode label="minibank" />
              </div>
              <div className="docs-flow mb-4">
                <FlowNode label="user wallet" active />
                <Arrow />
                <FlowNode label="skip go api" />
                <Arrow />
                <FlowNode label="initiation-2" active />
                <Arrow />
                <FlowNode label="inertia / echelon" />
              </div>
              <div className="docs-flow">
                <FlowNode label="user wallet" active />
                <Arrow />
                <FlowNode label="op bridge" />
                <Arrow />
                <FlowNode label="initiation-2 L1" active />
                <Arrow />
                <FlowNode label="elite-1 L2" active />
              </div>
            </div>

            {/* Module map */}
            <Sub title="module map" />
            <div className="docs-panel p-0 overflow-hidden mb-5">
              <table className="docs-table">
                <thead>
                  <tr>
                    <th>route</th>
                    <th>module</th>
                    <th>chain</th>
                    <th>powered by</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { route: "/stake",     label: "MiniBank Stake",   chain: "elite-1",      by: "MiniBank contract" },
                    { route: "/vault",     label: "ERC-20 Vault",     chain: "elite-1",      by: "ETH · USDC vaults" },
                    { route: "/swap",      label: "Local AMM",        chain: "elite-1",      by: "x·y=k pool contract" },
                    { route: "/swap",      label: "Cross-chain",      chain: "multi-chain",  by: "Skip Go API" },
                    { route: "/swap",      label: "OP Bridge",        chain: "L1 → L2",      by: "MsgInitiateTokenDeposit" },
                    { route: "/portfolio", label: "Portfolio",         chain: "8 chains",     by: "Initia REST + eth_call" },
                    { route: "/ai",        label: "AI Agent Console", chain: "server-side",  by: "Gemini · Groq · Bluesminds" },
                    { route: "/faucet",    label: "Testnet Faucet",   chain: "elite-1",      by: "gas-station + ERC-20" },
                  ].map(({ route, label, chain, by }, i) => (
                    <tr key={i}>
                      <td>
                        <a href={route} className="hover:opacity-70 transition-opacity underline underline-offset-2">
                          {route}
                        </a>
                      </td>
                      <td style={{ color: "color-mix(in srgb, currentColor 80%, transparent)" }}>{label}</td>
                      <td><Tag>{chain}</Tag></td>
                      <td style={{ color: "color-mix(in srgb, currentColor 45%, transparent)" }}>{by}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Stack */}
            <Sub title="tech stack" />
            <div className="docs-panel-flat mb-5">
              <div className="grid grid-cols-2 gap-x-8">
                <div>
                  {[
                    { k: "framework",  v: "TanStack Start (React SSR)" },
                    { k: "wallet",     v: "InterwovenKit" },
                    { k: "chain",      v: "Initia Minievm · elite-1" },
                    { k: "l1",         v: "initiation-2 (testnet)" },
                  ].map(({ k, v }) => <KV key={k} k={k} v={v} />)}
                </div>
                <div>
                  {[
                    { k: "swap router",  v: "Skip Go API v2" },
                    { k: "ai backend",   v: "Gemini / Groq / Bluesminds" },
                    { k: "erc-20 rpc",   v: "eth_call via JSON-RPC" },
                    { k: "cosmos rpc",   v: "LCD /cosmos/bank/v1beta1" },
                  ].map(({ k, v }) => <KV key={k} k={k} v={v} />)}
                </div>
              </div>
            </div>

            {/* Autosign */}
            <Sub title="autosign — silent execution" />
            <div className="docs-panel" style={{ borderLeftWidth: "3px" }}>
              <div className="font-mono text-[11.5px] leading-[2] mb-4" style={{ color: "color-mix(in srgb, currentColor 65%, transparent)" }}>
                Enable once per chain. Grants{" "}
                <code className="bg-foreground/8 px-1.5 py-0.5">authz</code> +{" "}
                <code className="bg-foreground/8 px-1.5 py-0.5">feegrant</code> to a deterministically
                derived AutoSign wallet. All whitelisted message types broadcast silently — zero popups after grant.
              </div>
              <div className="flex flex-wrap gap-2">
                {["elite-1", "initiation-2", "inertiation-13", "echelon-1"].map((c) => (
                  <Tag key={c}>{c}</Tag>
                ))}
              </div>
            </div>
          </section>

          {/* ════════════════════════════════════════════════
              02 — STAKE
          ════════════════════════════════════════════════ */}
          <section>
            <SectionAnchor id="stake" />
            <SH index="02" title="stake — minibank vault" />

            <div className="docs-panel mb-5">
              <div className="flex items-center gap-3 mb-4">
                <span style={{ fontSize: "22px", opacity: 0.5 }}>◆</span>
                <span className="font-mono text-[15px] tracking-tight">MiniBank Stake</span>
                <Tag>vault</Tag>
                <Tag>elite-1</Tag>
                <Tag>points</Tag>
              </div>
              <p className="font-mono text-[12px] leading-[1.9]" style={{ color: "color-mix(in srgb, currentColor 72%, transparent)" }}>
                Deposit native <strong>ELT</strong> into the on-chain MiniBank savings vault on elite-1.
                Earn points per ELT per day — the longer you hold and the longer your deposit streak,
                the higher your multiplier (up to 2×). Withdraw at any time with no lockup.
              </p>
            </div>

            <Sub title="contract info" />
            <div className="docs-panel-inset mb-5">
              <KV k="contract"  v="0x010b0DC899564443ac322e404A463Ea4d65757cb" />
              <KV k="chain"     v="elite-1" />
              <KV k="token"     v="ELT (native gas token)" />
              <KV k="msg deposit"   v="MsgExecute → deposit(amount)" />
              <KV k="msg withdraw"  v="MsgExecute → withdraw(amount)" />
              <KV k="msg withdrawFor" v="MsgExecute → withdrawFor(amount) — used by autosign" />
              <KV k="autosign"  v="supported — silent after grant" />
              <KV k="points"    v="VITE_POINTS_RATE per ELT per day (default: 10)" />
              <KV k="source"    v="src/lib/minibank.ts" />
            </div>

            <Sub title="points — streak multiplier" />
            <div className="docs-panel p-0 overflow-hidden mb-5">
              <table className="docs-table">
                <thead>
                  <tr>
                    <th>consecutive days</th>
                    <th>multiplier</th>
                    <th>effective pts/ELT/day</th>
                    <th>note</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { days: "1–2 days", mult: "1.0×", pts: "10",   note: "base rate" },
                    { days: "3 days",   mult: "1.25×", pts: "12.5", note: "early bonus" },
                    { days: "5 days",   mult: "1.5×",  pts: "15",   note: "mid streak" },
                    { days: "7 days",   mult: "2.0× ★", pts: "20",  note: "max — weekly cycle" },
                  ].map(({ days, mult, pts, note }) => (
                    <tr key={days}>
                      <td>{days}</td>
                      <td style={{ color: "currentColor" }}>{mult}</td>
                      <td>{pts}</td>
                      <td style={{ color: "color-mix(in srgb, currentColor 40%, transparent)" }}>{note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Sub title="transaction flow" />
            <div className="docs-panel-inset mb-5">
              <div className="docs-flow mb-3">
                <FlowNode label="user" active />
                <Arrow />
                <FlowNode label="MsgExecute: deposit" active />
                <Arrow />
                <FlowNode label="MiniBank contract" />
                <Arrow />
                <FlowNode label="vault balance +=" />
              </div>
              <div className="docs-flow">
                <FlowNode label="user" active />
                <Arrow />
                <FlowNode label="MsgExecute: withdraw" active />
                <Arrow />
                <FlowNode label="MiniBank contract" />
                <Arrow />
                <FlowNode label="wallet balance +=" />
              </div>
            </div>

            <Note>
              <code>VITE_MINIBANK_CONTRACT</code> configures the contract address.
              Message builders are in <code>src/lib/minibank.ts</code>.
              Points logic is in <code>src/hooks/usePointsData.ts</code>.
              Streak is tracked by consecutive daily deposits — missing a day resets to 1×.
            </Note>
          </section>

          {/* ════════════════════════════════════════════════
              03 — VAULT
          ════════════════════════════════════════════════ */}
          <section>
            <SectionAnchor id="vault" />
            <SH index="03" title="vault — erc-20 yield" />

            <div className="docs-panel mb-5">
              <div className="flex items-center gap-3 mb-4">
                <span style={{ fontSize: "22px", opacity: 0.5 }}>⬡</span>
                <span className="font-mono text-[15px] tracking-tight">ELITE Vault</span>
                <Tag>erc-20</Tag>
                <Tag>elite-1</Tag>
                <Tag>coming soon</Tag>
              </div>
              <p className="font-mono text-[12px] leading-[1.9]" style={{ color: "color-mix(in srgb, currentColor 72%, transparent)" }}>
                Deposit <strong>ETH</strong> or <strong>USDC</strong> into the ELITE ERC-20 vault to
                earn auto-compounding yield on elite-1. Points are earned for every asset held inside the vault.
              </p>
            </div>

            <Sub title="token contracts" />
            <div className="docs-panel-inset mb-5">
              <KV k="ETH contract"   v="0xd9bc4964454D8Eb64c9EA5958b3FB400a43b31A5" />
              <KV k="USDC contract"  v="0x3aD8284aF57006B98A1c67664fC44BCf3CfD6A00" />
              <KV k="chain"          v="elite-1" />
              <KV k="balance query"  v="eth_call balanceOf(address) — not cosmos bank" />
              <KV k="env ETH"        v="VITE_MOCK_ETH_CONTRACT" />
              <KV k="env USDC"       v="VITE_MOCK_USDC_CONTRACT" />
              <KV k="vault contract" v="PENDING_DEPLOYMENT" />
              <KV k="status"         v="UI live · transactions disabled until deployment" />
            </div>

            <Warn>
              // vault contract is not yet deployed on elite-1. the page renders but all write
              transactions are disabled. deployment will unlock the full vault flow.
            </Warn>
          </section>

          {/* ════════════════════════════════════════════════
              04 — SWAP
          ════════════════════════════════════════════════ */}
          <section>
            <SectionAnchor id="swap" />
            <SH index="04" title="swap — local amm + cross-chain" />

            {/* Local AMM */}
            <div className="docs-panel mb-5">
              <div className="flex items-center gap-3 mb-4">
                <span style={{ fontSize: "22px", opacity: 0.5 }}>◈</span>
                <span className="font-mono text-[15px] tracking-tight">Local AMM · elite-1</span>
                <Tag>x·y=k</Tag>
                <Tag>evm</Tag>
              </div>
              <p className="font-mono text-[12px] leading-[1.9]" style={{ color: "color-mix(in srgb, currentColor 72%, transparent)" }}>
                Constant-product AMM deployed on elite-1. Swaps ETH ↔ USDC directly on-chain.
                Quote computed locally from on-chain reserves — no oracle, no API round-trip.
                Approve once, swap forever. 0.3% pool fee (997/1000 formula).
              </p>
            </div>

            <Sub title="local amm — contract info" />
            <div className="docs-panel-inset mb-5">
              <KV k="contract"       v="VITE_SWAP_CONTRACT (0x041c38a3…)" />
              <KV k="pair"           v="ETH / USDC" />
              <KV k="chain"          v="elite-1" />
              <KV k="formula"        v="x · y = k · amountOut = (amtIn × 997 × reserveOut) / (reserveIn × 1000 + amtIn × 997)" />
              <KV k="fee"            v="0.3% (997/1000)" />
              <KV k="approve msg"    v="MsgCall → ERC20.approve(swap_contract, MAX_UINT256)" />
              <KV k="swap msg"       v="MsgCall → swap(tokenIn, tokenOut, amountIn)" />
              <KV k="reserves"       v="eth_call getReserves(tokenA, tokenB)" />
              <KV k="source"         v="src/components/Eliteswappanel.tsx · src/lib/skip-swap.ts" />
            </div>

            <Sub title="local amm — transaction flow" />
            <div className="docs-panel-inset mb-5 space-y-3">
              <div>
                <div className="font-mono text-[9px] tracking-[0.3em] uppercase mb-2" style={{ color: "color-mix(in srgb, currentColor 35%, transparent)" }}>
                  first swap (needs approval)
                </div>
                <div className="docs-flow">
                  <FlowNode label="check allowance" active />
                  <Arrow />
                  <FlowNode label="approve ERC20" active />
                  <Arrow />
                  <FlowNode label="MsgCall swap()" />
                  <Arrow />
                  <FlowNode label="reserves update" />
                </div>
              </div>
              <div>
                <div className="font-mono text-[9px] tracking-[0.3em] uppercase mb-2" style={{ color: "color-mix(in srgb, currentColor 35%, transparent)" }}>
                  subsequent swaps
                </div>
                <div className="docs-flow">
                  <FlowNode label="check allowance" active />
                  <Arrow />
                  <FlowNode label="MsgCall swap()" active />
                  <Arrow />
                  <FlowNode label="reserves update" />
                  <Arrow />
                  <FlowNode label="balance refresh" />
                </div>
              </div>
            </div>

            {/* Cross-chain */}
            <div className="docs-panel mb-5" style={{ marginTop: "32px" }}>
              <div className="flex items-center gap-3 mb-4">
                <span style={{ fontSize: "22px", opacity: 0.5 }}>⇄</span>
                <span className="font-mono text-[15px] tracking-tight">Cross-chain · Skip Go</span>
                <Tag>cross-chain</Tag>
                <Tag>skip go api</Tag>
              </div>
              <p className="font-mono text-[12px] leading-[1.9]" style={{ color: "color-mix(in srgb, currentColor 72%, transparent)" }}>
                Real cross-chain swaps routed via the Skip Go API across initiation-2, inertiation-13,
                echelon-1, and more. Live USD quotes update as you type. Each swap is broken into
                per-hop messages and signed in sequence — silently if autosign is active.
                elite-1 is not on Skip's registry — use the OP bridge instead.
              </p>
            </div>

            <Sub title="cross-chain — skip api flow" />
            <div className="docs-panel-inset mb-5">
              <div className="docs-flow mb-3">
                <FlowNode label="POST /fungible/route" active />
                <Arrow />
                <FlowNode label="live quote" />
                <Arrow />
                <FlowNode label="POST /fungible/msgs_direct" active />
                <Arrow />
                <FlowNode label="sign each hop" />
              </div>
              <div className="docs-flow">
                <FlowNode label="broadcast" active />
                <Arrow />
                <FlowNode label="poll /tx/status" />
                <Arrow />
                <FlowNode label="LCD fallback" />
                <Arrow />
                <FlowNode label="terminal state" active />
              </div>
            </div>

            <Sub title="cross-chain — api + polling config" />
            <div className="docs-panel-inset mb-5">
              <KV k="quote endpoint"  v="POST https://api.skip.build/v2/fungible/route" />
              <KV k="msgs endpoint"   v="POST https://api.skip.build/v2/fungible/msgs_direct" />
              <KV k="status endpoint" v="GET  https://api.skip.build/v2/tx/status?chain_id=&tx_hash=" />
              <KV k="poll interval"   v="2 000 ms" />
              <KV k="max polls"       v="90 × 2s = 3 min timeout" />
              <KV k="lcd fallback"    v="after 10 consecutive 404s → check tx on chain directly" />
              <KV k="slippage"        v="1% default · configurable" />
              <KV k="smart relay"     v="enabled — Skip handles IBC relaying" />
              <KV k="autosign"        v="MsgSend · MsgExecute · MsgTransfer per chain" />
              <KV k="source"          v="src/lib/skip-execute.ts · src/lib/skip-swap.ts" />
            </div>

            <Sub title="cross-chain — supported chain tokens" />
            <div className="docs-panel p-0 overflow-hidden mb-5">
              <table className="docs-table">
                <thead>
                  <tr>
                    <th>chain</th>
                    <th>symbol</th>
                    <th>denom</th>
                    <th>note</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { chain: "initiation-2", sym: "INIT", denom: "uinit",  note: "L1 hub" },
                    { chain: "initiation-2", sym: "USDC", denom: "uusdc",  note: "fake testnet" },
                    { chain: "initiation-2", sym: "ETH",  denom: "ueth",   note: "fake testnet" },
                    { chain: "initiation-2", sym: "TIA",  denom: "utia",   note: "fake testnet" },
                    { chain: "inertiation-13", sym: "INIT", denom: "l2/9a83…", note: "lending L2" },
                    { chain: "echelon-1",    sym: "INIT", denom: "uinit",  note: "money market L2" },
                    { chain: "elite-1",      sym: "ELT",  denom: "GAS",    note: "no DEX · bridge instead" },
                  ].map(({ chain, sym, denom, note }) => (
                    <tr key={chain + sym}>
                      <td>{chain}</td>
                      <td style={{ color: "currentColor" }}>{sym}</td>
                      <td style={{ color: "color-mix(in srgb, currentColor 50%, transparent)" }}>{denom}</td>
                      <td style={{ color: "color-mix(in srgb, currentColor 38%, transparent)" }}>{note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Sub title="cross-chain — message normalisation" />
            <Code label="skip-execute.ts">
{`// Skip returns snake_case JSON — InterwovenKit needs camelCase proto fields.
// normalizeSkipMsg() handles per-typeUrl transformations:

"/initia.move.v1.MsgExecute"
  → snakeToCamelDeep() + base64-decode args[] → Uint8Array

"/ibc.applications.transfer.v1.MsgTransfer"
  → timeoutHeight: { revisionNumber, revisionHeight } as strings (proto uint64)
  → timeoutTimestamp as string

"/opinit.ophost.v1.MsgInitiateTokenDeposit"
  → bridgeId: BigInt(bridgeId)   // proto uint64 — MUST be bigint, not string
  → data: new Uint8Array(0)      // empty bytes default`}
            </Code>

            <Note>
              elite-1 is a Minievm rollup — it uses <code>MsgCall</code> (EVM) not cosmos
              <code>MsgExecute</code> (MoveVM) for the local AMM. Cross-chain hops that land
              on elite-1 via Skip are not supported because elite-1 is not in Skip's asset registry.
            </Note>
          </section>

          {/* ════════════════════════════════════════════════
              05 — BRIDGE
          ════════════════════════════════════════════════ */}
          <section>
            <SectionAnchor id="bridge" />
            <SH index="05" title="bridge — op bridge L1 ↔ L2" />

            {/* Deposit */}
            <div className="docs-panel mb-5">
              <div className="flex items-center gap-3 mb-4">
                <span style={{ fontSize: "22px", opacity: 0.5 }}>↓</span>
                <span className="font-mono text-[15px] tracking-tight">Deposit · L1 → L2</span>
                <Tag>initiation-2 → elite-1</Tag>
              </div>
              <p className="font-mono text-[12px] leading-[1.9]" style={{ color: "color-mix(in srgb, currentColor 72%, transparent)" }}>
                Bridge INIT from initiation-2 (L1) into ELT on elite-1 (L2) via{" "}
                <code className="bg-foreground/8 px-1.5 py-0.5">MsgInitiateTokenDeposit</code>.
                The local opinitd executor detects the L1 event and finalizes the deposit on L2.
                ELT balance updates in ~30 seconds.
              </p>
            </div>

            <Sub title="deposit — message structure" />
            <Code label="op-bridge.ts">
{`// MsgInitiateTokenDeposit — sent on initiation-2 (L1)
{
  typeUrl: "/opinit.ophost.v1.MsgInitiateTokenDeposit",
  value: {
    sender: "init1…",          // L1 sender address (bech32)
    bridgeId: BigInt(1846),    // uint64 — MUST be BigInt, not string
    to: "0x4AA891…",           // L2 destination (hex address)
    amount: {
      denom: "uinit",
      amount: "1000000",       // micro units (1 INIT = 1_000_000 uinit)
    },
    data: new Uint8Array(),    // empty
  }
}`}
            </Code>

            <Sub title="deposit — config + flow" />
            <div className="docs-panel-inset mb-5">
              <KV k="bridge id"      v="1846 (VITE_OP_BRIDGE_ID)" />
              <KV k="source chain"   v="initiation-2 (VITE_BRIDGE_SRC_CHAIN_ID)" />
              <KV k="source denom"   v="uinit (VITE_BRIDGE_SRC_DENOM)" />
              <KV k="source dec"     v="6 (VITE_BRIDGE_SRC_DECIMALS)" />
              <KV k="destination"    v="elite-1" />
              <KV k="executor"       v="local opinitd v1.0.20 · localhost:3000" />
              <KV k="finality"       v="~30 seconds after L1 confirmation" />
              <KV k="source"         v="src/lib/op-bridge.ts · src/components/OpBridgePanel.tsx" />
            </div>

            <div className="docs-panel-inset mb-5">
              <div className="docs-flow">
                <FlowNode label="user signs L1 tx" active />
                <Arrow />
                <FlowNode label="MsgInitiateTokenDeposit" />
                <Arrow />
                <FlowNode label="opinitd executor" active />
                <Arrow />
                <FlowNode label="MsgFinalizeTokenDeposit on L2" />
                <Arrow />
                <FlowNode label="ELT minted" active />
              </div>
            </div>

            {/* Withdraw */}
            <div className="docs-panel mb-5" style={{ marginTop: "32px" }}>
              <div className="flex items-center gap-3 mb-4">
                <span style={{ fontSize: "22px", opacity: 0.5 }}>↑</span>
                <span className="font-mono text-[15px] tracking-tight">Withdraw · L2 → L1</span>
                <Tag>elite-1 → initiation-2</Tag>
              </div>
              <p className="font-mono text-[12px] leading-[1.9]" style={{ color: "color-mix(in srgb, currentColor 72%, transparent)" }}>
                Bridge ELT from elite-1 back to initiation-2 via{" "}
                <code className="bg-foreground/8 px-1.5 py-0.5">MsgInitiateTokenWithdrawal</code>
                on the opchild module. The L2 tx confirms in seconds. Funds arrive on L1 after the
                challenge period finalization (~1 hour on testnet). No Skip involved — direct opchild call.
              </p>
            </div>

            <Sub title="withdrawal — message structure" />
            <Code label="op-withdraw.ts">
{`// MsgInitiateTokenWithdrawal — sent on elite-1 (L2)
{
  typeUrl: "/opinit.opchild.v1.MsgInitiateTokenWithdrawal",
  value: {
    sender: "init1…",        // L2 sender address (bech32)
    to: "init1…",            // L1 recipient address (bech32)
    amount: {
      denom: "ELT",          // actual denom from cosmos bank balances query
      amount: "1000000000000000000",  // 18 decimals (1 ELT)
    },
  }
}
// Note: denom is fetched dynamically from /cosmos/bank/v1beta1/balances
// to avoid hardcoding the wrong denom string`}
            </Code>

            <Sub title="withdrawal — config + flow" />
            <div className="docs-panel-inset mb-5">
              <KV k="source chain"  v="elite-1 (L2)" />
              <KV k="dest chain"    v="initiation-2 (L1)" />
              <KV k="l2 finality"   v="seconds — next block" />
              <KV k="l1 finality"   v="~1 hour (finalization_period testnet)" />
              <KV k="status poll"   v="LCD fallback — Skip does not index L2 withdrawal txs" />
              <KV k="source"        v="src/lib/op-withdraw.ts · src/components/OpBridgePanel.tsx" />
            </div>

            <div className="docs-panel-inset mb-5">
              <div className="docs-flow">
                <FlowNode label="user signs L2 tx" active />
                <Arrow />
                <FlowNode label="MsgInitiateTokenWithdrawal" />
                <Arrow />
                <FlowNode label="L2 confirms ~2s" active />
                <Arrow />
                <FlowNode label="challenge period ~1h" />
                <Arrow />
                <FlowNode label="INIT on L1" active />
              </div>
            </div>

            <Sub title="op bridge panel — ui modes" />
            <div className="docs-panel-inset mb-5">
              <KV k="deposit tab"   v="initiation-2 → elite-1 · INIT → ELT" />
              <KV k="withdraw tab"  v="elite-1 → initiation-2 · ELT → INIT" />
              <KV k="op-bridge btn" v="uses OpBridgePanel component" />
              <KV k="interwoven btn" v="opens InterwovenKit bridge modal" />
              <KV k="balance refresh" v="auto after tx · manual ↻ refresh button" />
            </div>

            <Warn>
              // l2 → l1 withdrawals require the challenge period. funds are NOT immediately
              available on L1. the UI shows "~1h" as a guide — actual time depends on the
              finalization_period configured in the bridge executor config.
            </Warn>

            <Note>
              <code>bridgeId</code> must be passed as <code>BigInt</code> — the proto encoder
              treats it as uint64 and will overflow if given a string. This applies to both
              deposit and the executor config.{" "}
              <code>VITE_OP_BRIDGE_ID=1846</code> → <code>BigInt("1846")</code> in message builder.
            </Note>
          </section>

          {/* ════════════════════════════════════════════════
              06 — AI AGENT
          ════════════════════════════════════════════════ */}
          <section>
            <SectionAnchor id="ai" />
            <SH index="06" title="ai agent console" />

            <div className="docs-panel mb-5">
              <div className="flex items-center gap-3 mb-4">
                <span style={{ fontSize: "22px", opacity: 0.5 }}>▶</span>
                <span className="font-mono text-[15px] tracking-tight">ELITE Agent</span>
                <Tag>operator</Tag>
                <Tag>llm</Tag>
                <Tag>multi-provider</Tag>
              </div>
              <p className="font-mono text-[12px] leading-[1.9]" style={{ color: "color-mix(in srgb, currentColor 72%, transparent)" }}>
                Not a chatbot — an on-chain operator console. The agent reads live wallet balances,
                active swap context, and vault state, then returns risk audits, yield strategies,
                and signed-ready transaction drafts. Persona: terse sysadmin. Terminal mindset. No fluff.
              </p>
            </div>

            <Sub title="provider waterfall" />
            <div className="docs-panel p-0 overflow-hidden mb-5">
              <table className="docs-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>provider</th>
                    <th>model</th>
                    <th>free limit</th>
                    <th>role</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { n: "1", name: "Google Gemini", model: "gemini-1.5-flash",     limit: "1,500 / day",  role: "primary" },
                    { n: "2", name: "Groq",          model: "llama-3.1-8b-instant", limit: "14,400 / day", role: "fallback 1" },
                    { n: "3", name: "Bluesminds",    model: "gpt-4o-mini",          limit: "per credit",   role: "fallback 2" },
                  ].map(({ n, name, model, limit, role }) => (
                    <tr key={n}>
                      <td style={{ color: "color-mix(in srgb, currentColor 30%, transparent)" }}>{n}</td>
                      <td style={{ color: "currentColor" }}>{name}</td>
                      <td>{model}</td>
                      <td>{limit}</td>
                      <td><Tag>{role}</Tag></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Sub title="request flow" />
            <Code label="agent.ts">
{`request
  │
  ├─► [cache hit?] ──yes──► return cached · 0 api calls used
  │
  └─► gemini-1.5-flash
        │ ok ──► return + cache (5 min TTL)
        │ 429/err
        └─► groq llama-3.1-8b
              │ ok ──► return + cache
              │ 429/err
              └─► bluesminds gpt-4o-mini
                    │ ok ──► return + cache
                    └─► throw "all providers unavailable"`}
            </Code>

            <Sub title="setup — env vars" />
            <Code label=".env (server-only)">
{`# Primary — Google Gemini (AI Studio free tier)
GEMINI_API_KEYS=AIzaSy...key1,AIzaSy...key2

# Fallback 1 — Groq
GROQ_API_KEYS=gsk_...key1,gsk_...key2

# Fallback 2 — Bluesminds gateway
BLUESMINDS_API_KEYS=sk-...key1

# Multi-key = multiplied quota (round-robin rotation)
# 3 Gemini keys = 4,500 free req/day`}
            </Code>

            <Sub title="limits + cache" />
            <div className="docs-panel-inset mb-5">
              <KV k="rate limit"   v="20 messages / user / rolling hour" />
              <KV k="user key"     v="wallet address → username → 'anonymous'" />
              <KV k="cache TTL"    v="5 minutes per identical prompt" />
              <KV k="cache key"    v="last 3 messages + system prompt (80 chars)" />
              <KV k="cache size"   v="500 entries · LRU eviction" />
              <KV k="history sent" v="last 40 messages to LLM · unlimited in localStorage" />
            </div>

            <Sub title="context injected per request" />
            <div className="docs-panel-inset mb-5">
              <KV k="wallet addr"    v="connected init1… or EVM 0x… address" />
              <KV k="native balance" v="ELT wallet balance at call time" />
              <KV k="vault balance"  v="MiniBank deposited amount" />
              <KV k="swap context"   v="injected when swap panel is active" />
              <KV k="swap fields"    v="fromSym · toSym · amount · price impact · USD values" />
            </div>

            <Sub title="core files" />
            <div className="docs-panel-inset mb-5">
              <KV k="server fn"    v="src/server/agent.ts" />
              <KV k="full console" v="src/routes/ai.tsx" />
              <KV k="slide panel"  v="src/components/AIPanel.tsx" />
              <KV k="storage"      v="src/lib/agent-storage.ts · localStorage" />
            </div>
          </section>

          {/* ════════════════════════════════════════════════
              07 — PORTFOLIO
          ════════════════════════════════════════════════ */}
          <section>
            <SectionAnchor id="portfolio" />
            <SH index="07" title="portfolio — multi-chain balances" />

            <div className="docs-panel mb-5">
              <div className="flex items-center gap-3 mb-4">
                <span style={{ fontSize: "22px", opacity: 0.5 }}>◉</span>
                <span className="font-mono text-[15px] tracking-tight">Portfolio</span>
                <Tag>multi-chain</Tag>
                <Tag>live</Tag>
                <Tag>read-only</Tag>
              </div>
              <p className="font-mono text-[12px] leading-[1.9]" style={{ color: "color-mix(in srgb, currentColor 72%, transparent)" }}>
                Aggregated view across 8 Initia ecosystem chains — fetched in parallel every 30s.
                Each chain card is collapsible: collapsed shows name + balance; expanded shows denom,
                allocation bar, ERC-20 extras (elite-1 only), and decimals.
              </p>
            </div>

            <Sub title="chain registry" />
            <div className="docs-panel p-0 overflow-hidden mb-5">
              <table className="docs-table">
                <thead>
                  <tr>
                    <th>chain</th>
                    <th>chain id</th>
                    <th>symbol</th>
                    <th>type</th>
                    <th>extras</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { name: "Elite",   id: "elite-1",         sym: "ELT",   tag: "minievm", extras: "ETH · USDC · vault" },
                    { name: "Initia",  id: "initiation-2",    sym: "INIT",  tag: "l1",      extras: "—" },
                    { name: "Inertia", id: "inertiation-13",  sym: "INRT",  tag: "move",    extras: "—" },
                    { name: "Echelon", id: "echelon-1",       sym: "ECH",   tag: "wasm",    extras: "—" },
                    { name: "Minievm", id: "evm-1",           sym: "MIN",   tag: "evm",     extras: "—" },
                    { name: "Movevm",  id: "move-1",          sym: "MOVE",  tag: "move",    extras: "—" },
                    { name: "Wasm",    id: "wasm-1",          sym: "WASM",  tag: "wasm",    extras: "—" },
                    { name: "Strat",   id: "strat-testnet-1", sym: "STRAT", tag: "evm",     extras: "—" },
                  ].map(({ name, id, sym, tag, extras }) => (
                    <tr key={id}>
                      <td style={{ color: "currentColor" }}>{name}</td>
                      <td style={{ color: "color-mix(in srgb, currentColor 45%, transparent)", fontSize: "10px" }}>{id}</td>
                      <td>{sym}</td>
                      <td><Tag>{tag}</Tag></td>
                      <td style={{ color: "color-mix(in srgb, currentColor 40%, transparent)" }}>{extras}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Sub title="data sources" />
            <div className="docs-panel-inset mb-5">
              <KV k="cosmos chains"  v="GET /cosmos/bank/v1beta1/balances/{addr}/by_denom" />
              <KV k="elite-1 native" v="readNativeBalance() via JSON-RPC eth_getBalance" />
              <KV k="erc-20"         v="eth_call balanceOf() — ETH + USDC on elite-1" />
              <KV k="vault"          v="MiniBank contract read — inline on elite-1 card" />
              <KV k="native refresh" v="every 30s" />
              <KV k="erc-20 refresh" v="every 20s" />
              <KV k="fetch strategy" v="Promise.all — all chains in parallel" />
              <KV k="source"         v="src/lib/chain-balance.ts" />
            </div>

            <Sub title="sections" />
            <div className="docs-panel p-0 overflow-hidden mb-5">
              <table className="docs-table">
                <thead><tr><th>section</th><th>description</th></tr></thead>
                <tbody>
                  {[
                    { s: "03.A chain balances", d: "Responsive card grid (1–4 cols). Collapsible. Native balance + status dot per chain." },
                    { s: "03.B exposure",       d: "Bar chart. One bar per chain + ERC-20 token. Width ∝ share of total portfolio." },
                    { s: "03.C history",        d: "MiniBank deposit/withdraw events. Last 10k blocks. Links to block explorer." },
                    { s: "03.D bridge deposits", d: "OP bridge log from local executor. Requires VITE_EXECUTOR_URL. Optional." },
                  ].map(({ s, d }) => (
                    <tr key={s}><td style={{ whiteSpace: "nowrap" }}>{s}</td><td>{d}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Sub title="status dot legend" />
            <div className="docs-panel-inset mb-5">
              <KV k="● pulsing"   v="balance > 0 — active position on this chain" />
              <KV k="● dim"       v="balance = 0 — chain reachable, wallet empty" />
              <KV k="○ spinning"  v="loading — fetch in progress" />
            </div>
          </section>

          {/* ════════════════════════════════════════════════
              08 — FAUCET
          ════════════════════════════════════════════════ */}
          <section>
            <SectionAnchor id="faucet" />
            <SH index="08" title="faucet — testnet tokens" />

            <div className="docs-panel mb-5">
              <div className="flex items-center gap-3 mb-4">
                <span style={{ fontSize: "22px", opacity: 0.5 }}>▲</span>
                <span className="font-mono text-[15px] tracking-tight">Faucet</span>
                <Tag>testnet</Tag>
                <Tag>elite-1</Tag>
              </div>
              <p className="font-mono text-[12px] leading-[1.9]" style={{ color: "color-mix(in srgb, currentColor 72%, transparent)" }}>
                Claim testnet tokens on elite-1. Three tokens available: native ELT, mock ETH,
                and mock USDC. Each has a 60-second cooldown per claim type.
              </p>
            </div>

            <Sub title="token drip table" />
            <div className="docs-panel p-0 overflow-hidden mb-5">
              <table className="docs-table">
                <thead>
                  <tr>
                    <th>token</th>
                    <th>drip</th>
                    <th>type</th>
                    <th>mechanism</th>
                    <th>signing</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { sym: "ELT",  drip: "10",    kind: "native", how: "backend gas-station bank send", sign: "none" },
                    { sym: "ETH",  drip: "1.0",   kind: "erc-20", how: "faucet() on mock ERC-20 contract", sign: "wallet" },
                    { sym: "USDC", drip: "1,000", kind: "erc-20", how: "faucet() on mock ERC-20 contract", sign: "wallet" },
                  ].map(({ sym, drip, kind, how, sign }) => (
                    <tr key={sym}>
                      <td style={{ color: "currentColor" }}>{sym}</td>
                      <td>{drip}</td>
                      <td><Tag>{kind}</Tag></td>
                      <td>{how}</td>
                      <td style={{ color: "color-mix(in srgb, currentColor 45%, transparent)" }}>{sign}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Note>
              ELT is dispensed by a backend gas-station server at{" "}
              <code>VITE_FAUCET_SERVER_URL</code> (default: <code>localhost:3030</code>) — no
              wallet signature required. ETH and USDC call <code>faucet()</code> on their ERC-20
              contracts via <code>MsgCall</code> and do require wallet signing.
            </Note>
          </section>

          {/* Footer */}
          <div className="docs-panel-flat text-center mt-8">
            <div className="font-mono text-[9px] tracking-[0.3em] uppercase" style={{ color: "color-mix(in srgb, currentColor 22%, transparent)" }}>
              elite-1 · built on initia · powered by skip · autosign native · docs v2.0
            </div>
          </div>

        </main>
      </div>
    </div>
  );
}