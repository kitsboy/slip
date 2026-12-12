/**
 * The one rule, mechanically: slip never accepts spending material.
 *
 * A review habit cannot hold this rule — every new field, every new paste target is a chance to leak
 * a key into the browser. These tests walk every private format through the same door a merchant uses
 * (`validateAccountInput`, `parseDescriptor`, `assertNotSecret`) and require the *loud* refusal, not
 * whatever message the grammar happens to produce next.
 */
import { describe, expect, it } from 'vitest';
import { assertNotSecret, SecretRefused } from '../src/core/keys';
import { parseDescriptor } from '../src/core/descriptors';
import { validateAccountInput, type AccountDraft } from '../src/core/accounts';

const XPRV =
  'xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi';
const ZPUB =
  'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';
const WIF = '5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ';
const HEX32 = '0c28fca386c7a227600b2fe50b7cae11ec86d3bf1fbe471be89827e19d72aa1d';
const PHRASE =
  'legal winner thank year wave sausage worth useful legal winner thank yellow';

const draft = (xpub: string): AccountDraft => ({
  xpub,
  label: 'Front counter',
  networkId: 'btc-mainnet',
  coin: 'btc',
});

const refusal = (d: AccountDraft): string => {
  const r = validateAccountInput(d);
  expect(r.ok, `expected a refusal for ${d.xpub.slice(0, 12)}…`).toBe(false);
  return r.ok ? '' : r.error;
};

describe('private material is named, not parsed', () => {
  it('refuses every private extended-key prefix slip can meet', () => {
    for (const prefix of ['xprv', 'yprv', 'zprv', 'tprv', 'uprv', 'vprv', 'Ltpv', 'Mtpv']) {
      // Same version bytes as the fixture xprv; the prefix is what the guard reads.
      expect(() => assertNotSecret(prefix + XPRV.slice(4))).toThrowError(SecretRefused);
    }
  });

  it('names the kind, so the message can say what was refused', () => {
    const cases: Array<[string, string]> = [
      [XPRV, 'extended private key'],
      [WIF, 'WIF private key'],
      [HEX32, 'hex private key'],
      [PHRASE, 'seed phrase'],
    ];
    for (const [secret, kind] of cases) {
      try {
        assertNotSecret(secret);
        throw new Error(`accepted ${kind}`);
      } catch (e) {
        expect(e).toBeInstanceOf(SecretRefused);
        expect((e as SecretRefused).kind).toBe(kind);
      }
    }
  });

  it('refuses a private key hiding inside a descriptor, with the loud message', () => {
    // `wpkh(xprv…/0/*)` starts with "wpkh", so a whole-string prefix check never fires. Before this
    // guard the merchant saw "hardened derivation step…" — a grammar complaint about their private key.
    for (const d of [`wpkh(${XPRV}/0/*)`, `tr(${XPRV}/0/*)`, `sh(wpkh(${XPRV}/0/*))`]) {
      const error = refusal(draft(d));
      expect(error).toMatch(/refused: that is a private key/);
      expect(error).not.toMatch(/hardened derivation/);
      const parsed = parseDescriptor(d, 'btc-mainnet');
      expect(parsed.ok).toBe(false);
      expect(parsed.ok ? '' : parsed.error).toMatch(/refused: that is a private key/);
    }
  });

  it('refuses each format at the merchant-facing entry point', () => {
    for (const secret of [XPRV, WIF, HEX32, PHRASE]) {
      expect(refusal(draft(secret))).toMatch(/refused: that is (a private key|a recovery phrase)/);
    }
  });

  it('never echoes the material back in the refusal', () => {
    for (const secret of [XPRV, WIF, HEX32]) {
      const error = refusal(draft(secret));
      expect(error).not.toContain(secret.slice(0, 20));
      expect(error).not.toContain(secret.slice(-20));
    }
  });
});

describe('public material still gets through', () => {
  it('accepts a public account xpub', () => {
    const r = validateAccountInput(draft(ZPUB));
    expect(r.ok, r.ok ? '' : r.error).toBe(true);
  });

  it('accepts a public descriptor', () => {
    const r = validateAccountInput(draft(`wpkh(${ZPUB}/0/*)`));
    expect(r.ok, r.ok ? '' : r.error).toBe(true);
  });

  it('over-refuses a 12-word sentence, by design, and says so', () => {
    // Documented in keys.ts: on key-material fields, refusing a harmless sentence costs a retry while
    // accepting a phrase costs the merchant their money. The test pins the trade, not the phrasing.
    const sentence = 'open nine till five every single weekday here beside postal avenue station';
    expect(() => assertNotSecret(sentence)).toThrowError(SecretRefused);
  });
});
