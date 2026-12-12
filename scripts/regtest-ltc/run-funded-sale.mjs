/**
 * Real Litecoin regtest funded-sale proof for slip — one command, no mocks.
 *
 * What it does, in order:
 *   1. finds an official litecoind (see lib.mjs for the install step) and refuses to run on
 *      anything but -regtest;
 *   2. starts it on a fresh local datadir, creates a wallet, mines 101 blocks;
 *   3. mints a merchant account key (BIP-44 m/44'/2'/0'), imports its ranged pkh descriptor into
 *      the node's wallet so litecoind itself owns every address slip will show, and hands slip
 *      ONLY the public SLIP-132 `ttub`;
 *   4. starts the Litecoin Esplora-compatible shim over the node's RPC;
 *   5. serves the built app with `vite preview`;
 *   6. runs tests/e2e/funded-sale-ltc.mjs, which creates a sale in the real UI, pays the exact
 *      invoice amount from the regtest wallet, and asserts the till says "seen" — never "paid" —
 *      until the transaction is mined.
 *
 * Usage:
 *   node scripts/regtest-ltc/run-funded-sale.mjs
 *   LITECOIND=/path/to/litecoind node scripts/regtest-ltc/run-funded-sale.mjs
 *
 * Nothing here is part of `npm run build`, `npm test` or the normal e2e run.
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readdirSync, rmSync, statSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { base58check } from '@scure/base';
import { sha256 } from '@noble/hashes/sha256';
import { HDKey } from '@scure/bip32';
import {
  DEFAULT_DATADIR,
  DEFAULT_RPC_PORT,
  LTC_KEY_VERSIONS,
  REPO,
  makeRpc,
  resolveLitecoinCli,
  resolveLitecoind,
  sleep,
  waitFor,
  waitForRpc,
} from './lib.mjs';

const SHIM_PORT = Number(process.env.SLIP_SHIM_PORT ?? 3013);
const BASE_PORT = Number(process.env.SLIP_BASE_PORT ?? 4184);
const BASE = `http://127.0.0.1:${BASE_PORT}/`;
const SHIM = `http://127.0.0.1:${SHIM_PORT}`;
const DATADIR = process.env.LITECOIN_DATADIR_RUN ?? DEFAULT_DATADIR;
const P2P_PORT = DEFAULT_RPC_PORT + 1;

const children = [];
let stopping = false;
let nodeExpectedExit = false;

function step(msg) {
  console.log(`\n--- ${msg}`);
}

function fail(msg) {
  console.error(`\nHARNESS FAILED: ${msg}`);
}

function killAll() {
  if (stopping) return;
  stopping = true;
  for (const c of children.reverse()) {
    try {
      c.kill('SIGTERM');
    } catch {
      /* already gone */
    }
  }
}
process.on('SIGINT', () => {
  killAll();
  process.exit(130);
});
process.on('SIGTERM', () => {
  killAll();
  process.exit(143);
});

/** Newest mtime under src/ (recursive), or 0 when there is no src. */
function newestIn(dir) {
  let newest = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) newest = Math.max(newest, newestIn(p));
    else newest = Math.max(newest, statSync(p).mtimeMs);
  }
  return newest;
}

/** Serving a stale bundle would make the proof a lie, so rebuild when src is newer than dist. */
function needsBuild() {
  const distIndex = join(REPO, 'dist/index.html');
  if (!existsSync(distIndex)) return true;
  const built = statSync(distIndex).mtimeMs;
  return newestIn(join(REPO, 'src')) > built || statSync(join(REPO, 'index.html')).mtimeMs > built;
}

/**
 * Builds the bundle the proof will serve.
 *
 * `npm run build` starts with `tsc --noEmit` over src/ AND tests/. A type error in an unrelated
 * test file must not stop a proof about the till, but a type error in src/ must. So: run the real
 * build; if it fails, re-run tsc, and only when every error lies under tests/ do we build the
 * bundle with vite directly (the app sources type-checked clean) and still run the two bundle
 * checks. Anything else is a hard stop.
 */
