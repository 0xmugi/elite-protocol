import { useEffect, useState } from "react";

const LINES = [
  "[boot] elite-os v0.1.3 // initia hackathon build",
  "[boot] mounting kernel modules: lend, swap, agent, portfolio",
  "[boot] uplink: interwoven-1 ............... [ ok ]",
  "[boot] oracle feed: pyth + twap ........... [ ok ]",
  "[boot] wallet bridge: interwovenkit ....... [ ok ]",
  "[boot] agent context: cold ................ [ ok ]",
  "[boot] handing off to userland ............ ▶",
];

const SEEN_KEY = "elite_boot_seen";

export function BootOverlay() {
  const [visible, setVisible] = useState(false);
  const [shown, setShown] = useState<number>(0);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (sessionStorage.getItem(SEEN_KEY)) return;
    setVisible(true);

    let i = 0;
    const id = setInterval(() => {
      i += 1;
      setShown(i);
      if (i >= LINES.length) {
        clearInterval(id);
        setTimeout(() => setFading(true), 400);
        setTimeout(() => {
          setVisible(false);
          sessionStorage.setItem(SEEN_KEY, "1");
        }, 1100);
      }
    }, 220);

    return () => clearInterval(id);
  }, []);

  if (!visible) return null;

  return (
    <div
      className={`fixed inset-0 z-[200] bg-background flex flex-col justify-center px-8 md:px-20 ${fading ? "boot-fade" : ""}`}
      aria-hidden="true"
    >
      <div className="absolute inset-0 pointer-events-none scanline-overlay" />
      <div className="text-[10px] uppercase tracking-[0.4em] text-muted-foreground mb-6">
        elite // cold boot
      </div>
      <pre className="font-mono text-xs md:text-sm leading-loose text-foreground max-w-3xl">
        {LINES.slice(0, shown).map((l) => (
          <div key={l} className="boot-line">
            {l}
          </div>
        ))}
        {shown < LINES.length && (
          <div className="text-muted-foreground">
            {LINES[shown]?.slice(0, Math.floor(((Date.now() / 40) % LINES[shown].length)))}
            <span className="animate-blink">_</span>
          </div>
        )}
      </pre>
      <div className="absolute bottom-6 left-8 md:left-20 text-[10px] uppercase tracking-[0.4em] text-muted-foreground">
        press any key to skip · auto-handoff in {Math.max(0, LINES.length - shown)}s
      </div>
      <SkipListener onSkip={() => {
        setFading(true);
        setTimeout(() => {
          setVisible(false);
          sessionStorage.setItem(SEEN_KEY, "1");
        }, 400);
      }} />
    </div>
  );
}

function SkipListener({ onSkip }: { onSkip: () => void }) {
  useEffect(() => {
    const h = () => onSkip();
    window.addEventListener("keydown", h);
    window.addEventListener("click", h);
    return () => {
      window.removeEventListener("keydown", h);
      window.removeEventListener("click", h);
    };
  }, [onSkip]);
  return null;
}
