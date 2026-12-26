// Printable A4 sheet of pairing stickers for every room.
// Usage: node make-sheet.mjs rooms.csv [sheet.html]
//   rooms.csv lines: Room name,PAIRINGCODE   (from create_room_with_device)
// Open the HTML in a browser and print at 100 % scale; each sticker is 60 x 76 mm
// with a cut border. The QR holds only the random pairing code.
import fs from 'node:fs';
import QRCode from 'qrcode';

const [csv, out = 'sticker-sheet.html'] = process.argv.slice(2);
if (!csv) {
  console.error('Usage: node make-sheet.mjs rooms.csv [sheet.html]');
  process.exit(1);
}
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const rows = fs.readFileSync(csv, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const cards = [];
for (const line of rows) {
  const i = line.lastIndexOf(',');
  const room = line.slice(0, i).trim();
  const code = line.slice(i + 1).trim().toUpperCase();
  if (!room || !/^[A-HJ-NP-Z2-9]{12}$/.test(code)) {
    console.error(`Skipping invalid line: ${line}`);
    continue;
  }
  const svg = await QRCode.toString(`silidsense:pair:${code}`, { type: 'svg', errorCorrectionLevel: 'M', margin: 1 });
  cards.push(`<div class="card">${svg}<div class="room">${esc(room)}</div><div class="hint">SilidSense · teachers: scan to pair</div></div>`);
}
fs.writeFileSync(out, `<!doctype html><meta charset="utf-8"><title>SilidSense stickers</title>
<style>
  @page { size: A4; margin: 10mm; }
  body { font-family: Arial, sans-serif; margin: 0; }
  .grid { display: grid; grid-template-columns: repeat(3, 60mm); gap: 4mm; }
  .card { width: 60mm; height: 76mm; box-sizing: border-box; border: 0.3mm dashed #999; padding: 4mm; text-align: center; break-inside: avoid; }
  .card svg { width: 50mm; height: 50mm; }
  .room { font-size: 16pt; font-weight: bold; margin-top: 2mm; }
  .hint { font-size: 8pt; color: #444; margin-top: 1mm; }
</style>
<div class="grid">${cards.join('\n')}</div>
`);
console.log(`wrote ${out} (${cards.length} stickers)`);