function buildApp() {
  const full = spawnSync('npm', ['run', 'build'], { cwd: REPO, stdio: 'inherit' });
  if (full.status === 0) return;

  const tsc = spawnSync(join(REPO, 'node_modules/.bin/tsc'), ['--noEmit', '--pretty', 'false'], {
    cwd: REPO,
    encoding: 'utf8',
  });
  const errors = `${tsc.stdout ?? ''}\n${tsc.stderr ?? ''}`
    .split('\n')
    .filter((l) => /error TS\d+/.test(l));
  const outsideTests = errors.filter((l) => !/^tests\//.test(l));
  if (errors.length === 0 || outsideTests.length > 0) {
    throw new Error('npm run build failed; cannot serve the app');
  }

  console.warn(
    `\nnpm run build failed only inside tests/ (${errors.length} type error(s)); src/ type-checks.` +
      '\nBuilding the app bundle with vite, then running the bundle checks it would have run:',
  );
  for (const l of errors.slice(0, 5)) console.warn(`  ${l}`);

  const vite = spawnSync(join(REPO, 'node_modules/.bin/vite'), ['build'], {
    cwd: REPO,
    stdio: 'inherit',
  });
  if (vite.status !== 0) throw new Error('vite build failed; cannot serve the app');
  const csp = spawnSync(process.execPath, ['scripts/check-csp.mjs'], {
    cwd: REPO,
    stdio: 'inherit',
  });
  if (csp.status !== 0) throw new Error('scripts/check-csp.mjs failed on the fresh bundle');
  const scan = spawnSync('bash', ['scripts/scan-bundle.sh', 'dist/index.html'], {
    cwd: REPO,
    stdio: 'inherit',
  });
  if (scan.status !== 0) throw new Error('scripts/scan-bundle.sh failed on the fresh bundle');
}

async function waitForHttp(url, what, timeoutMs = 20_000) {
  await waitFor(
    async () => {
      try {
        const res = await fetch(url);
        return res.ok;
      } catch {
        return false;
      }
    },
    { timeoutMs, what },
  );
}

const b58c = base58check(sha256);

/** Rewrites an extended key's 4 version bytes, keeping the 74-byte payload and fixing the checksum. */
function reencode(extKey, version) {
  const raw = Uint8Array.from(b58c.decode(extKey));
  if (raw.length !== 78) throw new Error(`extended key is ${raw.length} bytes, not 78`);
  const out = new Uint8Array(78);
  out.set(raw);
  out[0] = (version >>> 24) & 0xff;
  out[1] = (version >>> 16) & 0xff;
  out[2] = (version >>> 8) & 0xff;
  out[3] = version & 0xff;
  return b58c.encode(out);
}

/**
 * The merchant's account key. Litecoin Core 0.21 cannot create a descriptor wallet
 * (`createwallet … descriptors` answers "Descriptor wallets not supported"), so there is no
 * `listdescriptors` to read an account xpub from, as the Bitcoin harness does. Instead the
 * harness mints the account key it will watch and imports the ranged descriptor into the node's
 * wallet: litecoind derives and owns addresses 0..200 of the same chain slip derives from.
 *
 * slip is handed only `ttub`. The node is given `tprv`, which never leaves this process's memory
 * except into the throwaway regtest wallet.dat under scripts/regtest-ltc/.run/.
 */
function merchantKey() {
  const seed = randomBytes(32);
  const account = HDKey.fromMasterSeed(seed).derive("m/44'/2'/0'");
  const tpub = reencode(account.publicExtendedKey, LTC_KEY_VERSIONS.tpub);
  const ttub = reencode(account.publicExtendedKey, LTC_KEY_VERSIONS.ttub);
  const tprv = reencode(account.privateExtendedKey, LTC_KEY_VERSIONS.tprv);
  // Prove slip's key parses with the SLIP-132 versions before it ever reaches the browser.
  HDKey.fromExtendedKey(ttub, {
    public: LTC_KEY_VERSIONS.ttub,
    private: LTC_KEY_VERSIONS.ttpv,
  });
  return { tpub, ttub, tprv };
}

async function main() {
  const litecoind = resolveLitecoind();
  const litecoinCli = resolveLitecoinCli();
  const version = spawnSync(litecoind, ['--version'], { encoding: 'utf8' })
    .stdout.split('\n')[0]
    .trim();
  step(`litecoind: ${litecoind}`);
  console.log(version);
  console.log(`litecoin-cli: ${litecoinCli}`);

  // A fresh chain per run: a stale datadir can hold a wallet whose addresses we no longer derive.
  rmSync(DATADIR, { recursive: true, force: true });
  mkdirSync(DATADIR, { recursive: true });
  const logPath = join(DATADIR, 'litecoind.out');
  const log = openSync(logPath, 'a');

  step(`starting litecoind -regtest (datadir ${DATADIR}, rpc 127.0.0.1:${DEFAULT_RPC_PORT})`);
  const node = spawn(
    litecoind,
    [
      '-regtest',
      `-datadir=${DATADIR}`,
      '-server=1',
      '-txindex=1',
      '-fallbackfee=0.0002',
      `-rpcport=${DEFAULT_RPC_PORT}`,
      `-port=${P2P_PORT}`,
      '-rpcbind=127.0.0.1',
      '-rpcallowip=127.0.0.1',
      '-listen=0',
      '-dnsseed=0',
      '-discover=0',
      '-printtoconsole=0',
    ],
    { stdio: ['ignore', log, log] },
  );
  children.push(node);
  node.on('exit', (code) => {
    if (!stopping && !nodeExpectedExit)
      fail(`litecoind exited early with code ${code}. See ${logPath}`);
  });

  const rpc = makeRpc({ datadir: DATADIR, rpcPort: DEFAULT_RPC_PORT });
  const info = await waitForRpc(rpc, 45_000);
  if (info.chain !== 'regtest')
    throw new Error(`refusing to run: node chain is ${info.chain}, not regtest`);
  console.log(`chain: ${info.chain}, blocks: ${info.blocks}`);

  step('creating the merchant wallet and mining 101 blocks');
  const walletName = 'merchant';
  await rpc('createwallet', [walletName]);
  const mineTo = await rpc('getnewaddress', ['', 'legacy']);
  await rpc('generatetoaddress', [101, mineTo]);
  const height = await rpc('getblockcount');
  console.log(`mined to height ${height}; spendable coinbase: ${await rpc('getbalance', [])} LTC`);

  step('minting the merchant account key and importing its ranged pkh descriptor');
  const { tpub, ttub, tprv } = merchantKey();
  const descInfo = await rpc('getdescriptorinfo', [`pkh(${tprv}/0/*)`]);
  const descriptor = `pkh(${tprv}/0/*)#${descInfo.checksum}`;
  const imported = await rpc('importmulti', [
    [
      {
        desc: descriptor,
        range: [0, 200],
        timestamp: 'now',
        label: 'slip-ltc-regtest',
        internal: false,
      },
    ],
    { rescan: false },
  ]);
  if (!imported?.[0]?.success)
    throw new Error(`litecoind refused the merchant descriptor: ${JSON.stringify(imported)}`);
  console.log(
    `descriptor imported for addresses 0..200; slip will be given ttub: ${ttub.slice(0, 16)}…`,
  );

  step(`starting the Litecoin Esplora shim on ${SHIM}`);
  const shim = spawn(
    process.execPath,
    [join(REPO, 'scripts/regtest-ltc/litecoin-esplora-shim.mjs')],
    {
      cwd: REPO,
      env: {
        ...process.env,
        ESPLORA_PORT: String(SHIM_PORT),
        ESPLORA_RPC_PORT: String(DEFAULT_RPC_PORT),
        LITECOIN_DATADIR: DATADIR,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  children.push(shim);
  shim.stdout.on('data', (b) => process.stdout.write(`[shim] ${b}`));
  shim.stderr.on('data', (b) => process.stderr.write(`[shim] ${b}`));
  await waitForHttp(`${SHIM}/blocks/tip/height`, 'the Litecoin Esplora shim');
  const tipHeight = await (await fetch(`${SHIM}/blocks/tip/height`)).text();
  console.log(`shim tip height: ${tipHeight}`);

  if (needsBuild()) {
    step('dist is missing or older than src — running npm run build first');
    buildApp();
  }

  step(`serving the built app on ${BASE}`);
  const preview = spawn(
    join(REPO, 'node_modules/.bin/vite'),
    ['preview', '--host', '127.0.0.1', '--port', String(BASE_PORT), '--strictPort'],
    { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  children.push(preview);
  preview.stdout.on('data', (b) => process.stdout.write(`[preview] ${b}`));
  preview.stderr.on('data', (b) => process.stderr.write(`[preview] ${b}`));
  await waitForHttp(BASE, 'vite preview');
  // A 200 that is not the app is worse than a slow start: make sure the bundle is really there.
  await waitFor(
    async () => {
      try {
        const res = await fetch(BASE);
        return res.ok && (await res.text()).includes('id="root"');
      } catch {
        return false;
      }
    },
    { timeoutMs: 20_000, what: 'the built app to be served at ' + BASE },
  );

  step('running tests/e2e/funded-sale-ltc.mjs against the real node');
  const suite = spawn(process.execPath, [join(REPO, 'tests/e2e/funded-sale-ltc.mjs')], {
    cwd: REPO,
    env: {
      ...process.env,
      SLIP_BASE: BASE,
      SLIP_SHIM: SHIM,
      SLIP_DATADIR: DATADIR,
      SLIP_RPC_PORT: String(DEFAULT_RPC_PORT),
      SLIP_CLI: litecoinCli,
      SLIP_TTUB: ttub,
      SLIP_TPUB: tpub,
      SLIP_WALLET: walletName,
    },
    stdio: 'inherit',
  });
  const code = await new Promise((resolve) => suite.on('exit', resolve));

  step('stopping the node');
  nodeExpectedExit = true;
  try {
    await rpc('stop');
  } catch {
    /* stop closes the socket before answering sometimes */
  }
  await sleep(500);
  return code === 0 ? 0 : 1;
}

let exitCode = 1;
try {
  exitCode = await main();
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
  console.error(`litecoind log: ${join(DATADIR, 'litecoind.out')}`);
} finally {
  killAll();
}
process.exit(exitCode);
