/**
 * USB thermal printing through the browser's Web Serial API — the one bridge that needs no
 * server, no helper app and no install.
 *
 * A port stays open for the tab's lifetime after the merchant picks it once, so "Print again"
 * is one tap rather than a chooser every time. Nothing is stored on disk and nothing is sent
 * anywhere else; closing the tab forgets the port.
 */

export interface SerialPortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  writable: WritableStream<Uint8Array> | null;
}

interface SerialLike {
  requestPort: () => Promise<SerialPortLike>;
}

function serialApi(): SerialLike | null {
  if (typeof navigator === 'undefined') return null;
  return (navigator as unknown as { serial?: SerialLike }).serial ?? null;
}

/** True in Chrome/Edge on desktop where Web Serial exists. Every other browser hides USB printing. */
export function usbSerialSupported(): boolean {
  return serialApi() !== null;
}

let sessionPort: SerialPortLike | null = null;

export function forgetSerialPort(): void {
  const port = sessionPort;
  sessionPort = null;
  if (port) void port.close().catch(() => {});
}

/**
 * Send raw ESC/POS bytes to a USB printer. First call opens the browser's port picker; later
 * calls reuse the same port until the tab closes or the cable is unplugged.
 */
export async function sendEscposBytes(bytes: Uint8Array): Promise<void> {
  const serial = serialApi();
  if (!serial) throw new Error('this browser cannot open a USB printer');
  let port = sessionPort;
  let fresh = false;
  if (!port) {
    port = await serial.requestPort();
    fresh = true;
  }
  try {
    if (fresh) await port.open({ baudRate: 9600 });
    const writer = port.writable?.getWriter();
    if (!writer) throw new Error('the port offered no writer');
    try {
      await writer.write(bytes);
    } finally {
      writer.releaseLock();
    }
    sessionPort = port;
  } catch (e) {
    // A broken handle must not poison the next attempt.
    if (sessionPort === port) sessionPort = null;
    await port.close().catch(() => {});
    throw e;
  }
}
