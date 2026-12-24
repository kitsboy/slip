/**
 * A kitchen or bar ticket: items only, no prices, no addresses, no payment details.
 * It can print on a second printer or hand to the pass as a browser-printed sheet.
 */

import type { Invoice } from './orders';

function esc(text: string): string {
  return text.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]!);
}

export function kitchenTicketText(invoice: Invoice, shopName: string): string {
  const lines: string[] = [];
  lines.push(shopName || 'slip');
  lines.push(`KITCHEN TICKET · ${invoice.receiptNumber ?? invoice.id}`);
  if (invoice.tableLabel) lines.push(`Table: ${invoice.tableLabel}`);
  if (invoice.orderNote) lines.push(`Note: ${invoice.orderNote}`);
  lines.push('--------------------------------');
  for (const line of invoice.lines) {
    lines.push(`${line.quantity} x ${line.name}`);
    if (line.options && line.options.length > 0) lines.push(`   ${line.options.join(', ')}`);
    if (line.note) lines.push(`   Note: ${line.note}`);
    if (line.ageChecked) lines.push('   ID checked');
  }
  lines.push('--------------------------------');
  lines.push('Items only · no prices');
  return lines.join('\n') + '\n';
}

export function kitchenTicketHtml(invoice: Invoice, shopName: string): string {
  const rows = invoice.lines
    .map(
      (line) => `<li><strong>${line.quantity}× ${esc(line.name)}</strong>${
        line.options && line.options.length > 0
          ? `<div class="sub">${esc(line.options.join(', '))}</div>`
          : ''
      }${line.note ? `<div class="sub">Note: ${esc(line.note)}</div>` : ''}${
        line.ageChecked ? '<div class="sub">ID checked</div>' : ''
      }</li>`,
    )
    .join('');
  return `<!doctype html><title>kitchen ticket ${esc(invoice.id)}</title>
<style>
  @page { size: 80mm auto; margin: 4mm }
  body { width: 72mm; margin: 0; color: #000; background: #fff; font: 16px/1.4 ui-monospace, Menlo, monospace }
  h1 { font: 22px/1.15 Palatino, Georgia, serif; margin: 0 0 2px }
  .tag { font-weight: 700; letter-spacing: .04em; margin-bottom: 8px }
  .meta { border: 2px solid #000; padding: 4px 6px; margin-bottom: 8px; font-weight: 700 }
  hr { border: 0; border-top: 1px dashed #000; margin: 8px 0 }
  ul { list-style: none; padding: 0; margin: 0 }
  li { padding: 6px 0; border-bottom: 1px dotted #000 }
  .sub { font-size: 14px; margin-left: 1.6em; font-weight: 400 }
  .foot { margin-top: 10px; font-size: 12px }
</style>
<h1>${esc(shopName || 'slip')}</h1>
<div class="tag">KITCHEN TICKET · ${esc(invoice.receiptNumber ?? invoice.id)}</div>
${invoice.tableLabel ? `<div class="meta">Table ${esc(invoice.tableLabel)}</div>` : ''}
${invoice.orderNote ? `<div class="meta">Note: ${esc(invoice.orderNote)}</div>` : ''}
<hr>
<ul>${rows}</ul>
<hr>
<div class="foot">Items only · no prices</div>`;
}
