/**
 * Printable price list and shelf labels. Pure HTML, same styling as the A4 day sheet,
 * no external assets so it prints cleanly offline.
 */
import type { CatalogItem } from './catalog';
import type { ShopSettings } from './settings';

export function escapePrintHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch);
}

export function priceListHtml(items: ReadonlyArray<CatalogItem>, settings: ShopSettings): string {
  const active = items.filter((item) => item.active !== false).sort((a, b) => a.sort - b.sort);
  const rows = active
    .map((item) => {
      if (item.priceCurrency === 'SATS') {
        return `<tr><td>${escapePrintHtml(item.name)}</td><td class="r">${Number(item.priceMinor)} sats</td></tr>`;
      }
      const major = item.priceMinor / 100n;
      const cents = (item.priceMinor % 100n).toString().padStart(2, '0');
      return `<tr><td>${escapePrintHtml(item.name)}</td><td class="r">${settings.currency} ${major}.${cents}</td></tr>`;
    })
    .join('');
  const title = escapePrintHtml(settings.businessName || 'Price list');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title} — price list</title><style>
@page { size: A4; margin: 18mm }
body { font: 14px/1.5 system-ui, sans-serif; color: #000; background: #fff; margin: 0 }
h1 { font-size: 27px; margin: 0 0 4px } .sub { color: #333; margin-bottom: 20px }
table { width: 100%; border-collapse: collapse } td { padding: 8px 4px; border-bottom: 1px solid #000 }
td.r { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap }
.foot { margin-top: 24px; font-size: 12px } @media print { body { print-color-adjust: exact } }
</style></head><body>${settings.logoDataUrl ? `<img src="${settings.logoDataUrl}" alt="" style="height:52px;max-width:200px;object-fit:contain;display:block;margin-bottom:10px">` : ''}<h1>${title}</h1><div class="sub">Price list · ${new Date().toLocaleDateString('en-CA')}</div><table>${rows || '<tr><td>No items yet.</td></tr>'}</table><div class="foot">Prices in ${escapePrintHtml(settings.currency)} unless marked sats. Printed from your own menu; slip adds nothing.</div></body></html>`;
}

export function shelfLabelsHtml(items: ReadonlyArray<CatalogItem>, settings: ShopSettings): string {
  const active = items.filter((item) => item.active !== false).sort((a, b) => a.sort - b.sort);
  const labels = active
    .map((item) => {
      const price =
        item.priceCurrency === 'SATS'
          ? `${Number(item.priceMinor)} sats`
          : `${settings.currency} ${(item.priceMinor / 100n).toString()}.${(item.priceMinor % 100n).toString().padStart(2, '0')}`;
      return `<div class="label"><div class="name">${escapePrintHtml(item.name)}</div><div class="price">${escapePrintHtml(price)}</div></div>`;
    })
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Shelf labels</title><style>
@page { size: A4; margin: 10mm }
body { font: 14px/1.35 system-ui, sans-serif; color: #000; background: #fff; margin: 0 }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm } .label { border: 1px solid #000; padding: 5mm; min-height: 28mm; display: flex; flex-direction: column; justify-content: space-between }
.name { font-weight: 700; font-size: 18px } .price { font-size: 24px; font-variant-numeric: tabular-nums }
</style></head><body><div class="grid">${labels || ''}</div></body></html>`;
}
