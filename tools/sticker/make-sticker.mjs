// Usage: node make-sticker.mjs "Room 204" ABCDEFGHJK23 [out.svg]
// The QR holds only the random pairing code (never the device key or Wi-Fi
// password). Print, laminate and stick on the front of the sensor box.
import fs from 'node:fs';
import QRCode from 'qrcode';

const [room, code, out = `sticker-${(process.argv[2] ?? 'room').replace(/\W+/g, '-')}.svg`] = process.argv.slice(2);
if (!room || !/^[A-HJ-NP-Z2-9]{12}$/.test(code ?? '')) {
  console.error('Usage: node make-sticker.mjs "Room 204" <12-character pairing code> [out.svg]');
  process.exit(1);
}
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const qr = await QRCode.toString(`silidsense:pair:${code}`, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 });
const inner = qr.replace(/^.*?<svg[^>]*>/s, '').replace(/<\/svg>\s*$/s, '');
const view = /viewBox="([^"]+)"/.exec(qr)[1].split(' ').map(Number);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="76mm" viewBox="0 0 60 76">
  <rect width="60" height="76" fill="#fff"/>
  <svg x="5" y="4" width="50" height="50" viewBox="${view.join(' ')}">${inner}</svg>
  <text x="30" y="62" font-family="Arial, sans-serif" font-size="6" font-weight="bold" text-anchor="middle">${esc(room)}</text>
  <text x="30" y="70" font-family="Arial, sans-serif" font-size="3.2" text-anchor="middle">SilidSense · teachers: scan to pair</text>
</svg>
`;
fs.writeFileSync(out, svg);
console.log(`wrote ${out}`);
