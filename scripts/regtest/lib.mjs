/**
 * Shared plumbing for the regtest funded-sale harness.
 *
 * INSTALL (cold machine, Linux x86_64 — no apt, no systemd, no root daemon):
 *
 *   mkdir -p ~/.local/bitcoin-dl && cd ~/.local/bitcoin-dl
 *   curl -O https://bitcoincore.org/bin/bitcoin-core-32.1/bitcoin-32.1-x86_64-linux-gnu.tar.gz
 *   curl -O https://bitcoincore.org/bin/bitcoin-core-32.1/SHA256SUMS
 *   sha256sum -c <(grep 'bitcoin-32.1-x86_64-linux-gnu.tar.gz' SHA256SUMS)
 *   tar -xzf bitcoin-32.1-x86_64-linux-gnu.tar.gz -C ~/.local
 *   mkdir -p ~/.local/bin
 *   ln -sf ~/.local/bitcoin-32.1/bin/bitcoind    ~/.local/bin/bitcoind
 *   ln -sf ~/.local/bitcoin-32.1/bin/bitcoin-cli ~/.local/bin/bitcoin-cli
 *
 * That is ~94 MB of tarball and about 30 MB unpacked. Nothing is installed system-wide.
 * Set BITCOIND to an explicit path to use a different build.
 *
 * Everything here speaks to the node over its JSON-RPC port with the datadir's cookie,
 * so there is no rpcuser/rpcpassword to configure and no dependency beyond Node 18+.
 */

import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..');

/** Where a fresh chain lives for a run. Deleted and recreated by the runner. */
export const DEFAULT_DATADIR = join(HERE, '.run', 'datadir');
export const DEFAULT_RPC_PORT = 19443;

const INSTALL_HINT = [
  'bitcoind was not found. Install the official Linux x86_64 tarball into ~/.local:',
  '  mkdir -p ~/.local/bitcoin-dl && cd ~/.local/bitcoin-dl',
  '  curl -O https://bitcoincore.org/bin/bitcoin-core-32.1/bitcoin-32.1-x86_64-linux-gnu.tar.gz',
  '  curl -O https://bitcoincore.org/bin/bitcoin-core-32.1/SHA256SUMS',
  "  sha256sum -c <(grep 'bitcoin-32.1-x86_64-linux-gnu.tar.gz' SHA256SUMS)",
  '  tar -xzf bitcoin-32.1-x86_64-linux-gnu.tar.gz -C ~/.local',
  '  ln -sf ~/.local/bitcoin-32.1/bin/bitcoind ~/.local/bin/bitcoind',
  '  ln -sf ~/.local/bitcoin-32.1/bin/bitcoin-cli ~/.local/bin/bitcoin-cli',
  'Or set BITCOIND=/path/to/bitcoind. ~50 MB compressed, ~94 MB for 32.1.',
].join('\n');

/** Finds bitcoind, or throws with the exact install step so a cold machine can recover. */
export function resolveBitcoind() {
  const candidates = [
    process.env.BITCOIND,
    join(process.env.HOME ?? '/root', '.local', 'bin', 'bitcoind'),
    '/usr/local/bin/bitcoind',
    '/usr/bin/bitcoind',
  ].filter(Boolean);
  for (const c of candidates) if (existsSync(c)) return c;
  try {
    const which = execFileSync('sh', ['-c', 'command -v bitcoind'], { encoding: 'utf8' }).trim();
    if (which) return which;
  } catch {
    /* not on PATH either */
  }
  throw new Error(INSTALL_HINT);
}

export function resolveBitcoinCli() {
  const candidates = [
    process.env.BITCOIN_CLI,
    join(process.env.HOME ?? '/root', '.local', 'bin', 'bitcoin-cli'),
    '/usr/local/bin/bitcoin-cli',
    '/usr/bin/bitcoin-cli',
  ].filter(Boolean);
  for (const c of candidates) if (existsSync(c)) return c;
  try {
    const which = execFileSync('sh', ['-c', 'command -v bitcoin-cli'], { encoding: 'utf8' }).trim();
    if (which) return which;
  } catch {
    /* not on PATH either */
  }
  throw new Error(
    'bitcoin-cli was not found next to bitcoind — the tarball ships both. ' + INSTALL_HINT,
  );
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** JSON-RPC over the regtest cookie. Throws the node's own error text on failure. */
export function makeRpc({ datadir = DEFAULT_DATADIR, rpcPort = DEFAULT_RPC_PORT } = {}) {
  const cookiePath = join(datadir, 'regtest', '.cookie');
  let cached = null;

  function auth() {
    if (cached) return cached;
    if (!existsSync(cookiePath)) throw new Error(`no RPC cookie yet at ${cookiePath}`);
    cached = readFileSync(cookiePath, 'utf8').trim();
    return cached;
  }

  return async function rpc(method, params = []) {
    const res = await fetch(`http://127.0.0.1:${rpcPort}/`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Basic ${Buffer.from(auth()).toString('base64')}`,
      },
      body: JSON.stringify({ jsonrpc: '1.0', id: 'regtest', method, params }),
    });
    const text = await res.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      throw new Error(
        `${method}: the node answered ${res.status} with non-JSON: ${text.slice(0, 300)}`,
      );
    }
    if (body.error) throw new Error(`${method}: ${body.error.message} (code ${body.error.code})`);
    return body.result;
  };
}

/** Waits until the node answers getblockchaininfo, failing loudly after `timeoutMs`. */
export async function waitForRpc(rpc, timeoutMs = 30_000) {
  const started = Date.now();
  let last = '';
  while (Date.now() - started < timeoutMs) {
    try {
      return await rpc('getblockchaininfo');
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
      await sleep(200);
    }
  }
  throw new Error(`bitcoind did not answer RPC within ${timeoutMs} ms — last error: ${last}`);
}

export async function waitFor(
  predicate,
  { timeoutMs = 15_000, intervalMs = 150, what = 'condition' } = {},
) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await predicate()) return;
    await sleep(intervalMs);
  }
  throw new Error(`timed out after ${timeoutMs} ms waiting for ${what}`);
}

/** sats (atoms) -> the 8-decimal BTC string bitcoin-cli accepts, without floats. */
export function atomsToBtc(atoms) {
  const value = BigInt(atoms);
  const unit = 100_000_000n;
  const whole = value / unit;
  const frac = (value % unit).toString().padStart(8, '0');
  return `${whole}.${frac}`;
}

export { sleep };
