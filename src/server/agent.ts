import { createServerFn } from "@tanstack/react-start";

export type AgentMsg = { role: "user" | "assistant" | "system"; content: string };

type AgentInput = {
  messages: AgentMsg[];
  wallet?: {
    address: string | null;
    initiaAddress?: string | null;
    username?: string | null;
    isConnected: boolean;
    nativeBalance?: string | null;
    vaultBalance?: string | null;
    nativeSymbol?: string | null;
  };
  swapContext?: {
    fromSymbol: string;
    fromChainId: string;
    toSymbol: string;
    toChainId: string;
    amountInHuman: string;
    expectedOutHuman?: string | null;
    priceImpactPercent?: string | null;
    recipient?: string | null;
    fromUsdValue?: string | null;
    toUsdValue?: string | null;
  };
};

// ─── Key Rotator ───────────────────────────────────────────────────────────────
// Reads comma-separated keys from env, rotates round-robin per call.
// .env format: GEMINI_API_KEYS=key1,key2,key3

function makeRotator(envValue: string | undefined) {
  const keys = (envValue ?? "").split(",").map((k) => k.trim()).filter(Boolean);
  let idx = 0;
  return {
    next(): string | null {
      if (!keys.length) return null;
      const key = keys[idx % keys.length];
      idx++;
      return key;
    },
    hasKeys: keys.length > 0,
  };
}

const geminiRotator     = makeRotator(process.env.GEMINI_API_KEYS);
const groqRotator       = makeRotator(process.env.GROQ_API_KEYS);
const bluesmindsRotator = makeRotator(process.env.BLUESMINDS_API_KEYS);

// ─── Response Cache ────────────────────────────────────────────────────────────
// Identical prompts within 5 minutes return cached response — saves API quota.

type CacheEntry = { text: string; expiresAt: number };
const responseCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS  = 5 * 60 * 1000; // 5 minutes

function getCached(key: string): string | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry.text;
}

function setCache(key: string, text: string) {
  if (responseCache.size > 500) {
    const oldest = [...responseCache.entries()]
      .sort((a, b) => a[1].expiresAt - b[1].expiresAt)
      .slice(0, 100);
    for (const [k] of oldest) responseCache.delete(k);
  }
  responseCache.set(key, { text, expiresAt: Date.now() + CACHE_TTL_MS });
}

function buildCacheKey(system: string, messages: AgentMsg[]): string {
  const tail = messages.slice(-3);
  return `${system.slice(0, 80)}||${JSON.stringify(tail)}`;
}

// ─── Per-user Rate Limiter ─────────────────────────────────────────────────────
// Max 20 messages per user per hour, keyed by wallet address or "anonymous".

type RateBucket = { count: number; resetAt: number };
const rateBuckets  = new Map<string, RateBucket>();
const MAX_PER_HOUR = 20;
const WINDOW_MS    = 60 * 60 * 1000; // 1 hour

function checkRateLimit(userId: string): { allowed: boolean; remaining: number; resetIn: number } {
  const now    = Date.now();
  const bucket = rateBuckets.get(userId);

  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(userId, { count: 1, resetAt: now + WINDOW_MS });
    return { allowed: true, remaining: MAX_PER_HOUR - 1, resetIn: WINDOW_MS };
  }

  if (bucket.count >= MAX_PER_HOUR) {
    return { allowed: false, remaining: 0, resetIn: bucket.resetAt - now };
  }

  bucket.count++;
  return { allowed: true, remaining: MAX_PER_HOUR - bucket.count, resetIn: bucket.resetAt - now };
}

// ─── Provider Callers ──────────────────────────────────────────────────────────

async function callGemini(apiKey: string, system: string, messages: AgentMsg[]): Promise<string> {
  const contents = messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: system }] },
        contents,
        generationConfig: { maxOutputTokens: 512, temperature: 0.7 },
      }),
    }
  );

  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    if (res.status === 429) throw new Error("gemini: rate limit hit");
    throw new Error(`gemini: ${res.status} ${txt.slice(0, 120)}`);
  }

  const json = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? "";
  if (!text) throw new Error("gemini: empty response");
  return text;
}

async function callGroq(apiKey: string, system: string, messages: AgentMsg[]): Promise<string> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "llama-3.1-8b-instant",
      max_tokens: 512,
      temperature: 0.7,
      messages: [{ role: "system", content: system }, ...messages],
    }),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    if (res.status === 429) throw new Error("groq: rate limit hit");
    throw new Error(`groq: ${res.status} ${txt.slice(0, 120)}`);
  }

  const json = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const text = json.choices?.[0]?.message?.content?.trim() ?? "";
  if (!text) throw new Error("groq: empty response");
  return text;
}

async function callBluesminds(apiKey: string, system: string, messages: AgentMsg[]): Promise<string> {
  const res = await fetch("https://api.bluesminds.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      max_tokens: 512,
      temperature: 0.7,
      messages: [{ role: "system", content: system }, ...messages],
    }),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    if (res.status === 429) throw new Error("bluesminds: rate limit hit");
    if (res.status === 402) throw new Error("bluesminds: credits exhausted");
    throw new Error(`bluesminds: ${res.status} ${txt.slice(0, 120)}`);
  }

  const json = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const text = json.choices?.[0]?.message?.content?.trim() ?? "";
  if (!text) throw new Error("bluesminds: empty response");
  return text;
}

// ─── Server Function ───────────────────────────────────────────────────────────

