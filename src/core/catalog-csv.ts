/**
 * Menu CSV — a shop's item list in and out as one plain table.
 *
 * Columns: name,price,category,emoji,tax_percent,currency. Price is a decimal in the chosen
 * currency (12.50 dollars, or 1200 sats); it is converted to integer minor units, never a float
 * in the ledger. Rows are checked by the same validator as any other item.
 */

import { validateItem, type CatalogItem, type CatalogItemInput } from './catalog';

export interface CsvParseResult {
  readonly items: CatalogItemInput[];
  readonly errors: ReadonlyArray<{ line: number; text: string }>;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function quote(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function itemsToCsv(items: readonly CatalogItem[]): string {
  const header = 'name,price,category,emoji,tax_percent,currency,barcode,stock,age_restricted,options';
  const rows = items.map((item) => {
    const currency = item.priceCurrency === 'SATS' ? 'SATS' : 'FIAT';
    const price = currency === 'SATS' ? item.priceMinor.toString() : (Number(item.priceMinor) / 100).toFixed(2);
    const tax = item.taxBps === undefined ? '' : (item.taxBps / 100).toFixed(2).replace(/\.00$/, '');
    const options = (item.options ?? [])
      .map((o) =>
        currency === 'SATS'
          ? `${o.name}:+${o.deltaMinor}`
          : `${o.name}:+${(Number(o.deltaMinor) / 100).toFixed(2)}`,
      )
      .join('|');
    return [
      item.name,
      price,
      item.category,
      item.emoji ?? '',
      tax,
      currency,
      item.barcode ?? '',
      item.stock === undefined ? '' : String(item.stock),
      item.ageRestricted === true ? 'yes' : '',
      options,
    ]
      .map(quote)
      .join(',');
  });
  return [header, ...rows].join('\n');
}

export interface MenuDiff {
  readonly added: string[];
  readonly changed: string[];
  readonly removed: string[];
  readonly unchanged: number;
}

function optionKey(options: readonly { name: string; deltaMinor: bigint }[] | undefined): string {
  return (options ?? []).map((o) => `${o.name}=${o.deltaMinor.toString()}`).join('|');
}

function sameItem(a: CatalogItem, b: CatalogItemInput): boolean {
  return (
    a.priceMinor === b.priceMinor &&
    a.priceCurrency === b.priceCurrency &&
    a.category === b.category &&
    (a.emoji ?? '') === (b.emoji ?? '') &&
    (a.taxBps ?? -1) === (b.taxBps ?? -1) &&
    (a.barcode ?? '') === (b.barcode ?? '') &&
    (a.stock ?? -1) === (b.stock ?? -1) &&
    (a.ageRestricted === true) === (b.ageRestricted === true) &&
    optionKey(a.options) === optionKey(b.options)
  );
}

/**
 * What a CSV import would change, by item name. Shown BEFORE the import button arms so a shop
 * can see it is replacing three items and adding forty, not the other way round.
 */
export function diffMenu(
  existing: readonly CatalogItem[],
  incoming: readonly CatalogItemInput[],
): MenuDiff {
  const key = (name: string) => name.trim().toLowerCase();
  const current = new Map(existing.map((item) => [key(item.name), item]));
  const next = new Map(incoming.map((item) => [key(item.name), item]));
  const added: string[] = [];
  const changed: string[] = [];
  const removed: string[] = [];
  let unchanged = 0;
  for (const [k, item] of next) {
    const old = current.get(k);
    if (!old) added.push(item.name);
    else if (!sameItem(old, item)) changed.push(item.name);
    else unchanged += 1;
  }
  for (const [k, item] of current) {
    if (!next.has(k)) removed.push(item.name);
  }
  return { added, changed, removed, unchanged };
}

/**
 * Merge a CSV into an existing menu: an item with the same name is updated in place (keeping
 * its id and sort order), a new name is appended, and existing items the CSV does not mention
 * stay untouched. This is what the preview's "changed" count promises; plain concatenation
 * would silently create two croissants instead.
 */
export function mergeMenu(
  existing: readonly CatalogItem[],
  incoming: readonly CatalogItemInput[],
  idFor: (item: CatalogItemInput, index: number) => string,
): CatalogItem[] {
  const next: CatalogItem[] = existing.map((item) => ({ ...item }));
  const byName = new Map(next.map((item, index) => [item.name.trim().toLowerCase(), index]));
  incoming.forEach((item, index) => {
    const key = item.name.trim().toLowerCase();
    const at = byName.get(key);
    if (at !== undefined) {
      const old = next[at]!;
      next[at] = { ...item, id: old.id, sort: old.sort, active: item.active !== false };
    } else {
      next.push({ ...item, id: idFor(item, index), sort: next.length, active: item.active !== false });
      byName.set(key, next.length - 1);
    }
  });
  return next;
}

export function parseItemsCsv(text: string): CsvParseResult {
  const items: CatalogItemInput[] = [];
  const errors: { line: number; text: string }[] = [];
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '');
  if (lines.length === 0) return { items, errors: [{ line: 0, text: 'paste a header row and at least one item' }] };
  for (let i = 0; i < lines.length; i += 1) {
    const cells = splitCsvLine(lines[i]!);
    const first = (cells[0] ?? '').toLowerCase();
    if (i === 0 && first === 'name') continue;
    const [
      name = '',
      priceText = '',
      category = '',
      emoji = '',
      taxText = '',
      currencyText = 'FIAT',
      barcode = '',
      stockText = '',
      ageText = '',
      optionsText = '',
    ] = cells;
    if (!name) {
      errors.push({ line: i + 1, text: 'name is empty' });
      continue;
    }
    const currency = currencyText.toUpperCase() === 'SATS' ? 'SATS' : 'FIAT';
    let priceMinor: bigint;
    try {
      if (!/^\d+(\.\d{1,2})?$/.test(priceText)) throw new Error('bad price');
      priceMinor =
        currency === 'SATS'
          ? BigInt(priceText.split('.')[0] || '0')
          : BigInt(priceText.split('.')[0] || '0') * 100n + BigInt((priceText.split('.')[1] || '').padEnd(2, '0'));
    } catch {
      errors.push({ line: i + 1, text: `price "${priceText}" is not a number like 12.50` });
      continue;
    }
    let taxBps: number | undefined;
    if (taxText !== '') {
      const pct = Number(taxText);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        errors.push({ line: i + 1, text: `tax "${taxText}" must be between 0 and 100` });
        continue;
      }
      taxBps = Math.round(pct * 100);
    }
    const stock = stockText === '' ? undefined : Number(stockText);
    const parsedOptions = optionsText
      ? optionsText.split('|').map((part) => {
          const cut = part.lastIndexOf(':');
          const optName = (cut >= 0 ? part.slice(0, cut) : part).trim();
          const raw = (cut >= 0 ? part.slice(cut + 1) : '0').replace(/^\+/, '').trim();
          let deltaMinor = 0n;
          if (currency === 'SATS') deltaMinor = /^\d+$/.test(raw) ? BigInt(raw) : -1n;
          else if (/^\d+(\.\d{1,2})?$/.test(raw))
            deltaMinor =
              BigInt(raw.split('.')[0] || '0') * 100n +
              BigInt((raw.split('.')[1] || '').padEnd(2, '0'));
          else deltaMinor = -1n;
          return { name: optName, deltaMinor };
        })
      : undefined;
    const input: CatalogItemInput = {
      name,
      priceMinor,
      priceCurrency: currency,
      category: category || 'Menu',
      active: true,
      ...(emoji ? { emoji } : {}),
      ...(barcode ? { barcode } : {}),
      ...(taxBps !== undefined ? { taxBps } : {}),
      ...(stock !== undefined ? { stock } : {}),
      ...(ageText.toLowerCase() === 'yes' || ageText.toLowerCase() === 'true'
        ? { ageRestricted: true }
        : {}),
      ...(parsedOptions && parsedOptions.length > 0 ? { options: parsedOptions } : {}),
    };
    const check = validateItem(input);
    if (!check.ok) {
      errors.push({ line: i + 1, text: check.error });
      continue;
    }
    items.push(input);
  }
  if (items.length === 0 && errors.length === 0) errors.push({ line: 0, text: 'no item rows found' });
  return { items, errors };
}
