/**
 * Shared plumbing for the Litecoin regtest funded-sale harness.
 *
 * INSTALL (cold machine, Linux x86_64 — no apt, no systemd, no root daemon):
 *
 *   mkdir -p ~/.local/litecoin-dl && cd ~/.local/litecoin-dl
 *   curl -sSLO https://download.litecoin.org/litecoin-0.21.5.8/linux/litecoin-0.21.5.8-x86_64-linux-gnu.tar.gz
 *   curl -sSLO https://download.litecoin.org/litecoin-0.21.5.8/linux/litecoin-0.21.5.8-x86_64-linux-gnu.tar.gz.asc
 *   curl -sSLO https://download.litecoin.org/litecoin-0.21.5.8/SHA256SUMS.asc
 *   grep 'litecoin-0.21.5.8-x86_64-linux-gnu.tar.gz$' SHA256SUMS.asc | sha256sum -c -
 *   tar -xzf litecoin-0.21.5.8-x86_64-linux-gnu.tar.gz -C ~/.local
 *   mkdir -p ~/.local/bin
 *   ln -sf ~/.local/litecoin-0.21.5.8/bin/litecoind    ~/.local/bin/litecoind
 *   ln -sf ~/.local/litecoin-0.21.5.8/bin/litecoin-cli ~/.local/bin/litecoin-cli
 *
 * NOTE ON THE VERSION: the task pointed at litecoin-0.21.4.1, and
 * https://download.litecoin.org/litecoin-0.21.4.1/ answers 404 — that release was never
 * published there. The newest published Linux release at the time of writing is 0.21.5.8
 * (https://download.litecoin.org/litecoin-0.21.5.8/), whose SHA256SUMS.asc is clearsigned and
 * whose tarball also ships a detached .asc. Both verify against the David Burkett key published
 * beside them (fingerprint D356 21D5 3A1C C6A3 4567 58D0 3620 E9D3 87E5 5666). The hash line for
 * this tarball is what `sha256sum -c` checks below.
 *
 * That is ~37 MB of tarball. Nothing is installed system-wide.
 * Set LITECOIND to an explicit path to use a different build.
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
/** Deliberately not 19443/19444: a Bitcoin regtest harness may be running beside this one. */
export const DEFAULT_RPC_PORT = 19453;

export const LTC_VERSION = '0.21.5.8';

/**
 * Litecoin test-network key version bytes.
 *
 * - `tpub`/`tprv` (0x043587cf / 0x04358394) are Bitcoin-testnet's version bytes, and Litecoin
 *   Core accepts them on regtest. litecoind's own descriptor parser rejects SLIP-132 `ttub`.
 * - `ttub`/`ttpv` (0x0436f6e1 / 0x0436ef7d) are the SLIP-132 Litecoin-testnet versions, which is
 *   what slip expects for an `ltc-testnet` p2pkh counter.
 *
 * They carry the SAME 74 payload bytes; only the 4-byte prefix and its checksum differ. The
 * harness re-encodes one from the other, so the address slip derives from `ttub` and the address
 * litecoind derives from `tpub` can be compared byte for byte.
 */
export const LTC_KEY_VERSIONS = {
  tpub: 0x043587cf,
  tprv: 0x04358394,
  ttub: 0x0436f6e1,
  ttpv: 0x0436ef7d,
};

const INSTALL_HINT = [
  'litecoind was not found. Install the official Linux x86_64 tarball into ~/.local:',
  '  mkdir -p ~/.local/litecoin-dl && cd ~/.local/litecoin-dl',
  `  curl -sSLO https://download.litecoin.org/litecoin-${LTC_VERSION}/linux/litecoin-${LTC_VERSION}-x86_64-linux-gnu.tar.gz`,
  `  curl -sSLO https://download.litecoin.org/litecoin-${LTC_VERSION}/SHA256SUMS.asc`,
  `  grep 'litecoin-${LTC_VERSION}-x86_64-linux-gnu.tar.gz$' SHA256SUMS.asc | sha256sum -c -`,
  `  tar -xzf litecoin-${LTC_VERSION}-x86_64-linux-gnu.tar.gz -C ~/.local`,
  `  ln -sf ~/.local/litecoin-${LTC_VERSION}/bin/litecoind ~/.local/bin/litecoind`,
  `  ln -sf ~/.local/litecoin-${LTC_VERSION}/bin/litecoin-cli ~/.local/bin/litecoin-cli`,
  'Or set LITECOIND=/path/to/litecoind. ~37 MB compressed.',
].join('\n');

/** Finds litecoind, or throws with the exact install step so a cold machine can recover. */
export function resolveLitecoind() {
  const candidates = [
    process.env.LITECOIND,
    join(process.env.HOME ?? '/root', '.local', 'bin', 'litecoind'),
    '/usr/local/bin/litecoind',
    '/usr/bin/litecoind',
  ].filter(Boolean);
  for (const c of candidates) if (existsSync(c)) return c;
  try {
    const which = execFileSync('sh', ['-c', 'command -v litecoind'], { encoding: 'utf8' }).trim();
    if (which) return which;
  } catch {
    /* not on PATH either */
  }
  throw new Error(INSTALL_HINT);
}

export function resolveLitecoinCli() {
  const candidates = [
    process.env.LITECOIN_CLI,
    join(process.env.HOME ?? '/root', '.local', 'bin', 'litecoin-cli'),
    '/usr/local/bin/litecoin-cli',
    '/usr/bin/litecoin-cli',
  ].filter(Boolean);
  for (const c of candidates) if (existsSync(c)) return c;
  try {
    const which = execFileSync('sh', ['-c', 'command -v litecoin-cli'], {
      encoding: 'utf8',
    }).trim();
    if (which) return which;
  } catch {
    /* not on PATH either */
  }
  throw new Error(
    'litecoin-cli was not found next to litecoind — the tarball ships both. ' + INSTALL_HINT,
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
  throw new Error(`litecoind did not answer RPC within ${timeoutMs} ms — last error: ${last}`);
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

/** litoshis -> the 8-decimal LTC string litecoin-cli accepts, without floats. */
export function atomsToLtc(atoms) {
  const value = BigInt(atoms);
  const unit = 100_000_000n;
  const whole = value / unit;
  const frac = (value % unit).toString().padStart(8, '0');
  return `${whole}.${frac}`;
}

export { sleep };
