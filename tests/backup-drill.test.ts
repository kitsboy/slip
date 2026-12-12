// @vitest-environment node
/**
 * A real export → wipe → restore drill for a working shop.
 *
 * The existing backup tests prove the envelope and the crypto. This one proves the thing a
 * merchant actually cares about: that a `.slip` file, opened on an empty till, gives back the
 * SAME shop — the same counters and xpub material (checked by re-deriving addresses from the
 * restored keys, not by comparing strings), the same sales in the same order with the same
 * statuses, the same shift log, and the same day-close numbers.
 *
 * Node rather than jsdom: WebCrypto (`crypto.subtle`) is what the module uses, and Node has it
 * natively. No localStorage, no IndexedDB, no network — every object here is a local temporary.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { createRepository, validateAccountInput, type CounterAccount } from '../src/core/accounts';
import { assembleBackupState } from '../src/core/backup-state';
import { LEDGER_KEY } from '../src/core/ledger';
import type { KeyValueStore } from '../src/core/storage';
import { createBackup, describeBackup, restoreBackup, type RestoreResult } from '../src/core/backup';
import { validLedger } from '../src/core/backup-schema';
import { dayFingerprint } from '../src/core/day-close';
import { deriveAddress } from '../src/core/derive';
import { parseExtendedKey, type ScriptType } from '../src/core/keys';
import { createLedger, fromWire } from '../src/core/ledger';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../src/core/settings';
import {
  appendEvent,
  emptyLog,
  staffSummary,
  verifyLog,
  type ShiftLog,
} from '../src/core/shifts';
import type { NetworkId } from '../src/core/network';

const PASSPHRASE = 'correct horse battery staple';

// Real SLIP-132 public keys: zpub (BTC mainnet, native segwit) and tpub (BTC test nets).
const XPUB_FRONT =
  'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';
const XPUB_DEMO =
  'tpubDC8msFGeGuwnKG9Upg7DM2b4DaRqg3CUZa5g8v2SRQ6K4NSkxUgd7HsL2XVWbVm39yBA4LAxysQAm397zwQSQoQgewGiYZqrA9DsP4zbQ1M';

/** Derive one address straight from raw key material — the only proof an xpub really survived. */
function deriveAt(
  material: { xpub: string; networkId: NetworkId; scriptType: string },
  index: number,
): string {
  return deriveAddress(parseExtendedKey(material.xpub), {
    networkId: material.networkId,
    scriptType: material.scriptType as ScriptType,
    index,
  }).address;
}

const FRONT_KEY = { xpub: XPUB_FRONT, networkId: 'btc-mainnet' as NetworkId, scriptType: 'p2wpkh' };
const DEMO_KEY = { xpub: XPUB_DEMO, networkId: 'btc-signet' as NetworkId, scriptType: 'p2pkh' };

/**
 * Expected addresses, computed from the ORIGINAL keys before anything is sealed. The drill
 * compares the restored accounts against this, so a backup that preserved the xpub string but
 * mangled the script type / network would fail here.
 */
const EXPECTED: Record<string, string[]> = {
  acct_front: [0, 1, 2].map((i) => deriveAt(FRONT_KEY, i)),
  acct_demo: [0, 1].map((i) => deriveAt(DEMO_KEY, i)),
};

interface WireInvoiceLike {
  id: string;
  status: string;
  amountAtoms: string;
  amountMinor: string;
  manual: boolean;
  address: string;
  index: number | null;
  walletId: string;
  walletLabel: string;
  currency: string;
  rateMinorPerCoin: string | null;
  rateAt: string | null;
  lines: { name: string; quantity: number; unitAtoms: string; unitMinor: string }[];
  createdAt: string;
  expiresAt: string;
  seenAt: string | null;
  confirmedAt: string | null;
  receivedAtoms: string | null;
  note: string;
  receiptNumber?: string;
}

interface WireLedgerLike {
  version: 1;
  items: unknown[];
  invoices: WireInvoiceLike[];
  requests: unknown[];
  books: Record<string, { next: number; reserved: number[]; used: number[] }>;
  watches: unknown[];
  anchors: unknown[];
  refunds: unknown[];
  closures?: { date: string; at: string; fingerprint: string }[];
}

