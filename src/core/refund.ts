/**
 * Refunds, end to end — minus the one part slip cannot do.
 *
 * slip holds no keys and watches only the merchant's own addresses. It cannot sign, cannot
 * broadcast, and does not watch for an outgoing transaction. So this module does exactly two
 * things, and the words it produces say only those two things:
 *
 *  1. It builds the INSTRUCTION: how much of which coin is still owed, and a BIP-21 link the
 *     merchant can open in their own wallet app. The wallet pays; slip never does.
 *  2. It RECORDS what the merchant says they refunded, capped at what was actually received, so
 *     the books cannot show a refund larger than the money that came in.
 *
 * Every sentence here is written for a screen a merchant reads at a counter. "Sent", "paid back"
 * and "refunded by slip" are absent on purpose: a record is not a payment, and a shop that
 * confuses the two at audit has a story it cannot prove.
 */

import { formatCoinAmount } from './money';
import type { Coin } from './network';
import { paymentUri } from './qr';
import type { SaleRow } from './history';

export interface RefundSettings {
  /** Used to name the shop in the instruction; the wallet link carries the reference instead. */
  readonly businessName: string;
}

export interface RefundDestination {
  /** Where the customer asked for the money. slip has no way to know this, so it is supplied. */
  readonly address: string;
  /** The chain the address belongs to. Checked against the sale; never inferred from the text. */
  readonly coin?: Coin;
}

const COIN_WORD: Readonly<Record<Coin, string>> = { btc: 'Bitcoin', ltc: 'Litecoin' };

function fail(reason: string): never {
  throw new Error(reason);
}

function money(atoms: bigint, coin: Coin): string {
  return formatCoinAmount(atoms, coin);
}

/**
 * A sale counts as paid only when it completed. A `SaleRow` built by `dayClose` carries no status
 * because that function only selects completed invoices — the CSV exporter already reads
 * `status ?? 'complete'`, and this reads it the same way so the two cannot disagree.
 */
export function isPaidSale(sale: SaleRow): boolean {
  return (sale.status ?? 'complete') === 'complete';
}

/**
 * What the wallet actually holds for this sale, in atoms.
 *
 * Three cases, kept distinct because they cap a refund differently:
 *  - `null` / `undefined` — nobody looked; the merchant accepted the sale, so the ask is the
 *    honest ceiling;
 *  - a number below the ask — partial money is real money, and it caps the refund lower;
 *  - a number above the ask — the overpayment is real too, and it may be returned in full.
 *
 * `checked` lets a caller who has just looked at the wallet supply a fresher figure than the row
 * holds; it wins over the stored value, never over reality.
 */
export function receivedAtomsOf(sale: SaleRow, checked?: bigint): bigint {
  const seen = checked !== undefined ? checked : sale.receivedAtoms;
  if (seen === null || seen === undefined) return sale.atoms;
  return seen > 0n ? seen : 0n;
}

/**
 * The amount the sale itself is worth for refund purposes: the ask, or all of it if less arrived.
 * Money above the ask is not part of the sale, so it does not inflate the default refund.
 */
export function refundBaseAtoms(sale: SaleRow, checked?: bigint): bigint {
  const received = receivedAtomsOf(sale, checked);
  return received < sale.atoms ? received : sale.atoms;
}

function recordedAtoms(sale: SaleRow): bigint {
  return sale.refundedAtoms > 0n ? sale.refundedAtoms : 0n;
}

/** What the sale still owes back: the sale's base amount minus what is already recorded. */
export function remainingAtoms(sale: SaleRow): bigint {
  const base = refundBaseAtoms(sale);
  const done = recordedAtoms(sale);
  return done >= base ? 0n : base - done;
}

/**
 * The hard ceiling on any further refund: everything received, minus everything recorded.
 * For an ordinary sale this equals `remainingAtoms`; they differ only when the customer paid
 * more than the ask, where the extra is refundable but is not part of the sale.
 */
export function refundableAtoms(sale: SaleRow, checked?: bigint): bigint {
  const received = receivedAtomsOf(sale, checked);
  const done = recordedAtoms(sale);
  return done >= received ? 0n : received - done;
}

// ---------------------------------------------------------------------------
// Status — data the UI prints verbatim
// ---------------------------------------------------------------------------

export type RefundState =
  | 'not-payable'
  | 'owed'
  | 'partly-recorded'
  | 'fully-recorded'
  | 'over-refund-refused';

export type RefundTone = 'neutral' | 'warn' | 'done' | 'bad';

