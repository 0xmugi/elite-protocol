import { useEffect, useRef, useState } from "react";

export function TypeLine({ text, speed = 24, className = "" }: { text: string; speed?: number; className?: string }) {
  const [out, setOut] = useState("");
  useEffect(() => {
    let i = 0;
    const id = setInterval(() => {
      i++;
      setOut(text.slice(0, i));
      if (i >= text.length) clearInterval(id);
    }, speed);
    return () => clearInterval(id);
  }, [text, speed]);
  return <span className={className}>{out}<span className="animate-blink">_</span></span>;
}

export function Glitch({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <span className={`text-glitch inline-block ${className}`}>{children}</span>;
}

/**
 * ScrambleText — renders a string by first cycling random glyphs at each
 * character position then settling into the real character. Feels like a
 * decoder / hash-cracker. Driven by rAF — pauses on `prefers-reduced-motion`.
 */
const SCRAMBLE_CHARS = "!<>-_\\/[]{}—=+*^?#________01ABCDEF$%&";

export function ScrambleText({
  text,
  duration = 1100,
  className = "",
  loopEvery,
}: {
  text: string;
  duration?: number;
  className?: string;
  /** if set, replays the scramble every N ms */
  loopEvery?: number;
}) {
  const [out, setOut] = useState(text);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mql.matches) {
      setOut(text);
      return;
    }

    const run = () => {
      const start = performance.now();
      const len = text.length;
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        let s = "";
        for (let i = 0; i < len; i++) {
          const reveal = i / len;
          if (t > reveal + 0.15) {
            s += text[i];
          } else if (text[i] === " ") {
            s += " ";
          } else {
            s += SCRAMBLE_CHARS[Math.floor(Math.random() * SCRAMBLE_CHARS.length)];
          }
        }
        setOut(s);
        if (t < 1) rafRef.current = requestAnimationFrame(tick);
        else setOut(text);
      };
      rafRef.current = requestAnimationFrame(tick);
    };

    run();
    let intervalId: ReturnType<typeof setInterval> | null = null;
    if (loopEvery) intervalId = setInterval(run, loopEvery);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (intervalId) clearInterval(intervalId);
    };
  }, [text, duration, loopEvery]);

  return <span className={className}>{out}</span>;
}

export function StatTicker({ items }: { items: { label: string; value: string }[] }) {
  const doubled = [...items, ...items];
  return (
    <div className="overflow-hidden panel-inset py-2">
      <div className="flex gap-12 animate-marquee whitespace-nowrap">
        {doubled.map((it, i) => (
          <span key={i} className="text-xs uppercase tracking-[0.25em]">
            <span className="text-muted-foreground">{it.label}</span>{" "}
            <span className="font-bold">{it.value}</span>
            <span className="text-muted-foreground ml-12">//</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * AsciiBar — renders an ascii progress bar, optionally animated from 0 → value
 * on mount so the user feels the reading "fill in" like a system probe.
 */
export function AsciiBar({
  value,
  max = 100,
  animate = true,
  duration = 900,
}: {
  value: number;
  max?: number;
  animate?: boolean;
  duration?: number;
}) {
  const [v, setV] = useState(animate ? 0 : value);

  useEffect(() => {
    if (!animate) {
      setV(value);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // ease-out cubic
      const eased = 1 - Math.pow(1 - t, 3);
      setV(value * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, animate, duration]);

  const pct = Math.min(1, v / max);
  const cells = 24;
  const filled = Math.round(pct * cells);
  return (
    <div className="font-mono text-xs tracking-tighter">
      <span>[</span>
      {Array.from({ length: cells }).map((_, i) => (
        <span key={i} className={i < filled ? "" : "text-muted-foreground/30"}>
          {i < filled ? "█" : "░"}
        </span>
      ))}
      <span>] {Math.round(pct * 100)}%</span>
    </div>
  );
}

/**
 * LiveCounter — animates a number from 0 → target using rAF. Used to make
 * static metrics feel like live telemetry on first paint.
 */
export function LiveCounter({
  value,
  duration = 1400,
  prefix = "",
  suffix = "",
  format = (n: number) => n.toLocaleString("en-US"),
  className = "",
}: {
  value: number;
  duration?: number;
  prefix?: string;
  suffix?: string;
  format?: (n: number) => string;
  className?: string;
}) {
  const [n, setN] = useState(0);

  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setN(value * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return <span className={className}>{prefix}{format(Math.round(n))}{suffix}</span>;
}
