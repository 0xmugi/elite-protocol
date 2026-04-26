import { useState, useRef, useEffect } from "react";
import { SWAP_CHAINS, type ChainOption } from "../lib/skip-swap";

type Props = {
  value: ChainOption;
  onChange: (next: ChainOption) => void;
  label: string;
  /** composite "chainId:denom" to hide (avoid identical asset on both sides) */
  exclude?: string;
};

/**
 * Compact dropdown listing every supported swap chain with its native
 * token. Brutalist-styled to match the rest of the terminal UI.
 */
export function ChainTokenSelector({ value, onChange, label, exclude }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onClick);
    return () => window.removeEventListener("mousedown", onClick);
  }, [open]);

  const options = SWAP_CHAINS.filter((c) => `${c.chainId}:${c.denom}` !== exclude);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="panel-flat px-3 py-2 text-left w-full hover-invert transition-colors"
        type="button"
      >
        <div className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground">
          {label}
        </div>
        <div className="flex items-center justify-between gap-2 mt-1">
          <div className="flex items-center gap-2 min-w-0">
            {value.logo && (
              <img
                src={value.logo}
                alt=""
                className="size-5 rounded-full bg-foreground/5 shrink-0"
                onError={(e) => ((e.currentTarget.style.display = "none"))}
              />
            )}
            <span className="text-xs uppercase tracking-[0.2em] font-bold truncate">
              {value.symbol}
            </span>
          </div>
          <span className="text-[10px] text-muted-foreground truncate">
            {value.chainId} ▾
          </span>
        </div>
      </button>

      {open && (
        <div className="absolute z-30 mt-1 w-72 max-w-[80vw] bg-background border border-foreground shadow-brutal-lg max-h-72 overflow-y-auto">
          {options.map((opt) => {
            const active = opt.chainId === value.chainId && opt.denom === value.denom;
            return (
              <button
                key={`${opt.chainId}:${opt.denom}`}
                onClick={() => {
                  onChange(opt);
                  setOpen(false);
                }}
                type="button"
                className={`w-full text-left px-3 py-2 border-b border-foreground/10 last:border-b-0 ${
                  active ? "bg-foreground text-background" : "hover:bg-foreground/10"
                }`}
              >
                <div className="flex items-center gap-2">
                  {opt.logo && (
                    <img
                      src={opt.logo}
                      alt=""
                      className="size-5 rounded-full bg-foreground/5 shrink-0"
                      onError={(e) => ((e.currentTarget.style.display = "none"))}
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-xs uppercase tracking-[0.2em] font-bold">
                        {opt.symbol}
                      </span>
                      <span className="text-[10px] opacity-70">{opt.chainId}</span>
                    </div>
                    <div className="text-[10px] mt-0.5 opacity-70 truncate">
                      {opt.name}
                      {opt.hint && ` · ${opt.hint}`}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
