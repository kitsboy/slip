/**
 * Browser side of the logo: decode a data URL to pixels once, then hand them to core.
 * Kept in UI because Image/createElement belong to the page, not to the testable core.
 */
import { logoRasterFromRgba, type LogoRaster } from '../core/logo';

export async function logoRasterFromDataUrl(dataUrl: string, maxWidthDots = 256): Promise<LogoRaster | null> {
  if (!dataUrl) return null;
  const img = new Image();
  img.decoding = 'async';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('logo did not load'));
    img.src = dataUrl;
  });
  const width = Math.max(1, img.naturalWidth || 64);
  const height = Math.max(1, img.naturalHeight || 64);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  return logoRasterFromRgba(pixels, width, height, maxWidthDots);
}
