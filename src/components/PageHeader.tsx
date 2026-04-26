import type { ReactNode } from "react";
import { ScrambleText, TypeLine } from "./Terminal";

/**
 * PageHeader — terminal-grade route header used by /lend, /swap, /portfolio, /ai.
 * Wraps the module label, scrambled title, and optional aside slot in a
 * staggered shutter-in + crt-boot entrance so every route feels like the home page.
 */
export function PageHeader({
  module,
  title,
  description,
  bootLine,
  aside,
}: {
  module: string;
  title: string;
  description?: string;
  bootLine?: string;
  aside?: ReactNode;
}) {
  return (
    <header className="grid grid-cols-12 gap-4 crt-boot">
      <div className={aside ? "col-span-12 md:col-span-8" : "col-span-12"}>
        {bootLine ? (
          <div className="text-[10px] uppercase tracking-[0.4em] text-muted-foreground mb-3 stg-item">
            <TypeLine text={bootLine} />
          </div>
        ) : null}
        <div className="text-[10px] uppercase tracking-[0.4em] text-muted-foreground stg-item">
          {module}
        </div>
        <h1 className="font-display text-6xl md:text-8xl mt-2 stg-item glitch-hover">
          <ScrambleText text={title} duration={900} />
        </h1>
        {description ? (
          <p className="text-sm text-muted-foreground mt-4 max-w-lg stg-item">{description}</p>
        ) : null}
      </div>
      {aside ? <div className="col-span-12 md:col-span-4 stg-item drift">{aside}</div> : null}
    </header>
  );
}
