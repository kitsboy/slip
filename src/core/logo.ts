/**
 * Shop logo → ESC/POS raster (GS v 0).
 *
 * The browser decodes the uploaded image and hands the pixels here; this file stays pure so
 * the black/white threshold and packing can be tested without a canvas. A logo is printed
 * only in black — a colour logo comes out as a clean one-bit mark, never a muddy grey block.
 */

export interface LogoRaster {
  /** Width in dots, always a multiple of 8. */
  readonly widthDots: number;
  readonly heightDots: number;
  /** Packed rows, MSB leftmost, 1 = black. length = widthDots/8 * heightDots. */
  readonly data: readonly number[];
}

function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function logoRasterFromRgba(
  rgba: Uint8ClampedArray | readonly number[],
  width: number,
  height: number,
  maxWidthDots = 256,
): LogoRaster | null {
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) return null;
  const targetWidth = Math.min(maxWidthDots, width);
  const widthDots = Math.max(8, Math.floor(targetWidth / 8) * 8);
  const scale = widthDots / width;
  const heightDots = Math.max(1, Math.min(256, Math.round(height * scale)));

  const data: number[] = [];
  for (let y = 0; y < heightDots; y += 1) {
    const sy = Math.min(height - 1, Math.floor(y / scale));
    let rowBits = 0;
    let bitCount = 0;
    for (let x = 0; x < widthDots; x += 1) {
      const sx = Math.min(width - 1, Math.floor(x / scale));
      const i = (sy * width + sx) * 4;
      const alpha = rgba[i + 3] ?? 255;
      const dark =
        alpha > 32 && luminance(rgba[i] ?? 255, rgba[i + 1] ?? 255, rgba[i + 2] ?? 255) < 128;
      rowBits = (rowBits << 1) | (dark ? 1 : 0);
      bitCount += 1;
      if (bitCount === 8) {
        data.push(rowBits);
        rowBits = 0;
        bitCount = 0;
      }
    }
    if (bitCount > 0) data.push(rowBits << (8 - bitCount));
  }
  return { widthDots, heightDots, data };
}

/** GS v 0 m xL xH yL yH d1…dk — one raster line block. */
export function escposRaster(bytes: readonly number[], logo: LogoRaster): number[] {
  const out = [...bytes, 0x1d, 0x76, 0x30, 0x00];
  out.push(logo.widthDots & 0xff, (logo.widthDots >> 8) & 0xff);
  out.push(logo.heightDots & 0xff, (logo.heightDots >> 8) & 0xff);
  out.push(...logo.data);
  return out;
}
