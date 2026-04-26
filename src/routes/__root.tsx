import { Outlet, createRootRoute, HeadContent, Scripts, Link } from "@tanstack/react-router";
import appCss from "../styles.css?url";
import { AppShell } from "../components/AppShell";
import { WalletProvider } from "../components/WalletProvider";
import { BootOverlay } from "../components/BootOverlay";

function NotFoundComponent() {
  return (
    <AppShell>
      <div className="py-24">
        <div className="text-[10px] uppercase tracking-[0.4em] text-muted-foreground">err.404</div>
        <h1 className="font-display text-7xl md:text-9xl text-glitch mt-2">SEGFAULT</h1>
        <p className="mt-4 max-w-md text-sm text-muted-foreground">
          // route not found in compiled tree. the address you queried does not exist on this chain.
        </p>
        <Link to="/" className="inline-block mt-8 px-4 py-3 bg-foreground text-background text-[11px] uppercase tracking-[0.25em]">
          ← return to root
        </Link>
      </div>
    </AppShell>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "ELITE — underground DeFi terminal" },
      { name: "description", content: "Lend, borrow, swap and command an on-chain agent on Initia. Built for the Initia hackathon." },
      { name: "author", content: "ELITE" },
      { property: "og:title", content: "ELITE — underground DeFi terminal" },
      { property: "og:description", content: "Monochrome terminal-grade DeFi: lending, swap, AI agent." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head><HeadContent /></head>
      <body>{children}<Scripts /></body>
    </html>
  );
}

function RootComponent() {
  return (
    <WalletProvider>
      <BootOverlay />
      <AppShell><Outlet /></AppShell>
    </WalletProvider>
  );
}