export interface RefundStatus {
  readonly state: RefundState;
  /** The heading the UI prints, exactly. */
  readonly label: string;
  /** The sentence under it, exactly. */
  readonly detail: string;
  readonly tone: RefundTone;
  readonly paid: boolean;
  readonly refundedAtoms: bigint;
  readonly receivedAtoms: bigint;
  readonly baseAtoms: bigint;
  readonly remainingAtoms: bigint;
  /** Set only for `over-refund-refused`: the same sentence `applyRefund` throws. */
  readonly refusal: string | null;
}

/** Why a refund cannot be built at all, or null when it can. */
function unpaidReason(sale: SaleRow): string | null {
  if (!isPaidSale(sale)) {
    return `this sale was not paid (${sale.status ?? 'unknown'}), so there is nothing to refund`;
  }
  if (refundBaseAtoms(sale) <= 0n) {
    return 'nothing was received on this sale, so there is nothing to refund';
  }
  return null;
}

function refusalFor(sale: SaleRow, attempt: bigint, received: bigint, room: bigint): string {
  const head = `Refused: ${money(attempt, sale.coin)} is more than the ${money(
    received,
    sale.coin,
  )} received on this sale.`;
  const tail =
    room > 0n
      ? `${money(room, sale.coin)} can still be recorded.`
      : 'Nothing more can be recorded.';
  return `${head} ${tail}`;
}

/**
 * The honest state of a refund, as data.
 *
 * `attemptAtoms` is optional and only ever used to answer "what happens if I record this?" — an
 * amount above the ceiling produces the `over-refund-refused` state without changing anything.
 * The stored row is never consulted for that attempt, so deriving a status has no side effects.
 */
export function refundStatus(sale: SaleRow, attemptAtoms?: bigint): RefundStatus {
  const paid = isPaidSale(sale);
  const received = receivedAtomsOf(sale);
  const base = refundBaseAtoms(sale);
  const done = recordedAtoms(sale);
  const remaining = remainingAtoms(sale);
  const room = refundableAtoms(sale);
  const common = {
    paid,
    refundedAtoms: done,
    receivedAtoms: received,
    baseAtoms: base,
    remainingAtoms: remaining,
  };

  if (!paid || base <= 0n) {
    return {
      ...common,
      state: 'not-payable',
      tone: 'neutral',
      refusal: null,
      label: 'Not refundable',
      detail: paid
        ? 'Nothing was received on this sale, so there is nothing to refund.'
        : `This sale was not paid (${sale.status ?? 'unknown'}), so there is nothing to refund.`,
    };
  }

  const attempt = attemptAtoms !== undefined && attemptAtoms > 0n ? attemptAtoms : null;
  if (attempt !== null && attempt > room) {
    return {
      ...common,
      state: 'over-refund-refused',
      tone: 'bad',
      refusal: refusalFor(sale, attempt, received, room),
      label: 'Over-refund refused',
      detail:
        done > 0n
          ? `Nothing new was recorded — ${money(done, sale.coin)} of ${money(
              base,
              sale.coin,
            )} stays on the books.`
          : 'Nothing was recorded.',
    };
  }

  if (done <= 0n) {
    return {
      ...common,
      state: 'owed',
      tone: 'warn',
      refusal: null,
      label: 'Refund owed',
      detail: `Nothing recorded yet — ${money(remaining, sale.coin)} still to refund.`,
    };
  }

  if (done >= base) {
    return {
      ...common,
      state: 'fully-recorded',
      tone: 'done',
      refusal: null,
      label: 'Refund fully recorded',
      detail: `All ${money(
        base,
        sale.coin,
      )} of this sale is recorded as refunded. slip did not move any money.`,
    };
  }

  return {
    ...common,
    state: 'partly-recorded',
    tone: 'warn',
    refusal: null,
    label: 'Refund partly recorded',
    detail: `${money(done, sale.coin)} of ${money(
      base,
      sale.coin,
    )} recorded — ${money(remaining, sale.coin)} still to refund.`,
  };
}

// ---------------------------------------------------------------------------
// Recording a refund
// ---------------------------------------------------------------------------

export interface ApplyRefundOptions {
  /**
   * What the merchant's wallet holds, when they have just checked and the stored row does not
   * say. Only ever lowers the ceiling: a stale row plus a typed number can never record more
   * than the number that was actually seen.
   */
  readonly receivedAtoms?: bigint;
}

export interface RefundApplication {
  /** The row as it should now be shown, with the refund folded in. The input is not mutated. */
  readonly sale: SaleRow;
  /** The amount this call added — always positive, never a rounded figure. */
  readonly appliedAtoms: bigint;
  readonly status: RefundStatus;
}

/**
 * Records a refund against a sale, refusing anything the money cannot cover.
 *
 * The refund is CAPPED, not trimmed: an amount above the ceiling is refused with the received
 * figure in the message. Silently lowering it would invent a number the merchant never typed,
 * which is the same class of lie as a rounded total.
 */
