/**
 * A minimal Esplora-compatible read-only HTTP shim over a regtest litecoind.
 *
 * Why it exists: slip talks to Esplora (`GET /address/:addr`) and nothing else, and no public
 * Esplora serves Litecoin regtest. This serves the four endpoints the task names — address,
 * address UTXOs, transaction, tip height — computed from JSON-RPC over the node's cookie, so the
 * browser sees the same JSON shape litecoinspace.org returns.
 *
 * It is READ-ONLY: only getblockcount / getblockhash / getblock / getrawtransaction /
 * getrawmempool / getblockheader are called. It never builds, signs or broadcasts.
 *
 * Differences from scripts/regtest/esplora-shim.mjs (Bitcoin):
 *   - Litecoin Core 0.21 reports `scriptPubKey.addresses: [addr]` rather than a single
 *     `scriptPubKey.address`, so address extraction reads both shapes.
 *   - Amounts are litoshis, not satoshis; the JSON shape is identical (Esplora is unit-agnostic).
 *   - There is no `getblock` verbosity 3 difference to worry about: Litecoin 0.21 tops out at 2.
 *
 * Usage:
 *   node scripts/regtest-ltc/litecoin-esplora-shim.mjs    # port 3013, datadir scripts/regtest-ltc/.run/datadir
 *   ESPLORA_PORT=3013 LITECOIN_DATADIR=/path ESPLORA_RPC_PORT=19453 node scripts/regtest-ltc/litecoin-esplora-shim.mjs
 */

import { createServer } from 'node:http';
import { makeRpc, waitForRpc, DEFAULT_DATADIR, DEFAULT_RPC_PORT } from './lib.mjs';

const PORT = Number(process.env.ESPLORA_PORT ?? 3013);
const DATADIR = process.env.LITECOIN_DATADIR ?? DEFAULT_DATADIR;
const RPC_PORT = Number(process.env.ESPLORA_RPC_PORT ?? DEFAULT_RPC_PORT);

const rpc = makeRpc({ datadir: DATADIR, rpcPort: RPC_PORT });

const ATOMS = 100_000_000;
const atoms = (ltc) => BigInt(Math.round(Number(ltc) * ATOMS));

/** Blocks, parsed once, keyed by height. Regtest chains are tiny; this is a fixture, not a service. */
const blocks = new Map(); // height -> { hash, time, txs: [{ txid, vins: [{txid,vout}], vouts: [{ n, value, address }] }] }
const txOutputs = new Map(); // txid -> [{ n, value, address }]

/**
 * Litecoin Core 0.21 shapes, in order of preference:
 *   scriptPubKey.address            — Core 22+ / some builds
 *   scriptPubKey.addresses[0]       — Core 0.21 (what litecoind 0.21.5.8 actually returns)
 *   scriptPubKey.desc "addr(...)"   — descriptor-shaped output
 *   scriptPubKey.desc "pkh(KEY)"    — a bare-key descriptor with no address field
 */
function addressOf(scriptPubKey) {
  if (!scriptPubKey) return null;
  if (scriptPubKey.address) return scriptPubKey.address;
  if (Array.isArray(scriptPubKey.addresses) && scriptPubKey.addresses.length > 0) {
    const first = scriptPubKey.addresses[0];
    if (typeof first === 'string' && first) return first;
  }
  const desc = scriptPubKey.desc ?? '';
  const addr = /^addr\(([^)]+)\)/.exec(desc);
  if (addr) return addr[1];
  // pkh([fingerprint/path]02abc…) — the key is the last parenthesised token.
  const pkh = /^pkh\(([^)]+)\)/.exec(desc);
  if (pkh) {
    const key = pkh[1].replace(/^\[[^\]]*\]/, '');
    if (/^(02|03)[0-9a-fA-F]{64}$/.test(key)) return null; // key-only: Core gives no address here
  }
  return null;
}

