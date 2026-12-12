/**
 * Real regtest funded-sale proof for slip — one command, no mocks.
 *
 * What it does, in order:
 *   1. finds an official bitcoind (see lib.mjs for the install step) and refuses to run on anything
 *      but -regtest;
 *   2. starts it on a fresh local datadir, mines 101 blocks, creates a descriptor wallet;
 *   3. reads that wallet's BIP-44 tpub so slip can watch it read-only;
 *   4. starts the Esplora-compatible shim over the node's RPC;
 *   5. serves the built app with `vite preview`;
 *   6. runs tests/e2e/funded-sale.mjs, which creates a sale in the real UI, pays the exact invoice
 *      amount from the regtest wallet, and asserts the till says "seen" — never "paid" — until the
 *      transaction is mined.
 *
 * Usage:
 *   node scripts/regtest/run-funded-sale.mjs
 *   BITCOIND=/path/to/bitcoind node scripts/regtest/run-funded-sale.mjs
 *
 * Nothing here is part of `npm run build`, `npm test` or the normal e2e run.
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEFAULT_DATADIR,
  DEFAULT_RPC_PORT,
  REPO,
  makeRpc,
  resolveBitcoind,
  resolveBitcoinCli,
  sleep,
  waitFor,
  waitForRpc,
} from './lib.mjs';

const SHIM_PORT = Number(process.env.SLIP_SHIM_PORT ?? 3012);
const BASE_PORT = Number(process.env.SLIP_BASE_PORT ?? 4183);
const BASE = `http://127.0.0.1:${BASE_PORT}/`;
const SHIM = `http://127.0.0.1:${SHIM_PORT}`;
const DATADIR = process.env.BITCOIN_DATADIR_RUN ?? DEFAULT_DATADIR;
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

async function main() {
  const bitcoind = resolveBitcoind();
  const bitcoinCli = resolveBitcoinCli();
  const version = spawnSync(bitcoind, ['--version'], { encoding: 'utf8' })
    .stdout.split('\n')[0]
    .trim();
  step(`bitcoind: ${bitcoind}`);
  console.log(version);
  console.log(`bitcoin-cli: ${bitcoinCli}`);

  // A fresh chain per run: a stale datadir can hold a wallet whose addresses we no longer derive.
  rmSync(DATADIR, { recursive: true, force: true });
  mkdirSync(DATADIR, { recursive: true });
  const logPath = join(DATADIR, 'bitcoind.out');
  const log = openSync(logPath, 'a');

  step(`starting bitcoind -regtest (datadir ${DATADIR}, rpc 127.0.0.1:${DEFAULT_RPC_PORT})`);
  const node = spawn(
    bitcoind,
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
      fail(`bitcoind exited early with code ${code}. See ${logPath}`);
  });

  const rpc = makeRpc({ datadir: DATADIR, rpcPort: DEFAULT_RPC_PORT });
  const info = await waitForRpc(rpc, 45_000);
  if (info.chain !== 'regtest')
    throw new Error(`refusing to run: node chain is ${info.chain}, not regtest`);
  console.log(`chain: ${info.chain}, blocks: ${info.blocks}`);

  step('creating the merchant wallet and mining 101 blocks');
  const walletName = 'merchant';
  await rpc('createwallet', [walletName]);
  const mineTo = await rpc('getnewaddress', []);
  await rpc('generatetoaddress', [101, mineTo]);
  const height = await rpc('getblockcount');
  console.log(`mined to height ${height}; spendable coinbase: ${await rpc('getbalance', [])} BTC`);

  step("reading the wallet's BIP-44 tpub (watch-only material for slip)");
  const descriptors = await rpc('listdescriptors', []);
  const pkh = descriptors.descriptors.find((d) => !d.internal && d.desc.startsWith('pkh('));
  if (!pkh) throw new Error('the wallet has no BIP-44 pkh descriptor to watch');
  const tpub = /(tpub[0-9A-Za-z]{100,112})/.exec(pkh.desc)?.[1];
  if (!tpub) throw new Error(`could not read a tpub out of ${pkh.desc}`);
  console.log(`tpub: ${tpub.slice(0, 24)}…${tpub.slice(-8)} (derivation 0/i)`);

  step(`starting the Esplora shim on ${SHIM}`);
  const shim = spawn(process.execPath, [join(REPO, 'scripts/regtest/esplora-shim.mjs')], {
    cwd: REPO,
    env: {
      ...process.env,
      ESPLORA_PORT: String(SHIM_PORT),
      ESPLORA_RPC_PORT: String(DEFAULT_RPC_PORT),
      BITCOIN_DATADIR: DATADIR,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(shim);
  shim.stdout.on('data', (b) => process.stdout.write(`[shim] ${b}`));
  shim.stderr.on('data', (b) => process.stderr.write(`[shim] ${b}`));
  await waitForHttp(`${SHIM}/blocks/tip/height`, 'the Esplora shim');
  const tipHeight = await (await fetch(`${SHIM}/blocks/tip/height`)).text();
  console.log(`shim tip height: ${tipHeight}`);

  if (needsBuild()) {
    step('dist is missing or older than src — running npm run build first');
    const build = spawnSync('npm', ['run', 'build'], { cwd: REPO, stdio: 'inherit' });
    if (build.status !== 0) throw new Error('npm run build failed; cannot serve the app');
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

  step('running tests/e2e/funded-sale.mjs against the real node');
  const suite = spawn(process.execPath, [join(REPO, 'tests/e2e/funded-sale.mjs')], {
    cwd: REPO,
    env: {
      ...process.env,
      SLIP_BASE: BASE,
      SLIP_SHIM: SHIM,
      SLIP_DATADIR: DATADIR,
      SLIP_RPC_PORT: String(DEFAULT_RPC_PORT),
      SLIP_CLI: bitcoinCli,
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
  console.error(`bitcoind log: ${join(DATADIR, 'bitcoind.out')}`);
} finally {
  killAll();
}
process.exit(exitCode);
