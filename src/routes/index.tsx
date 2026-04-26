import { createFileRoute, Link } from "@tanstack/react-router";
import { TypeLine, Glitch, ScrambleText } from "../components/Terminal";
import { BrutalButton, SectionLabel, KeyValue } from "../components/Primitives";
import { useWallet } from "../hooks/useWallet";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ELITE // root — DeFi terminal" },
      { name: "description", content: "Underground monochrome DeFi: lend, borrow, swap, and command an on-chain AI agent on Initia." },
      { property: "og:title", content: "ELITE // root" },
      { property: "og:description", content: "Lending + swap + AI agent. Terminal-grade DeFi." },
    ],
  }),
  component: Index,
});

function Index() {
  const { isConnected, short, connect } = useWallet();

  return (
    <div className="space-y-24">
      {/* HERO — asymmetric */}
      <section className="grid grid-cols-12 gap-4 md:gap-6 pt-4 crt-boot">
        <div className="col-span-12 md:col-span-8">
          <div className="text-[10px] uppercase tracking-[0.4em] text-muted-foreground mb-6">
            <TypeLine text="boot://elite — loading kernel modules [lend, swap, agent]" />
          </div>
          <h1 className="font-display text-[18vw] md:text-[10vw] leading-[0.85]">
            <span className="block shutter-in glitch-hover">
              <Glitch>UNDER</Glitch>
            </span>
            <span className="block shutter-in glitch-hover" style={{ animationDelay: "0.12s" }}>
              <span className="text-muted-foreground">/</span>GROUND
            </span>
            <span className="block shutter-in glitch-hover" style={{ animationDelay: "0.24s" }}>
              <Glitch>DEFI.</Glitch>
            </span>
          </h1>
          <p className="mt-8 max-w-xl text-sm text-muted-foreground leading-relaxed shutter-in" style={{ animationDelay: "0.4s" }}>
            // a monochrome terminal for on-chain credit. lend liquidity, borrow against it,
            swap across markets, and let the agent move when you sleep. no glass, no gradients,
            no marketing — just the command line.
          </p>

          <div className="flex flex-wrap gap-3 mt-10 shutter-in" style={{ animationDelay: "0.55s" }}>
            <Link to="/savings"><BrutalButton variant="invert">▶ enter savings</BrutalButton></Link>
            <Link to="/swap"><BrutalButton>↻ open swap</BrutalButton></Link>
            <Link to="/ai"><BrutalButton variant="ghost">› spawn agent</BrutalButton></Link>
          </div>
        </div>

        <aside className="col-span-12 md:col-span-4 md:mt-32 drift">
          <div className="panel border-scan p-5 scanline-overlay">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
              <span>session.status</span>
              <span className="flex items-center gap-2">
                <span className={`size-2 ${isConnected ? "bg-foreground pulse-dot" : "bg-muted-foreground/40"}`} />
                {isConnected ? "linked" : "idle"}
              </span>
            </div>
            <div className="mt-6 space-y-5">
              <div>
                <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">wallet</div>
                <div className="font-display text-2xl mt-1 break-all">
                  {isConnected ? short : "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">network</div>
                <div className="font-mono text-sm mt-1">
                  <ScrambleText text="elite-1" duration={900} loopEvery={6000} />
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">agent</div>
                <div className="font-mono text-sm mt-1">online · awaiting intent</div>
              </div>
              {!isConnected && (
                <BrutalButton variant="invert" onClick={connect} className="w-full justify-center mt-2">
                  ▶ connect wallet
                </BrutalButton>
              )}
            </div>
          </div>

          <div className="mt-4 panel-flat p-4 text-[10px] uppercase tracking-[0.25em] text-muted-foreground">
            uplink:{" "}
            <ScrambleText text="elite-1" duration={900} loopEvery={6000} className="text-foreground" />
            {" · "}agent: idle
          </div>
        </aside>
      </section>

      {/* MODULES — broken grid */}
      <section>
        <SectionLabel index="01" title="modules" sub="four primitives, one terminal" />
        <div className="grid grid-cols-12 gap-4">
          <Link to="/savings" className="col-span-12 md:col-span-7 panel p-6 md:p-10 md:-rotate-[0.4deg] stg-item glitch-hover hover-invert">
            <div className="flex items-baseline justify-between">
              <h3 className="font-display text-3xl">
                <ScrambleText text="/savings" duration={700} />
              </h3>
              <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">module.01</span>
            </div>
            <p className="mt-4 text-sm text-muted-foreground max-w-md">
              deposit native GAS into the on-chain MiniBank vault. withdraw on demand. balance verifiable via raw eth_call.
            </p>
            <div className="mt-8 grid grid-cols-3 gap-4">
              <KeyValue k="contract" v="minibank" />
              <KeyValue k="custody" v="self" />
              <KeyValue k="settlement" v="instant" />
            </div>
          </Link>

          <Link to="/swap" className="col-span-12 md:col-span-5 panel-flat p-6 md:translate-y-6 stg-item glitch-hover hover-invert">
            <div className="flex items-baseline justify-between">
              <h3 className="font-display text-3xl">
                <ScrambleText text="/swap" duration={700} />
              </h3>
              <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">module.02</span>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">
              route across pools. minimal slippage. quoted before you sign.
            </p>
            <div className="mt-6 font-mono text-xs text-muted-foreground">
              {"> aggregator: initswap-v2"}<br />
              {"> oracle: pyth + twap"}
            </div>
          </Link>

          <Link to="/portfolio" className="col-span-12 md:col-span-5 panel-flat p-6 md:-translate-y-2 stg-item glitch-hover hover-invert">
            <div className="flex items-baseline justify-between">
              <h3 className="font-display text-3xl">
                <ScrambleText text="/portfolio" duration={700} />
              </h3>
              <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">module.03</span>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">
              every position, every payment, every risk vector. no dashboards, just data.
            </p>
          </Link>

          <Link to="/ai" className="col-span-12 md:col-span-7 panel p-6 md:p-10 md:rotate-[0.3deg] scanline-overlay stg-item glitch-hover hover-invert">
            <div className="flex items-baseline justify-between">
              <h3 className="font-display text-3xl">
                <ScrambleText text="/agent" duration={700} />
              </h3>
              <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">module.04</span>
            </div>
            <p className="mt-4 text-sm text-muted-foreground max-w-md">
              not a chatbot. an operator. parses your portfolio, audits risk, drafts strategies,
              queues transactions. you confirm. it executes.
            </p>
            <pre className="mt-6 text-[11px] leading-relaxed text-muted-foreground overflow-x-auto">
{`agent@init$ analyze --target=health_factor
> reading wallet context...
> drafting recommendation...
> queue tx? [y/N]`}<span className="animate-blink">_</span>
            </pre>
          </Link>
        </div>
      </section>

      {/* HOW IT WORKS — terminal log */}
      <section>
        <SectionLabel index="02" title="trace" sub="what happens when you press enter" />
        <div className="panel-inset p-6 font-mono text-xs leading-loose">
          {[
            { t: "[step.01]", l: "wallet.connect() → user signs" },
            { t: "[step.02]", l: "markets.fetch() → isolated pools indexed" },
            { t: "[step.03]", l: "agent.context.build() → portfolio + intent" },
            { t: "[step.04]", l: 'user.intent = "deposit, swap, or borrow"' },
            { t: "[step.05]", l: "agent.simulate() → projected APY + HF" },
          ].map((row, i) => (
            <div key={i} className="stg-item">
              <span className="text-muted-foreground">{row.t}</span>{" "}
              <ScrambleText text={row.l} duration={500 + i * 80} />
            </div>
          ))}
          <div className="stg-item">
            <span className="text-muted-foreground">[step.06]</span>{" "}
            tx.queue() → awaiting signature<span className="animate-blink">_</span>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="grid grid-cols-12 gap-4">
        <div className="col-span-12 md:col-span-8 panel p-10 border-scan">
          <div className="text-[10px] uppercase tracking-[0.4em] text-muted-foreground">end.of.transmission</div>
          <h2 className="font-display text-5xl md:text-7xl mt-3 glitch-hover">
            stop reading.<br />start <Glitch>executing.</Glitch>
          </h2>
          <div className="flex gap-3 mt-8">
            <Link to="/savings"><BrutalButton variant="invert">▶ launch terminal</BrutalButton></Link>
            <Link to="/portfolio"><BrutalButton>view portfolio</BrutalButton></Link>
          </div>
        </div>
        <div className="col-span-12 md:col-span-4 panel-flat p-6">
          <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">build_info</div>
          <pre className="mt-4 text-[11px] leading-relaxed">
{`net      = elite-1
build    = 0.1.4
license  = MIT
audit    = self-reviewed`}
          </pre>
        </div>
      </section>
    </div>
  );
}