function parseTx(tx) {
  return {
    txid: tx.txid,
    vins: (tx.vin ?? []).map((v) => ({
      txid: v.txid ?? null,
      vout: v.vout ?? null,
      coinbase: 'coinbase' in v,
    })),
    vouts: (tx.vout ?? []).map((o) => ({
      n: o.n,
      value: atoms(o.value),
      address: addressOf(o.scriptPubKey),
    })),
  };
}

async function outputsFor(txid) {
  if (txOutputs.has(txid)) return txOutputs.get(txid);
  const tx = await rpc('getrawtransaction', [txid, 1]);
  const outs = (tx.vout ?? []).map((o) => ({
    n: o.n,
    value: atoms(o.value),
    address: addressOf(o.scriptPubKey),
  }));
  txOutputs.set(txid, outs);
  return outs;
}

async function syncChain() {
  const tip = await rpc('getblockcount');
  for (let h = 0; h <= tip; h++) {
    if (blocks.has(h)) continue;
    const hash = await rpc('getblockhash', [h]);
    const block = await rpc('getblock', [hash, 2]);
    const txs = (block.tx ?? []).map((tx) => {
      const parsed = parseTx(tx);
      txOutputs.set(parsed.txid, parsed.vouts);
      return parsed;
    });
    blocks.set(h, { hash, time: block.time, txs });
  }
}

async function statsFor(addr, sources) {
  const out = {
    funded_txo_count: 0,
    funded_txo_sum: 0n,
    spent_txo_count: 0,
    spent_txo_sum: 0n,
    tx_count: 0,
  };
  for (const tx of sources) {
    let touched = false;
    for (const o of tx.vouts) {
      if (o.address === addr) {
        out.funded_txo_count += 1;
        out.funded_txo_sum += o.value;
        touched = true;
      }
    }
    for (const v of tx.vins) {
      if (v.coinbase || !v.txid) continue;
      const outs = await outputsFor(v.txid);
      const spent = outs.find((o) => o.n === v.vout);
      if (spent && spent.address === addr) {
        out.spent_txo_count += 1;
        out.spent_txo_sum += spent.value;
        touched = true;
      }
    }
    if (touched) out.tx_count += 1;
  }
  return out;
}

const sumOf = (s) => Number(s);
const asJsonStats = (s) => ({
  funded_txo_count: s.funded_txo_count,
  funded_txo_sum: sumOf(s.funded_txo_sum),
  spent_txo_count: s.spent_txo_count,
  spent_txo_sum: sumOf(s.spent_txo_sum),
  tx_count: s.tx_count,
});

async function mempoolTxs() {
  const txids = await rpc('getrawmempool');
  const out = [];
  for (const txid of txids) out.push(parseTx(await rpc('getrawtransaction', [txid, 1])));
  return out;
}

async function addressStats(addr) {
  await syncChain();
  const confirmed = [];
  for (const block of blocks.values()) confirmed.push(...block.txs);
  const chainStats = await statsFor(addr, confirmed);
  const mempoolStats = await statsFor(addr, await mempoolTxs());
  return {
    address: addr,
    chain_stats: asJsonStats(chainStats),
    mempool_stats: asJsonStats(mempoolStats),
  };
}

async function addressUtxos(addr) {
  await syncChain();
  const confirmed = [];
  for (const block of blocks.values()) confirmed.push(...block.txs);
  const spentOnChain = new Set();
  for (const tx of confirmed) {
    for (const v of tx.vins) {
      if (v.coinbase || !v.txid) continue;
      const outs = await outputsFor(v.txid);
      const spent = outs.find((o) => o.n === v.vout);
      if (spent && spent.address === addr) spentOnChain.add(`${v.txid}:${v.vout}`);
    }
  }

  const utxos = [];
  for (const [h, block] of blocks) {
    for (const tx of block.txs) {
      for (const o of tx.vouts) {
        if (o.address !== addr) continue;
        if (spentOnChain.has(`${tx.txid}:${o.n}`)) continue;
        utxos.push({
          txid: tx.txid,
          vout: o.n,
          status: {
            confirmed: true,
            block_height: h,
            block_hash: block.hash,
            block_time: block.time,
          },
          value: sumOf(o.value),
        });
      }
    }
  }

  for (const tx of await mempoolTxs()) {
    for (const v of tx.vins) {
      if (v.coinbase) continue;
      const idx = utxos.findIndex((u) => u.txid === v.txid && u.vout === v.vout);
      if (idx >= 0) utxos.splice(idx, 1); // spent by an unconfirmed tx: not spendable
    }
    for (const o of tx.vouts) {
      if (o.address !== addr) continue;
      utxos.push({
        txid: tx.txid,
        vout: o.n,
        status: { confirmed: false },
        value: sumOf(o.value),
      });
    }
  }
  return utxos;
}

