/**
 * Optional Web Bluetooth ESC/POS transport. Only runs in a browser that exposes
 * navigator.bluetooth; the common serial-over-BLE printer profile is used. Any failure is
 * reported by the caller and never retried silently.
 */

interface GattCharacteristic {
  writeValue(bytes: Uint8Array): Promise<void>;
  writeValueWithoutResponse?(bytes: Uint8Array): Promise<void>;
  properties?: { writeWithoutResponse?: boolean };
}
interface GattService {
  getCharacteristics(): Promise<GattCharacteristic[]>;
}
interface GattServer {
  connect(): Promise<GattServer>;
  getPrimaryServices(): Promise<GattService[]>;
}
interface BleDevice {
  gatt?: GattServer;
  name?: string;
}
interface BleNavigator {
  requestDevice(options: { acceptAllDevices?: boolean; optionalServices?: string[] }): Promise<BleDevice>;
}

export function bluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean((navigator as unknown as { bluetooth?: unknown }).bluetooth);
}

export async function sendEscposBluetooth(bytes: Uint8Array, chunkSize = 180): Promise<string> {
  const nav = typeof navigator === 'undefined' ? null : (navigator as unknown as { bluetooth?: BleNavigator }).bluetooth;
  if (!nav) throw new Error('This browser cannot reach Bluetooth printers.');
  const device = await nav.requestDevice({
    acceptAllDevices: true,
    optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb'],
  });
  const server = await device.gatt?.connect();
  if (!server) throw new Error('The printer did not offer a GATT server.');
  const services = await server.getPrimaryServices();
  for (const service of services) {
    const characteristics = await service.getCharacteristics();
    for (const characteristic of characteristics) {
      const canWrite =
        characteristic.writeValueWithoutResponse !== undefined ||
        characteristic.properties?.writeWithoutResponse === true ||
        characteristic.writeValue !== undefined;
      if (!canWrite) continue;
      for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        const slice = bytes.slice(offset, offset + chunkSize);
        if (characteristic.properties?.writeWithoutResponse && characteristic.writeValueWithoutResponse) {
          await characteristic.writeValueWithoutResponse(slice);
        } else {
          await characteristic.writeValue(slice);
        }
      }
      return device.name || 'Bluetooth printer';
    }
  }
  throw new Error('No writable characteristic was found on that printer.');
}
