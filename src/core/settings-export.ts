/**
 * Settings-only export and import. No counters, keys, PIN, books or shift log are included.
 * The same sanitizer that guards normal saves runs on import, so a hand-edited file cannot
 * introduce a logo larger than the limit or a tax rate outside the range.
 */
import { sanitizeSettings, type ShopSettings } from './settings';

export function settingsExportText(settings: ShopSettings): string {
  return `${JSON.stringify({ kind: 'slip-settings', version: 1, settings }, null, 2)}\n`;
}

export function parseSettingsExport(
  text: string,
): { ok: true; settings: ShopSettings } | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object') return { ok: false, error: 'That file is not a settings export.' };
    const holder = parsed as { kind?: unknown; settings?: unknown };
    if (holder.kind !== 'slip-settings' || !holder.settings || typeof holder.settings !== 'object') {
      return { ok: false, error: 'That file is not a slip settings export.' };
    }
    const { settings } = sanitizeSettings(holder.settings as Partial<ShopSettings>);
    return { ok: true, settings };
  } catch {
    return { ok: false, error: 'That file could not be read as JSON.' };
  }
}