async function transaction(txid) {
  await syncChain();
  const tx = await rpc('getrawtransaction', [txid, 2]).catch(async () =>
    rpc('getrawtransaction', [txid, 1]),
  );
  const parsed = parseTx(tx);
  const vin = [];
  let inSum = 0n;
  for (const v of parsed.vins) {
    if (v.coinbase) {
      vin.push({ is_coinbase: true, prevout: null });
      continue;
    }
    const outs = await outputsFor(v.txid);
    const prev = outs.find((o) => o.n === v.vout);
    if (prev) inSum += prev.value;
    vin.push({
      txid: v.txid,
      vout: v.vout,
      is_coinbase: false,
      prevout: prev ? { scriptpubkey_address: prev.address, value: sumOf(prev.value) } : null,
    });
  }
  const vout = parsed.vouts.map((o) => ({
    scriptpubkey_address: o.address,
    value: sumOf(o.value),
    n: o.n,
  }));
  const outSum = parsed.vouts.reduce((a, o) => a + o.value, 0n);
  const status = tx.blockhash
    ? {
        confirmed: true,
        block_height: tx.confirmations
          ? (await rpc('getblockheader', [tx.blockhash])).height
          : null,
        block_hash: tx.blockhash,
        block_time: tx.time ?? null,
      }
    : { confirmed: false };
  return {
    txid: parsed.txid,
    version: tx.version,
    locktime: tx.locktime,
    vin,
    vout,
    size: tx.size,
    weight: tx.weight,
    fee: parsed.vins.some((v) => v.coinbase) ? 0 : sumOf(inSum - outSum),
    status,
  };
}

const server = createServer(async (req, res) => {
  const send = (code, body, type = 'application/json') => {
    res.writeHead(code, {
      'content-type': type,
      'access-control-allow-origin': '*',
      'cache-control': 'no-store',
    });
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
  };

  try {
    if (req.method === 'OPTIONS') return send(204, '', 'text/plain');
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
    const path = url.pathname.replace(/\/+$/, '');

    if (path === '/health') return send(200, { ok: true });
    if (path === '/blocks/tip/height')
      return send(200, String(await rpc('getblockcount')), 'text/plain');
    if (path === '/blocks/tip/hash') return send(200, await rpc('getbestblockhash'), 'text/plain');

    let m = /^\/address\/([^/]+)\/utxo$/.exec(path);
    if (m) return send(200, await addressUtxos(decodeURIComponent(m[1])));

    m = /^\/address\/([^/]+)$/.exec(path);
    if (m) return send(200, await addressStats(decodeURIComponent(m[1])));

    m = /^\/tx\/([0-9a-fA-F]{64})$/.exec(path);
    if (m) return send(200, await transaction(m[1].toLowerCase()));

    return send(404, { error: `no such endpoint: ${path}` });
  } catch (e) {
    return send(500, { error: e instanceof Error ? e.message : String(e) });
  }
});

await waitForRpc(rpc);
server.listen(PORT, '127.0.0.1', () => {
  console.log(
    `litecoin esplora shim listening on http://127.0.0.1:${PORT} (regtest datadir ${DATADIR})`,
  );
});

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)));