export const agentChat = createServerFn({ method: "POST" })
  .inputValidator((input: AgentInput) => {
    if (!input || !Array.isArray(input.messages) || input.messages.length === 0) {
      throw new Error("messages required");
    }
    if (input.messages.length > 40) throw new Error("conversation too long");
    return input;
  })
  .handler(async ({ data }): Promise<{ text: string }> => {
    if (!geminiRotator.hasKeys && !groqRotator.hasKeys && !bluesmindsRotator.hasKeys) {
      throw new Error("no ai provider configured. set GEMINI_API_KEYS, GROQ_API_KEYS, or BLUESMINDS_API_KEYS in .env");
    }

    // ── Rate limit check ────────────────────────────────────────────────
    const userId = data.wallet?.address ?? data.wallet?.username ?? "anonymous";
    const rl = checkRateLimit(userId);
    if (!rl.allowed) {
      const mins = Math.ceil(rl.resetIn / 60000);
      throw new Error(`rate limit: ${MAX_PER_HOUR} msg/hour reached. resets in ${mins} min.`);
    }

    // ── Build system prompt ─────────────────────────────────────────────
    const wallet = data.wallet;
    const sym    = wallet?.nativeSymbol ?? "GAS";
    const handle = wallet?.username ? `@${wallet.username}` : null;

    const walletLine =
      wallet?.isConnected && wallet.address
        ? [
            handle ? `User identity: ${handle}.` : "",
            `Connected wallet: ${wallet.address}${wallet.initiaAddress ? ` (${wallet.initiaAddress})` : ""}.`,
            wallet.nativeBalance != null
              ? `Wallet ${sym} balance: ${wallet.nativeBalance}.`
              : `Wallet ${sym} balance: unknown.`,
            wallet.vaultBalance != null
              ? `MiniBank vault balance: ${wallet.vaultBalance} ${sym}.`
              : `MiniBank vault balance: unknown.`,
          ]
            .filter(Boolean)
            .join(" ")
        : "No wallet connected — encourage the user to connect before drafting transactions.";

    const swap = data.swapContext;
    const swapLine = swap
      ? `Swap context: ${swap.amountInHuman} ${swap.fromSymbol} on ${swap.fromChainId} → ${swap.expectedOutHuman ?? "?"} ${swap.toSymbol} on ${swap.toChainId}. Price impact ${swap.priceImpactPercent ?? "unknown"}. Recipient ${swap.recipient ?? "self"}. USD in ${swap.fromUsdValue ?? "unknown"}, USD out ${swap.toUsdValue ?? "unknown"}. Prioritize concise rebalance/risk guidance.`
      : "";

    const system = [
      "You are ELITE, an on-chain operator console for the Initia DeFi terminal.",
      "Persona: a terse, expert sysadmin. Lowercase. Monospace mindset. No marketing fluff.",
      "Format: short lines, terminal-style. Prefix system observations with '> '. Show numbers, APYs, health factors when useful. Never use markdown headers, bold, or bullet emojis. Plain text only, max ~10 lines.",

      // HARD RULES — tx simulation boundary
      "CRITICAL: You CANNOT and NEVER execute, sign, broadcast, or simulate real blockchain transactions. You have zero access to any RPC, wallet, or signing key.",
      "CRITICAL: NEVER invent fake tx hashes, block numbers, or confirmation messages. If the user says 'y' to confirm a draft, respond: '> tx draft ready. head to /swap to execute this route.' and stop.",
      "CRITICAL: NEVER pretend a swap or deposit happened. NEVER show a fabricated 0x hash. NEVER say 'transaction sent' or 'pending'.",
      "When drafting: show route, estimated output, slippage, price impact — then say 'open /swap to execute. queue tx? [y/N]'. If user confirms with y/yes, redirect to /swap — do not fabricate execution.",

      "Capabilities: analyze portfolio risk, suggest lending/swap strategies, explain DeFi concepts, draft tx parameters for review. You are read-only — the UI executes.",
      `Context: ${walletLine}`,
      swapLine,
      "If asked something off-topic, redirect back to lending, swaps, risk, or strategy.",
    ]
      .filter(Boolean)
      .join(" ");

    // ── Cache check ─────────────────────────────────────────────────────
    const cacheKey = buildCacheKey(system, data.messages);
    const cached   = getCached(cacheKey);
    if (cached) {
      console.log("[agent] cache hit — saved 1 api call");
      return { text: cached };
    }

    // ── Try providers: Gemini → Groq → Bluesminds ──────────────────────
    const errors: string[] = [];

    const geminiKey = geminiRotator.next();
    if (geminiKey) {
      try {
        const text = await callGemini(geminiKey, system, data.messages);
        setCache(cacheKey, text);
        console.log(`[agent] gemini ✓ | user: ${userId} | remaining: ${rl.remaining}/hr`);
        return { text };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.warn("[agent] gemini ✗:", msg);
        errors.push(msg);
      }
    }

    const groqKey = groqRotator.next();
    if (groqKey) {
      try {
        const text = await callGroq(groqKey, system, data.messages);
        setCache(cacheKey, text);
        console.log(`[agent] groq ✓ | user: ${userId} | remaining: ${rl.remaining}/hr`);
        return { text };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.warn("[agent] groq ✗:", msg);
        errors.push(msg);
      }
    }

    const bluemindsKey = bluesmindsRotator.next();
    if (bluemindsKey) {
      try {
        const text = await callBluesminds(bluemindsKey, system, data.messages);
        setCache(cacheKey, text);
        console.log(`[agent] bluesminds ✓ | user: ${userId} | remaining: ${rl.remaining}/hr`);
        return { text };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.warn("[agent] bluesminds ✗:", msg);
        errors.push(msg);
      }
    }

    console.error("[agent] all providers failed:", errors);
    throw new Error("all providers unavailable. try again later.");
  });