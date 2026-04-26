import { useEffect, useRef, useState } from "react";
import { agentChat, type AgentMsg } from "../server/agent";
import { useWallet } from "../hooks/useWallet";
import { useBalances } from "../hooks/useBalances";
import { NATIVE_SYMBOL } from "../lib/minibank";
import { loadChat, saveChat, clearChat, type StoredMsg } from "../lib/agent-storage";

type Msg = StoredMsg;

const STORAGE_KEY = "elite.agent.panel.v1";
const INITIAL: Msg[] = [
  { role: "sys", text: "agent online. context: elite-1." },
  { role: "agent", text: "i can suggest lending strategies, audit risk, or queue swaps. what do you want to do?" },
];

const SUGGESTIONS = [
  "analyze my health factor",
  "best APY for stablecoins",
  "swap 100 INIT → USDC",
  "rebalance portfolio risk",
];

/** Reveal `full` into the last agent message char-by-char for a terminal feel. */
function useTypewriter(setMsgs: React.Dispatch<React.SetStateAction<Msg[]>>) {
  const rafRef = useRef<number | null>(null);
  return (full: string) => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setMsgs((m) => [...m, { role: "agent", text: "" }]);
    const start = performance.now();
    const totalMs = Math.min(2200, 18 * full.length);
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / totalMs);
      const cut = Math.floor(full.length * t);
      setMsgs((m) => {
        const last = m[m.length - 1];
        if (!last || last.role !== "agent") return m;
        const next = m.slice(0, -1);
        return [...next, { role: "agent", text: full.slice(0, cut) }];
      });
      if (t < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };
}

export function AIPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { address, initiaAddress, username, isConnected } = useWallet();
  const { native, vault } = useBalances();
  const [msgs, setMsgs] = useState<Msg[]>(INITIAL);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const reveal = useTypewriter(setMsgs);

  // Hydrate from localStorage once mounted (SSR-safe).
  useEffect(() => {
    setMsgs(loadChat(STORAGE_KEY, INITIAL));
  }, []);

  // Persist on every change.
  useEffect(() => {
    saveChat(STORAGE_KEY, msgs);
  }, [msgs]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "auto" });
  }, [msgs, open]);

  const abort = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setMsgs((m) => [...m, { role: "sys", text: "aborted by user." }]);
  };

  const clear = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    clearChat(STORAGE_KEY);
    setMsgs(INITIAL);
  };

  const send = async (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || busy) return;
    setMsgs((m) => [...m, { role: "user", text }]);
    setInput("");
    setBusy(true);

    const history: AgentMsg[] = msgs
      .filter((m) => m.role !== "sys")
      .map((m) => ({ role: m.role === "agent" ? "assistant" : "user", content: m.text }));
    history.push({ role: "user", content: text });

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const { text: reply } = await agentChat({
        data: {
          messages: history,
          wallet: {
            address,
            initiaAddress,
            username,
            isConnected,
            nativeBalance: native,
            vaultBalance: vault,
            nativeSymbol: NATIVE_SYMBOL,
          },
        },
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      reveal(reply);
    } catch (e) {
      if (ctrl.signal.aborted) return; // user-cancelled, message already shown
      const errMsg = e instanceof Error ? e.message : "unknown error";
      setMsgs((m) => [...m, { role: "sys", text: `err: ${errMsg}` }]);
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <aside className="fixed top-0 right-0 z-50 h-screen w-full sm:w-[420px] bg-background shadow-brutal-lg animate-boot flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 bg-foreground text-background">
        <div className="flex items-center gap-2">
          <span className="size-2 bg-background animate-blink" />
          <span className="text-[11px] uppercase tracking-[0.3em] font-bold">agent // tty0</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={clear}
            className="text-[10px] uppercase tracking-[0.2em] px-2 py-1 hover:bg-background hover:text-foreground"
            title="wipe stored conversation"
          >
            clear
          </button>
          <button onClick={onClose} className="text-xs px-2 hover:bg-background hover:text-foreground">[ × ]</button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 scanline-overlay">
        {msgs.map((m, i) => (
          <div key={i} className="text-xs leading-relaxed font-mono">
            <span className="text-muted-foreground mr-2">
              {m.role === "user" ? "user@you$" : m.role === "agent" ? "agent@init$" : "sys$"}
            </span>
            <span>{m.text}</span>
          </div>
        ))}
        {busy && (
          <div className="text-xs font-mono">
            <span className="text-muted-foreground mr-2">agent@init$</span>
            <span className="inline-flex gap-1">
              <span className="animate-blink">▊</span>
              <span className="animate-blink" style={{ animationDelay: "0.2s" }}>▊</span>
              <span className="animate-blink" style={{ animationDelay: "0.4s" }}>▊</span>
            </span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="px-4 py-2 flex flex-wrap gap-1">
        {SUGGESTIONS.map((s) => (
          <button key={s} onClick={() => send(s)} disabled={busy} className="text-[10px] uppercase tracking-[0.15em] px-2 py-1 panel-flat hover-invert disabled:opacity-50">
            › {s}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); send(); }}
        className="flex items-center gap-2 p-3 bg-secondary"
      >
        <span className="text-xs text-muted-foreground">$</span>
        <input
          autoFocus
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={busy}
          placeholder="type command or query…"
          className="flex-1 bg-transparent outline-none text-xs placeholder:text-muted-foreground/60 disabled:opacity-50"
        />
        {busy ? (
          <button
            type="button"
            onClick={abort}
            className="text-[10px] uppercase tracking-[0.2em] bg-background text-foreground border border-foreground px-2 py-1"
          >
            ■ abort
          </button>
        ) : (
          <button className="text-[10px] uppercase tracking-[0.2em] bg-foreground text-background px-2 py-1">
            exec ⏎
          </button>
        )}
      </form>
    </aside>
  );
}
