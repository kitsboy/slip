import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetSerialPort, sendEscposBytes, usbSerialSupported } from '../src/core/escpos-serial';

function fakePort() {
  const written: number[][] = [];
  const port: {
    open: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
    writable: WritableStream<Uint8Array> | null;
  } = {
    open: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    writable: new WritableStream<Uint8Array>({
      write(chunk) {
        written.push(Array.from(chunk));
      },
    }),
  };
  return { written, port };
}

afterEach(() => {
  forgetSerialPort();
  delete (navigator as unknown as { serial?: unknown }).serial;
});

describe('escpos-serial', () => {
  it('reports unsupported when the browser has no Web Serial', () => {
    expect(usbSerialSupported()).toBe(false);
    void expect(sendEscposBytes(new Uint8Array([1]))).rejects.toThrow(/cannot open a USB printer/);
  });

  it('asks for a port once, writes the bytes, and reuses the port for the next print', async () => {
    const { port, written } = fakePort();
    const requestPort = vi.fn(async () => port);
    Object.defineProperty(navigator, 'serial', { value: { requestPort }, configurable: true });
    expect(usbSerialSupported()).toBe(true);

    await sendEscposBytes(new Uint8Array([0x1b, 0x40]));
    await sendEscposBytes(new Uint8Array([0x1b, 0x40, 0x0a]));
    expect(requestPort).toHaveBeenCalledTimes(1);
    expect(port.open).toHaveBeenCalledTimes(1);
    expect(port.open).toHaveBeenCalledWith({ baudRate: 9600 });
    expect(written).toEqual([
      [0x1b, 0x40],
      [0x1b, 0x40, 0x0a],
    ]);
  });

  it('drops a failed port so the next attempt gets a fresh chooser', async () => {
    const first = fakePort();
    first.port.writable = null;
    const second = fakePort();
    const requestPort = vi.fn(async () => first.port).mockResolvedValueOnce(first.port).mockResolvedValueOnce(second.port);
    Object.defineProperty(navigator, 'serial', { value: { requestPort }, configurable: true });

    await expect(sendEscposBytes(new Uint8Array([1]))).rejects.toThrow(/no writer/);
    await sendEscposBytes(new Uint8Array([2]));
    expect(requestPort).toHaveBeenCalledTimes(2);
    expect(second.written).toEqual([[2]]);
  });
});
