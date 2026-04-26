import { ReactNode } from "react";

export function SectionLabel({ index, title, sub }: { index: string; title: string; sub?: string }) {
  return (
    <div className="flex items-baseline gap-4 mb-6">
      <span className="text-[10px] uppercase tracking-[0.4em] text-muted-foreground">{index}</span>
      <h2 className="font-display text-3xl md:text-5xl">{title}</h2>
      {sub && <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground hidden md:inline">// {sub}</span>}
    </div>
  );
}

export function KeyValue({ k, v, big = false }: { k: string; v: ReactNode; big?: boolean }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">{k}</div>
      <div className={big ? "font-display text-3xl mt-1" : "text-base mt-1"}>{v}</div>
    </div>
  );
}

export function BrutalButton({
  children,
  variant = "default",
  className = "",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "default" | "invert" | "ghost" }) {
  const base = "inline-flex items-center gap-2 px-4 py-3 text-[11px] uppercase tracking-[0.25em] select-none";
  const styles = {
    default: "panel-flat hover-invert",
    invert: "bg-foreground text-background hover:opacity-90",
    ghost: "hover:bg-foreground hover:text-background",
  } as const;
  return <button {...rest} className={`${base} ${styles[variant]} ${className}`}>{children}</button>;
}