interface DrillState {
  accounts: CounterAccount[];
  activeAccountId: string | null;
  pinHash: string | null;
  shifts: ShiftLog;
  ledger: WireLedgerLike;
  settings: typeof DEFAULT_SETTINGS;
  app: 'slip';
  savedAt: string;
}

const account = (
  id: string,
  label: string,
  key: typeof FRONT_KEY,
  extra: Partial<CounterAccount>,
): CounterAccount => ({
  id,
  label,
  xpub: key.xpub,
  coin: key.networkId.startsWith('ltc') ? 'ltc' : 'btc',
  networkId: key.networkId,
  scriptType: key.scriptType as CounterAccount['scriptType'],
  source: 'xpub',
  colour: 'orange',
  purpose: 'till',
  note: '',
  fingerprintHex: parseExtendedKey(key.xpub).fingerprintHex,
  prefix: parseExtendedKey(key.xpub).entry?.prefix ?? 'unregistered',
  firstAddress: EXPECTED[id]![0]!,
  acknowledgedAt: '2026-11-02T10:05:00.000Z',
  createdAt: '2026-10-28T09:10:00.000Z',
  staffName: 'Ana',
  nextIndex: EXPECTED[id]!.length,
  ...extra,
});

/** Everything a merchant would lose if the phone fell in the sink. */
async function buildShop(): Promise<DrillState> {
  const accounts: CounterAccount[] = [
    account('acct_front', 'Front counter', FRONT_KEY, {
      colour: 'orange',
      note: 'Espresso bar till',
      nextIndex: 3,
    }),
    account('acct_demo', 'Training counter', DEMO_KEY, {
      colour: 'blue',
      purpose: 'work',
      note: 'Signet practice till',
      staffName: 'Ben',
      nextIndex: 2,
    }),
  ];

  // Newest first, the way the ledger stores them (putInvoice unshifts).
  const invoices: WireInvoiceLike[] = [
    {
      id: 'inv_20261211_d',
      receiptNumber: '2026-12-11-004',
      walletId: 'acct_demo',
      walletLabel: 'Training counter',
      address: EXPECTED['acct_demo']![1]!,
      index: 1,
      amountAtoms: '45000',
      amountMinor: '420',
      currency: 'EUR',
      rateMinorPerCoin: '9333333',
      rateAt: '2026-12-11T17:52:00.000Z',
      lines: [
        { name: 'Oat flat white', quantity: 1, unitAtoms: '45000', unitMinor: '420' },
      ],
      createdAt: '2026-12-11T17:52:00.000Z',
      expiresAt: '2026-12-11T18:07:00.000Z',
      status: 'awaiting',
      seenAt: null,
      confirmedAt: null,
      manual: false,
      receivedAtoms: null,
      note: 'Oat flat white',
    },
    {
      id: 'inv_20261211_c',
      receiptNumber: '2026-12-11-003',
      walletId: 'acct_demo',
      walletLabel: 'Training counter',
      address: EXPECTED['acct_demo']![0]!,
      index: 0,
      amountAtoms: '120000',
      amountMinor: '1120',
      currency: 'EUR',
      rateMinorPerCoin: '9333333',
      rateAt: '2026-12-11T14:20:00.000Z',
      lines: [
        { name: 'Beans 250 g', quantity: 1, unitAtoms: '120000', unitMinor: '1120' },
      ],
      createdAt: '2026-12-11T14:20:00.000Z',
      expiresAt: '2026-12-11T14:35:00.000Z',
      status: 'complete',
      seenAt: null,
      confirmedAt: null,
      manual: true,
      receivedAtoms: null,
      note: 'Marked paid by you — cash in the drawer',
    },
    {
      id: 'inv_20261211_b',
      receiptNumber: '2026-12-11-002',
      walletId: 'acct_front',
      walletLabel: 'Front counter',
      address: EXPECTED['acct_front']![1]!,
      index: 1,
      amountAtoms: '850000',
      amountMinor: '7950',
      currency: 'EUR',
      rateMinorPerCoin: '9352941',
      rateAt: '2026-12-11T09:40:00.000Z',
      lines: [
        { name: 'Filter coffee', quantity: 2, unitAtoms: '310000', unitMinor: '2900' },
        { name: 'Croissant', quantity: 1, unitAtoms: '230000', unitMinor: '2150' },
      ],
      createdAt: '2026-12-11T09:40:00.000Z',
      expiresAt: '2026-12-11T09:55:00.000Z',
      status: 'seen',
      seenAt: '2026-12-11T09:41:12.000Z',
      confirmedAt: null,
      manual: false,
      receivedAtoms: '850000',
      note: 'Table 3',
    },
    {
      id: 'inv_20261211_a',
      receiptNumber: '2026-12-11-001',
      walletId: 'acct_front',
      walletLabel: 'Front counter',
      address: EXPECTED['acct_front']![0]!,
      index: 0,
      amountAtoms: '2500000',
      amountMinor: '23380',
      currency: 'EUR',
      rateMinorPerCoin: '9352000',
      rateAt: '2026-12-11T08:12:00.000Z',
      lines: [
        { name: 'Two flat whites + cake', quantity: 1, unitAtoms: '2500000', unitMinor: '23380' },
      ],
      createdAt: '2026-12-11T08:12:00.000Z',
      expiresAt: '2026-12-11T08:27:00.000Z',
      status: 'complete',
      seenAt: '2026-12-11T08:13:40.000Z',
      confirmedAt: '2026-12-11T08:32:10.000Z',
      manual: false,
      receivedAtoms: '2500000',
      note: '',
    },
    {
      id: 'inv_20261210_a',
      receiptNumber: '2026-12-10-001',
      walletId: 'acct_front',
      walletLabel: 'Front counter',
      address: EXPECTED['acct_front']![2]!,
      index: 2,
      amountAtoms: '1760000',
      amountMinor: '16400',
      currency: 'EUR',
      rateMinorPerCoin: '9318181',
      rateAt: '2026-12-10T15:05:00.000Z',
      lines: [
        { name: 'Grinder burr set', quantity: 1, unitAtoms: '1760000', unitMinor: '16400' },
      ],
      createdAt: '2026-12-10T15:05:00.000Z',
      expiresAt: '2026-12-10T15:20:00.000Z',
      status: 'complete',
      seenAt: '2026-12-10T15:06:02.000Z',
      confirmedAt: '2026-12-10T15:28:44.000Z',
      manual: false,
      receivedAtoms: '1760000',
      note: '',
    },
  ];

  const ledger: WireLedgerLike = {
    version: 1,
    items: [
      {
        id: 'item_espresso',
        name: 'Espresso',
        category: 'Coffee',
        priceMinor: '250',
        priceCurrency: 'FIAT',
        active: true,
        sort: 0,
        taxBps: 1900,
      },
      {
        id: 'item_beans',
        name: 'Beans 250 g',
        category: 'Retail',
        priceMinor: '1120',
        priceCurrency: 'FIAT',
        active: true,
        sort: 1,
        taxBps: 700,
      },
    ],
    invoices,
    requests: [],
    books: {
      acct_front: { next: 3, reserved: [], used: [0, 1, 2] },
      acct_demo: { next: 2, reserved: [1], used: [0] },
    },
    watches: [],
    anchors: [],
    refunds: [],
  };

  // The day close is computed from the ledger's own wire shape, exactly as the app reads it
  // back, so the stored fingerprint is a real one and the drill can recompute it after restore.
  const typed = fromWire(ledger as unknown as Parameters<typeof fromWire>[0]);
  const closedDate = '2026-12-10';
  ledger.closures = [
    {
      date: closedDate,
      at: '2026-12-10T19:05:00.000Z',
      fingerprint: dayFingerprint(typed, closedDate),
    },
  ];

  // A hash-chained shift log: two counters handed over and returned, then the PIN set.
  let shifts = emptyLog();
  shifts = await appendEvent(shifts, {
    kind: 'open',
    accountId: 'acct_front',
    accountLabel: 'Front counter',
    staff: 'Ana',
    at: '2026-12-11T07:55:00.000Z',
  });
  shifts = await appendEvent(shifts, {
    kind: 'return',
    accountId: 'acct_front',
    accountLabel: 'Front counter',
    staff: 'Ana',
    at: '2026-12-11T13:00:00.000Z',
  });
  shifts = await appendEvent(shifts, {
    kind: 'open',
    accountId: 'acct_front',
    accountLabel: 'Front counter',
    staff: 'Ben',
    at: '2026-12-11T13:05:00.000Z',
  });
  shifts = await appendEvent(shifts, {
    kind: 'return',
    accountId: 'acct_front',
    accountLabel: 'Front counter',
    staff: 'Ben',
    at: '2026-12-11T18:20:00.000Z',
  });
  shifts = await appendEvent(shifts, {
    kind: 'handoff',
    accountId: 'acct_demo',
    accountLabel: 'Training counter',
    staff: 'Ben',
    at: '2026-12-11T18:21:00.000Z',
  });
  shifts = await appendEvent(shifts, {
    kind: 'pin-set',
    accountId: null,
    accountLabel: null,
    staff: 'Ana',
    at: '2026-12-11T18:22:00.000Z',
  });

  return {
    accounts,
    activeAccountId: 'acct_front',
    pinHash: 'pbkdf2$310000$c2FsdHktc2FsdA==$aGFzaC1oYXNo',
    shifts,
    ledger,
    settings: {
      ...DEFAULT_SETTINGS,
      businessName: 'Kaffee & Kabel',
      currency: 'EUR',
      taxBps: 1900,
      taxInclusive: true,
      tipPresetsBps: [0, 500, 1000, 1500],
      receiptFooter: 'Danke — bis morgen.',
      autoRate: false,
      staff: [
        { name: 'Ana', walletId: 'acct_front' },
        { name: 'Ben', walletId: 'acct_demo' },
      ],
      onboardedAt: '2026-11-02T10:06:00.000Z',
      // Sanitiser-shaped PIN pair (16-hex salt, 64-hex hash), so a read-back is not nulled.
      pinSalt: 'a1b2c3d4e5f60718',
      pinHash: '5f4dcc3b5aa765d61d8327deb882cf99a1b2c3d4e5f60718293a4b5c6d7e8f90',
      lockAfterMinutes: 5,
    },
    app: 'slip',
    savedAt: '2026-12-11T18:30:00.000Z',
  };
}

