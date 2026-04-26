import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { StatTicker } from "./Terminal";
import { AIPanel } from "./AIPanel";
import { WalletMenu } from "./WalletMenu";
import { GrainOverlay } from "./GrainOverlay";
import { RouteTransition } from "./RouteTransition";

const NAV = [
  { to: "/",         label: "00 // ROOT" },
  { to: "/savings",  label: "01 // STAKE" },
  { to: "/vault",    label: "02 // VAULT" },
  { to: "/swap",     label: "03 // SWAP" },
  { to: "/portfolio",label: "04 // PORTFOLIO" },
  { to: "/ai",       label: "05 // AGENT" },
  { to: "/faucet",   label: "06 // FAUCET" },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const loc = useLocation();
  const [time, setTime] = useState("");
  const [aiOpen, setAiOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false); // <-- tambah ini

  useEffect(() => {
    const tick = () => {
      const d = new Date();
      setTime(
        `${d.getUTCHours().toString().padStart(2,"0")}:${d.getUTCMinutes().toString().padStart(2,"0")}:${d.getUTCSeconds().toString().padStart(2,"0")} UTC`
      );
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="relative min-h-screen">
      {/* Top bar */}
      <header className="sticky top-0 z-40 bg-background">
        <div className="flex items-center justify-between px-6 py-3">
          <Link to="/" className="flex items-center gap-3 group">
            <div className="size-7 bg-foreground text-background grid place-items-center text-xs font-bold">▣</div>
            <span className="font-display text-lg tracking-tight">
              ELI<span className="text-muted-foreground">/</span>TE
            </span>
            <span className="text-[10px] text-muted-foreground uppercase tracking-[0.25em] hidden md:inline">
              v0.1.3 — initia hack
            </span>
          </Link>

          {/* desktop nav tetap */}
          <nav className="hidden md:flex items-center">
            {NAV.map((n) => {
              const active = loc.pathname === n.to;
              return (
                <Link
                  key={n.to}
                  to={n.to}
                  preload="render"
                  className={`px-4 py-2 text-[11px] uppercase tracking-[0.25em] hover-invert ${active ? "bg-foreground text-background" : ""}`}
                >
                  {n.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-[10px] text-muted-foreground tracking-[0.25em]">{time}</span>

            {/* tombol hamburger mobile */}
            <button
              className="md:hidden text-[11px] uppercase tracking-[0.25em]"
              onClick={() => setNavOpen((v) => !v)}
            >
              MENU
            </button>

            <WalletMenu onOpenAgent={() => setAiOpen(true)} />
          </div>
        </div>

        <StatTicker
          items={[
            { label: "NET", value: import.meta.env.VITE_APPCHAIN_ID ?? "elite-1" },
            { label: "TOKEN", value: import.meta.env.VITE_NATIVE_SYMBOL ?? "GAS" },
            { label: "RPC", value: (import.meta.env.VITE_JSON_RPC_URL ?? "").replace(/^https?:\/\//, "") || "—" },
            { label: "MINIBANK", value: import.meta.env.VITE_MINIBANK_CONTRACT ? `${(import.meta.env.VITE_MINIBANK_CONTRACT as string).slice(0, 10)}…` : "unset" },
            { label: "AGENT", value: "online" },
          ]}
        />
      </header>

      {/* mobile nav jadi dropdown (bukan scroll lagi) */}
      {navOpen && (
        <nav className="md:hidden flex flex-col px-6 py-2 gap-1">
          {NAV.map((n) => {
            const active = loc.pathname === n.to;
            return (
              <Link
                key={n.to}
                to={n.to}
                preload="render"
                onClick={() => setNavOpen(false)}
                className={`px-3 py-2 text-[10px] uppercase tracking-[0.2em] ${
                  active ? "bg-foreground text-background" : "panel-flat"
                }`}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>
      )}

      <main className="relative z-10 px-6 py-8 md:py-12">
        <RouteTransition>{children}</RouteTransition>
      </main>

      <footer className="px-6 py-10 mt-16">
        <div className="ascii-divider text-[10px]">
          ─────────────────────────────────────────────────────────────────────────────────────────────────────
        </div>
        <div className="flex flex-wrap justify-between gap-4 mt-6 text-[10px] uppercase tracking-[0.25em] text-muted-foreground">
          <span>© elite — built for initia hackathon</span>
          <span>system: nominal · uplink: stable · agent: idle</span>
        </div>
      </footer>

      {aiOpen ? <AIPanel open={aiOpen} onClose={() => setAiOpen(false)} /> : null}
      <GrainOverlay opacity={0.05} fps={6} />
    </div>
  );
}