export function applyRefund(
  sale: SaleRow,
  atoms: bigint,
  opts: ApplyRefundOptions = {},
): RefundApplication {
  const unpaid = unpaidReason(sale);
  if (unpaid !== null) fail(unpaid);

  if (typeof atoms !== 'bigint' || atoms <= 0n) {
    fail('a refund needs a whole, positive number of atoms; nothing was recorded');
  }

  const received = receivedAtomsOf(sale, opts.receivedAtoms);
  const done = recordedAtoms(sale);
  const room = received > done ? received - done : 0n;
  if (atoms > room) fail(refusalFor(sale, atoms, received, room));

  const total = done + atoms;
  const next: SaleRow = {
    ...sale,
    refundedAtoms: total,
    netAtoms: sale.atoms > total ? sale.atoms - total : 0n,
  };

  return { sale: next, appliedAtoms: atoms, status: refundStatus(next) };
}

// ---------------------------------------------------------------------------
// The instruction the merchant's wallet acts on
// ---------------------------------------------------------------------------

export interface RefundRequest {
  /** The receipt number if the sale has one, otherwise the invoice id. Short and printable. */
  readonly reference: string;
  readonly coin: Coin;
  readonly atoms: bigint;
  /** The amount in the coin's own words: "12,000 sats" or "0.0012 LTC". */
  readonly amountText: string;
  /** Short text carried beside the payment and printed on the record. */
  readonly memo: string;
  /** A BIP-21 link for the merchant's own wallet app, or null until a destination is supplied. */
  readonly uri: string | null;
  /** Why no link could be built. Null when `uri` is present. */
  readonly uriNote: string | null;
  /** True when a human marked the sale paid; the request says so rather than implying slip saw it. */
  readonly manual: boolean;
  /** The shipped wording for a manual sale, or null for an observed one. */
  readonly basisNote: string | null;
  /** One sentence a merchant can read out loud. It never claims slip moved money. */
  readonly instruction: string;
  readonly status: RefundStatus;
}

/**
 * Builds the exact instruction for a refund: amount, coin, link, memo.
 *
 * Refuses a sale that did not complete, a sale with nothing received, and a sale already fully
 * recorded — each with a sentence a person can act on. A zero-value request is never returned,
 * because a wallet-opening a "refund 0" link is how a till teaches the wrong lesson quietly.
 */
export function refundRequest(
  sale: SaleRow,
  settings: RefundSettings,
  destination?: RefundDestination,
): RefundRequest {
  const unpaid = unpaidReason(sale);
  if (unpaid !== null) fail(unpaid);

  const atoms = remainingAtoms(sale);
  if (atoms <= 0n) {
    fail(
      `nothing remains to refund: ${money(recordedAtoms(sale), sale.coin)} of ${money(
        refundBaseAtoms(sale),
        sale.coin,
      )} is already recorded`,
    );
  }

  if (destination !== undefined) {
    if (destination.address.trim().length === 0) {
      fail("a refund needs the customer's address; slip will not invent one");
    }
    if (destination.coin !== undefined && destination.coin !== sale.coin) {
      fail(
        `a ${COIN_WORD[sale.coin]} refund needs a ${COIN_WORD[sale.coin]} address, not a ${
          COIN_WORD[destination.coin]
        } one`,
      );
    }
  }

  const reference = sale.receiptNumber ?? sale.id;
  const memo = `refund ${reference}`;
  const uri =
    destination === undefined
      ? null
      : paymentUri(sale.coin === 'ltc' ? 'litecoin' : 'bitcoin', {
          address: destination.address,
          // The only place atoms become a coin-decimal string; integer maths inside paymentUri.
          amountSats: atoms,
          label: memo,
        });
  const uriNote =
    uri === null
      ? 'slip has no customer address, so it cannot build a wallet link; add the one you were given.'
      : null;

  const shop = settings.businessName || 'slip';
  const amountText = money(atoms, sale.coin);
  const coinWord = COIN_WORD[sale.coin];
  const instruction =
    destination === undefined
      ? `Refund ${amountText} of ${coinWord} owed by ${shop}. Add the customer's address to make a wallet link — slip never moves money itself.`
      : `Refund ${amountText} of ${coinWord} from ${shop} to ${destination.address}. Open the link in your own wallet app — slip only records it.`;

  return {
    reference,
    coin: sale.coin,
    atoms,
    amountText,
    memo,
    uri,
    uriNote,
    manual: sale.manual,
    basisNote: sale.manual ? 'Marked paid by merchant — not observed by slip' : null,
    instruction,
    status: refundStatus(sale),
  };
}