/** Normalised JSON: key order and object identity are irrelevant, values are not. */
const json = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const EMPTY_TILL = json({
  accounts: [] as CounterAccount[],
  activeAccountId: null,
  pinHash: null,
  shifts: { version: 1, events: [] } as ShiftLog,
  ledger: { version: 1, items: [], invoices: [], requests: [], books: {}, watches: [], anchors: [], refunds: [] },
});

let shop: DrillState;
let file: string;
let primary: RestoreResult;

beforeAll(async () => {
  shop = await buildShop();
  // The fixture must be internally honest before it is used as an oracle.
  expect((await verifyLog(shop.shifts)).ok).toBe(true);
  expect(shop.ledger.closures).toHaveLength(1);
  file = await createBackup(shop, PASSPHRASE);
  // One restore, read by both the identity check and the determinism check: a 310k-iteration
  // PBKDF2 is deliberately slow, so the drill does not pay for it twice for the same answer.
  primary = await restoreBackup(file, PASSPHRASE);
});

describe('backup drill: export, wipe, restore', () => {
  it('describes the sealed file from its header alone, with no plaintext in it', () => {
    // The oracle is real address material, not strings: BTC mainnet native segwit, signet
    // legacy — and the same key on another network gives a different address.
    expect(EXPECTED['acct_front']).toHaveLength(3);
    expect(EXPECTED['acct_demo']).toHaveLength(2);
    expect(EXPECTED['acct_front']![0]).toMatch(/^bc1q/);
    expect(EXPECTED['acct_demo']![0]).toMatch(/^[mn]/);
    expect(deriveAt({ ...FRONT_KEY, networkId: 'btc-signet' }, 0)).not.toBe(
      EXPECTED['acct_front']![0],
    );

    const info = describeBackup(file);

    expect(info.format).toBe('slip-backup');
    expect(info.version).toBe(1);
    expect(info.encrypted).toBe(true);
    expect(info.bytes).toBe(new TextEncoder().encode(file).length);
    expect(Number.isNaN(Date.parse(info.createdAt))).toBe(false);
    // describeBackup exposes header fields only — no counts. This is the whole API surface.
    expect(Object.keys(info).sort()).toEqual(
      ['bytes', 'createdAt', 'encrypted', 'format', 'version'].sort(),
    );

    for (const secret of [XPUB_FRONT, XPUB_DEMO, EXPECTED['acct_front']![0]!, 'Kaffee & Kabel', 'Front counter']) {
      expect(file).not.toContain(secret);
    }
  });

  it('restores the shop into an empty till, identical in every merchant-visible respect', async () => {
    expect(EMPTY_TILL.accounts).toHaveLength(0);
    expect(EMPTY_TILL.shifts.events).toHaveLength(0);

    const result = primary;
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);

    const back = result.state as DrillState;
    expect(result.version).toBe(1);
    expect(Number.isNaN(Date.parse(result.createdAt))).toBe(false);

    // 1. Whole payload: same normalised JSON, not object identity.
    expect(json(back)).toEqual(json(shop));

    // 2. Counters: ids, labels and xpub material.
    expect(back.accounts.map((a) => a.id)).toEqual(shop.accounts.map((a) => a.id));
    expect(back.activeAccountId).toBe('acct_front');
    expect(back.pinHash).toBe(shop.pinHash);
    for (const restored of back.accounts) {
      const original = shop.accounts.find((a) => a.id === restored.id)!;
      expect(restored.xpub).toBe(original.xpub);
      expect(restored.networkId).toBe(original.networkId);
      expect(restored.scriptType).toBe(original.scriptType);
      expect(restored.coin).toBe(original.coin);
    }

    // 3. Addresses: re-derived from the RESTORED keys, matched against the pre-backup oracle.
    //    A restore that kept the xpub but lost the network/script type fails here.
    for (const restored of back.accounts) {
      const expected = EXPECTED[restored.id]!;
      expect(restored.firstAddress).toBe(expected[0]);
      expect(deriveAt(restored, 0)).toBe(expected[0]);
      expect(deriveAt(restored, 1)).toBe(expected[1]);
    }
    // And the sales still point at those exact derived addresses.
    for (const invoice of back.ledger.invoices) {
      if (invoice.index === null) continue;
      expect(invoice.address).toBe(EXPECTED[invoice.walletId]![invoice.index]);
    }

    // 4. Sales: same ids, amounts, statuses, manual flags and ORDER.
    const sales = (l: WireLedgerLike) =>
      l.invoices.map((i) => [i.id, i.receiptNumber, i.status, i.amountAtoms, i.amountMinor, i.manual]);
    expect(sales(back.ledger)).toEqual(sales(shop.ledger));
    expect(back.ledger.invoices.map((i) => i.id)).toEqual([
      'inv_20261211_d',
      'inv_20261211_c',
      'inv_20261211_b',
      'inv_20261211_a',
      'inv_20261210_a',
    ]);
    expect(back.ledger.invoices.map((i) => i.status)).toEqual([
      'awaiting',
      'complete',
      'seen',
      'complete',
      'complete',
    ]);
    // Index books came back too, so the till will not reuse an address after a restore.
    expect(back.ledger.books).toEqual(shop.ledger.books);

    // 5. Shift log: same events, chain still verifies, both shifts still closed.
    expect(back.shifts).toEqual(shop.shifts);
    expect((await verifyLog(back.shifts)).ok).toBe(true);
    const shiftsBack = staffSummary(back.shifts);
    expect(shiftsBack).toEqual(staffSummary(shop.shifts));
    expect(shiftsBack.filter((s) => s.endedAt !== null).length).toBeGreaterThanOrEqual(2);

    // 6. Day close: same record AND the fingerprint still matches the restored books.
    expect(back.ledger.closures).toEqual(shop.ledger.closures);
    const typedBack = fromWire(back.ledger as unknown as Parameters<typeof fromWire>[0]);
    expect(dayFingerprint(typedBack, '2026-12-10')).toBe(shop.ledger.closures![0]!.fingerprint);

    // 7. The restored books are structurally valid, not merely byte-equal.
    expect(validLedger(back.ledger)).toBe(true);
    expect(back.settings.businessName).toBe('Kaffee & Kabel');
  });

  it('rebuilds a usable till in an empty in-memory store, through the app’s own read paths', async () => {
    const result = primary;
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    const back = result.state as DrillState;

    // A temporary store object standing in for the device's storage: nothing global is touched.
    const cells = new Map<string, string>();
    const store = {
      getItem: (key: string) => cells.get(key) ?? null,
      setItem: (key: string, value: string) => {
        cells.set(key, value);
      },
    };
    expect(store.getItem('slip.ledger.v1')).toBeNull();

    const repo = createLedger(store);
    expect(repo.load().invoices).toHaveLength(0);

    // Write what the restore screen writes, then read it back as the till would.
    repo.save(fromWire(back.ledger as unknown as Parameters<typeof fromWire>[0]));
    const loaded = repo.load();
    expect(loaded.invoices.map((i) => [i.id, i.amountAtoms, i.status, i.manual])).toEqual([
      ['inv_20261211_d', 45000n, 'awaiting', false],
      ['inv_20261211_c', 120000n, 'complete', true],
      ['inv_20261211_b', 850000n, 'seen', false],
      ['inv_20261211_a', 2500000n, 'complete', false],
      ['inv_20261210_a', 1760000n, 'complete', false],
    ]);
    expect(loaded.closures).toEqual(shop.ledger.closures);
    expect(dayFingerprint(loaded, '2026-12-10')).toBe(shop.ledger.closures![0]!.fingerprint);

    // Settings take the same path: written to the temporary store, read back intact.
    saveSettings(store, back.settings);
    const readSettings = loadSettings(store);
    expect(readSettings.warnings).toEqual([]);
    expect(json(readSettings.settings)).toEqual(json(shop.settings));
  });

  it('fails a wrong passphrase with a reason and leaks no plaintext or partial state', async () => {
    const result = await restoreBackup(file, 'wrong horse battery staple');

    expect(result.ok).toBe(false);
    expect('state' in result).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe('passphrase is wrong, or the file is damaged');
    const surface = JSON.stringify(result);
    for (const secret of [XPUB_FRONT, XPUB_DEMO, EXPECTED['acct_front']![0]!, 'Kaffee & Kabel', 'Front counter']) {
      expect(surface).not.toContain(secret);
    }
  });

  it('fails a ciphertext with one flipped base64 character, cleanly', async () => {
    const env = JSON.parse(file) as { ciphertext: string } & Record<string, unknown>;
    const mid = Math.floor(env.ciphertext.length / 2);
    const original = env.ciphertext[mid]!;
    const replacement = original === 'A' ? 'B' : 'A';
    const tampered = JSON.stringify({
      ...env,
      ciphertext:
        env.ciphertext.slice(0, mid) + replacement + env.ciphertext.slice(mid + 1),
    });

    const result = await restoreBackup(tampered, PASSPHRASE);
    expect(result.ok).toBe(false);
    expect('state' in result).toBe(false);
    if (!result.ok) expect(result.error).toBe('passphrase is wrong, or the file is damaged');
  });

  it('fails a truncated file, cleanly', async () => {
    const truncated = file.slice(0, Math.floor(file.length * 0.6));

    const result = await restoreBackup(truncated, PASSPHRASE);
    expect(result.ok).toBe(false);
    expect('state' in result).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('this is not a slip backup file — it is not valid JSON');
    }
  });

  it('is deterministic: two restores of the same text are identical', async () => {
    const first = primary;
    const second = await restoreBackup(file, PASSPHRASE);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) return;

    expect(json(second.state)).toEqual(json(first.state));
    expect(second.createdAt).toBe(first.createdAt);
    expect(json(first.state)).toEqual(json(shop));
  });
});

