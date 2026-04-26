import { createFileRoute } from '@tanstack/react-router'
import { PageHeader } from "../components/PageHeader";
import { SectionLabel } from "../components/Primitives";

export const Route = createFileRoute('/vault')({
  component: RouteComponent,
})

const FEATURES = [
  { id: "eth",      label: "vault.ETH",        desc: "deposit ETH · earn yield on elite-1" },
  { id: "usdc",     label: "vault.USDC",        desc: "deposit USDC · stable yield strategy" },
  { id: "yield",    label: "auto.compound",     desc: "yield compounds automatically over time" },
  { id: "points",   label: "points.boost",      desc: "earn pts for every asset held in vault" },
];

function RouteComponent() {
  return (
    <div className="space-y-12">
      <PageHeader
        module="module.02"
        title="/vault"
        bootLine="boot://vault — contract not yet deployed"
        description="// deposit ETH · USDC into the ELITE vault. earn yield. accumulate points. coming soon to elite-1."
        aside={
          <div className="panel p-5 md:translate-y-4 border-scan">
            <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">status</div>
            <div className="font-display text-5xl mt-2">locked</div>
            <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground mt-1">
              deployment pending
            </div>
            <div className="mt-4 flex items-center gap-2">
              <span className="inline-block w-2 h-2 bg-yellow-500 animate-pulse" />
              <span className="text-[10px] uppercase tracking-[0.3em] text-yellow-500">in development</span>
            </div>
          </div>
        }
      />

      <section>
        <div className="mb-4">
          <SectionLabel index="02.A" title="feature.preview" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {FEATURES.map((f) => (
            <div key={f.id} className="panel p-4 opacity-60 relative overflow-hidden">
              <div className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground">{f.label}</div>
              <div className="text-xs mt-2 font-mono">{f.desc}</div>
              <div className="absolute top-3 right-3 text-[8px] uppercase tracking-[0.2em] text-muted-foreground border border-foreground/20 px-1.5 py-0.5">
                soon
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel p-2">
        <div className="px-4 py-3">
          <SectionLabel index="02.B" title="console" />
        </div>
        <div className="px-4 py-8 font-mono text-xs text-muted-foreground space-y-1 min-h-[200px]">
          <div>{"> vault.boot()"}</div>
          <div>{"> scanning contracts on elite-1…"}</div>
          <div className="text-yellow-500">{"> err: vault contract not found"}</div>
          <div>{"> supported_assets = [ETH, USDC]"}</div>
          <div>{"> status           = PENDING_DEPLOYMENT"}</div>
          <div>{"> eta              = soon™"}</div>
          <div className="pt-4 text-foreground/40">{"// deposit · earn · hold — vault coming to elite-1"}</div>
          <div className="animate-blink mt-2">_</div>
        </div>
      </section>

      <section className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {[
          { label: "vault.ETH",   value: "—" },
          { label: "vault.USDC",  value: "—" },
          { label: "yield.apy",   value: "—" },
          { label: "your.share",  value: "—" },
        ].map((s) => (
          <div key={s.label} className="panel p-4 opacity-40">
            <div className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground">{s.label}</div>
            <div className="font-display text-2xl mt-1">{s.value}</div>
          </div>
        ))}
      </section>
    </div>
  );
}