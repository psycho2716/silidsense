import { keyMessage, parseSetupQr, wifiProblem } from '../provision';

const secret = '000102030405060708090a0b0c0d0e0f';

test('reads the code on a device in setup mode', () => {
  expect(parseSetupQr(`silidsense:setup:3F2A:${secret}`)).toEqual({ deviceName: 'SilidSense-3F2A', secretHex: secret });
  for (const bad of ['', 'silidsense:pair:ABCDEFGHJK23', `silidsense:setup:3F2A:${secret}ff`, 'silidsense:setup:3F2A:xyz']) {
    expect(parseSetupQr(bad)).toBeNull();
  }
});

test('sends the readings address with the key', () => {
  expect(JSON.parse(keyMessage('k', 'https://x.supabase.co/'))).toEqual({ t: 'key', key: 'k', url: 'https://x.supabase.co/functions/v1/readings' });
});

test('checks the Wi-Fi before sending it', () => {
  expect(wifiProblem('School', 'password1')).toBeNull();
  expect(wifiProblem('Open network', '')).toBeNull();
  expect(wifiProblem(' ', 'password1')).toMatch(/network/);
  expect(wifiProblem('School', 'short')).toMatch(/8 to 63/);
});