/**
 * The gap the crypto tests could not see: the file the Backup *page* writes.
 *
 * `Backup.tsx` used to assemble the backup object by hand and it omitted `slip.settings.v1`, while
 * the page above it promised "your wallets, settings and staff log, in one file". The sealed file
 * round-tripped settings perfectly (this drill proves that above) — nothing asked the UI to put them
 * in. The list now lives in `assembleBackupState`, so this test can hold the promise to the byte.
 */
describe('the file the Backup page writes carries what the page promises', () => {
  class MemoryStore implements KeyValueStore {
    private readonly map = new Map<string, string>();
    getItem(key: string): string | null {
      return this.map.get(key) ?? null;
    }
    setItem(key: string, value: string): void {
      this.map.set(key, value);
    }
    removeItem(key: string): void {
      this.map.delete(key);
    }
  }

  const SHOP = { ...DEFAULT_SETTINGS, businessName: 'Café Front', currency: 'EUR', taxBps: 1900 };

  function merchantStore(): KeyValueStore {
    const store = new MemoryStore();
    const repo = createRepository(store);
    const draft = validateAccountInput({
      xpub: XPUB_FRONT,
      label: 'Front counter',
      networkId: 'btc-mainnet',
      coin: 'btc',
    });
    if (!draft.ok) throw new Error(`fixture draft refused: ${draft.error}`);
    repo.addAccount(draft);
    repo.setPin('a-pin-hash');
    saveSettings(store, SHOP);
    store.setItem(
      LEDGER_KEY,
      JSON.stringify({
        version: 1,
        items: [],
        invoices: [],
        requests: [],
        books: {},
        watches: [],
        anchors: [],
        refunds: [],
      }),
    );
    return store;
  }

  it('puts the shop settings in the file, not just in the promise', () => {
    const state = assembleBackupState(merchantStore(), {
      shifts: emptyLog(),
      recoverySale: null,
      recoveryWrites: {},
      savedAt: '2026-12-12T00:00:00.000Z',
    });
    expect(state.settings?.currency).toBe('EUR');
    expect(state.settings?.taxBps).toBe(1900);
    expect(state.settings?.businessName).toBe('Café Front');
    expect(state.ledger).toBeDefined();
    expect(state.accounts).toHaveLength(1);
    expect(state.pinHash).toBe('a-pin-hash');
  });

  it('and a real restore brings the currency back, not the default', async () => {
    const state = assembleBackupState(merchantStore(), {
      shifts: emptyLog(),
      recoverySale: null,
      recoveryWrites: {},
    });
    const text = await createBackup(state, PASSPHRASE);
    const restored = await restoreBackup(text, PASSPHRASE);
    expect(restored.ok, restored.ok ? '' : restored.error).toBe(true);
    const sealed = (restored as Extract<RestoreResult, { ok: true }>).state as DrillState;

    const fresh = new MemoryStore();
    expect(loadSettings(fresh).settings.currency).toBe('USD');
    saveSettings(fresh, sealed.settings);
    expect(loadSettings(fresh).settings.currency).toBe('EUR');
    expect(loadSettings(fresh).settings.taxBps).toBe(1900);
  });

  it('says nothing about settings when the shop has none, rather than inventing defaults', () => {
    // A shop that never saved settings must not have defaults written into its file: on restore
    // that would silently overwrite whatever the device already had.
    const bare = new MemoryStore();
    const state = assembleBackupState(bare, {
      shifts: emptyLog(),
      recoverySale: null,
      recoveryWrites: {},
    });
    expect('settings' in state).toBe(false);
  });
});
