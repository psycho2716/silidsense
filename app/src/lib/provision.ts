// Setting up a classroom device from the app: what its screen's QR code says,
// and what its answers mean. The Bluetooth and encryption are in
// modules/room-watch (SetupProtocol.kt); the device's half is in firmware/.

/** Codes the device sends back (firmware: silid::SetupCode). */
export const SETUP_CODE = {
  wifiConnecting: 1,
  wifiOk: 2,
  wifiFailed: 3,
  saving: 4,
  online: 5,
  serverFailed: 6,
  badMessage: 7,
  network: 0x20,
  networksDone: 0x21,
} as const;

export interface SetupTarget {
  deviceName: string;
  secretHex: string;
}

/** "silidsense:setup:3F2A:<32 hex>", or null if this is not a device's setup code. */
export function parseSetupQr(data: string): SetupTarget | null {
  const m = /^silidsense:setup:([0-9A-F]{4}):([0-9a-f]{32})$/.exec(data.trim());
  return m ? { deviceName: `SilidSense-${m[1]}`, secretHex: m[2] } : null;
}

export const wifiMessage = (ssid: string, pass: string) => JSON.stringify({ t: 'wifi', ssid, pass });
export const keyMessage = (key: string, supabaseUrl: string) =>
  JSON.stringify({ t: 'key', key, url: `${supabaseUrl.replace(/\/$/, '')}/functions/v1/readings` });
export const scanMessage = () => JSON.stringify({ t: 'scan' });

/** Wi-Fi passwords are 8 to 63 characters; an open network has none. */
export const wifiProblem = (ssid: string, pass: string): string | null => {
  if (!ssid.trim()) return 'Choose the Wi-Fi network.';
  if (ssid.length > 32) return 'That network name is too long.';
  if (pass.length > 0 && (pass.length < 8 || pass.length > 63)) return 'A Wi-Fi password has 8 to 63 characters.';
  return null;
};
