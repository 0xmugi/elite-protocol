#!/usr/bin/env node
// faucet-server.mjs — native ELT faucet backend
// Run: node faucet-server.mjs

import { createServer } from "node:http";
import { exec } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

// ─── Config ──────────────────────────────────────────────────────────────────
const PORT         = process.env.FAUCET_PORT     ?? 3030;
const KEY_NAME     = process.env.FAUCET_KEY      ?? "gas-station";
const KEYRING      = process.env.FAUCET_KEYRING  ?? "test";
const CHAIN_ID     = process.env.FAUCET_CHAIN_ID ?? "elite-1";
const DENOM        = process.env.FAUCET_DENOM    ?? "ELT";
const NODE_URL     = process.env.FAUCET_NODE     ?? "tcp://localhost:26657";
const MINITIAD_BIN = process.env.MINITIAD_BIN    ?? "minitiad";
const COOLDOWN_MS  = Number(process.env.FAUCET_COOLDOWN_MS ?? 60_000);

// ELT has 18 decimals — 10 ELT = 10 * 10^18 = "10000000000000000000"
const DRIP_WHOLE  = process.env.FAUCET_DRIP_WHOLE ?? "10";
const DRIP_AMOUNT = process.env.FAUCET_DRIP_AMOUNT
  ?? (BigInt(DRIP_WHOLE) * BigInt(10 ** 18)).toString();

// ─── Rate limit store (in-memory) ────────────────────────────────────────────
/** @type {Map<string, number>} address -> last claim timestamp */
const lastClaim = new Map();

// ─── CORS headers ─────────────────────────────────────────────────────────────
const CORS = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json", ...CORS });
  res.end(JSON.stringify(body));
}

function isValidInitAddress(addr) {
  return typeof addr === "string" && /^init1[a-z0-9]{38,}$/.test(addr);
}

// ─── Send ELT via minitiad ───────────────────────────────────────────────────
async function sendELT(toAddress) {
  const amount = `${DRIP_AMOUNT}${DENOM}`;
  const cmd = [
    MINITIAD_BIN, "tx", "bank", "send",
    KEY_NAME, toAddress, amount,
    "--keyring-backend", KEYRING,
    "--chain-id", CHAIN_ID,
    "--node", NODE_URL,
    "--gas", "auto",
    "--gas-adjustment", "1.4",
    "--yes",
    "--output", "json",
  ].join(" ");

  console.log(`[faucet] exec: ${cmd}`);
  const { stdout, stderr } = await execAsync(cmd, { timeout: 30_000 });
  // gas estimate prints to stderr — not an error
  if (stderr) console.log(`[faucet] stderr: ${stderr.trim()}`);

  let result;
  try {
    result = JSON.parse(stdout);
  } catch {
    throw new Error(`failed to parse output: ${stdout.slice(0, 200)}`);
  }

  if (result.code !== 0) {
    throw new Error(`tx failed (code ${result.code}): ${result.raw_log ?? JSON.stringify(result.logs)}`);
  }
  return result.txhash;
}

// ─── HTTP server ─────────────────────────────────────────────────────────────
const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (req.method === "OPTIONS") {
    res.writeHead(204, CORS);
    res.end();
    return;
  }

  // GET /status — health check
  if (req.method === "GET" && url.pathname === "/status") {
    return json(res, 200, {
      ok: true,
      chain: CHAIN_ID,
      denom: DENOM,
      drip_human: `${DRIP_WHOLE} ${DENOM}`,
      drip_raw: DRIP_AMOUNT,
      cooldown_ms: COOLDOWN_MS,
    });
  }

  // POST /faucet/native — claim ELT
  if (req.method === "POST" && url.pathname === "/faucet/native") {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
      let parsed;
      try { parsed = JSON.parse(body); }
      catch { return json(res, 400, { ok: false, error: "invalid JSON" }); }

      const { address } = parsed;
      if (!address || !isValidInitAddress(address)) {
        return json(res, 400, { ok: false, error: "invalid address — must be init1... bech32" });
      }

      const last       = lastClaim.get(address) ?? 0;
      const elapsed    = Date.now() - last;
      if (elapsed < COOLDOWN_MS) {
        const remaining_ms = COOLDOWN_MS - elapsed;
        return json(res, 429, {
          ok: false,
          error: `cooldown: ${Math.ceil(remaining_ms / 1000)}s remaining`,
          remaining_ms,
        });
      }

      try {
        console.log(`[faucet] claim ${DRIP_WHOLE} ${DENOM} → ${address}`);
        const txhash = await sendELT(address);
        lastClaim.set(address, Date.now());
        console.log(`[faucet] ok txhash=${txhash}`);
        return json(res, 200, {
          ok: true,
          txhash,
          amount_human: `${DRIP_WHOLE} ${DENOM}`,
          address,
        });
      } catch (e) {
        console.error(`[faucet] err: ${e.message}`);
        return json(res, 500, { ok: false, error: e.message });
      }
    });
    return;
  }

  json(res, 404, { ok: false, error: "not found" });
});

server.listen(PORT, () => {
  console.log(`[faucet] running on http://localhost:${PORT}`);
  console.log(`[faucet] chain=${CHAIN_ID} key=${KEY_NAME}`);
  console.log(`[faucet] drip=${DRIP_WHOLE} ${DENOM} (raw: ${DRIP_AMOUNT}${DENOM})`);
  console.log(`[faucet] cooldown=${COOLDOWN_MS}ms`);
});
