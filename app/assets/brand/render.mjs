// Renders every SilidSense icon from silidsense-logo.svg.
// Run from app/:  node assets/brand/render.mjs   (needs Playwright with Chromium)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const here = path.dirname(new URL(import.meta.url).pathname);
const assets = path.resolve(here, '..');
const src = fs.readFileSync(path.join(here, 'silidsense-logo.svg'), 'utf8');
const TILE = '#0B5C75', PAPER = '#F3F7F8', INK = '#132A33';

const markBody = src.match(/<g id="mark">([\s\S]*?)<\/g>/)[1].replace(/<!--[\s\S]*?-->/g, '');
// The mark's centre (door + threshold), so it can be scaled into a safe zone.
const CX = 256, CY = 268;
const svg = (body, { w = 512, h = 512, bg = '' } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${bg}${body}</svg>`;
const scaled = (body, s) => `<g transform="translate(256 256) scale(${s}) translate(${-CX} ${-CY})">${body}</g>`;
// One colour: ink shapes in `color`, cut-outs truly transparent (a mask, in drawing order).
const mono = (body, color) => {
  const m = body.replace(/<(\w+)([^>]*?)data-part="(ink|cut)"([^>]*?)fill="[^"]*"/g,
    (_, t, a, part, b) => `<${t}${a}data-part="${part}"${b}fill="${part === 'ink' ? '#fff' : '#000'}"`);
  return `<defs><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">${m}</mask></defs>` +
    `<rect width="512" height="512" fill="${color}" mask="url(#m)"/>`;
};
// Adaptive icons and the Android 12 splash crop to a circle 66% of the canvas: the mark
// (its farthest point is 235 units from its centre) is scaled to fit inside it.
const SAFE = (0.66 * 512) / 2 / 235;

const tile = `<rect width="512" height="512" rx="113" fill="${TILE}"/>`;
const full = tile + markBody;
const lockup = (w, h, markSize, fontSize, color) => {
  const s = markSize / 512, y = (h - markSize) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">` +
    `<g transform="translate(${y} ${y}) scale(${s})">${full}</g>` +
    `<text x="${y + markSize + markSize * 0.28}" y="${h / 2}" dominant-baseline="central" ` +
    `font-family="Inter Display, Inter, Roboto, Arial, sans-serif" font-weight="700" font-size="${fontSize}" ` +
    `letter-spacing="-0.01em" fill="${color}">Silid<tspan fill="${TILE}">Sense</tspan></text></svg>`;
};

const outputs = [
  // [file, svg, size(px) or [w,h], transparent background]
  ['icon.png', svg(`<rect width="512" height="512" fill="${TILE}"/>` + markBody), 1024, false],                               // Expo icon (store / legacy launcher)
  ['android-icon-foreground.png', svg(scaled(markBody, SAFE)), 1024, true], // adaptive foreground
  ['android-icon-background.png', svg(`<rect width="512" height="512" fill="${TILE}"/>`), 1024, false],
  ['android-icon-monochrome.png', svg(scaled(mono(markBody, '#FFFFFF'), SAFE)), 1024, true], // themed icons
  ['splash-icon.png', svg(scaled(markBody, SAFE)), 1024, true],             // on a TILE background
  ['favicon.png', svg(full), 48, false],                                    // web preview only
  ['brand/silidsense-mono.svg', svg(mono(markBody, INK))],                  // one-colour mark for print
  ['brand/silidsense-lockup.svg', lockup(1200, 320, 224, 150, INK)],        // mark + wordmark, documents
  ['brand/silidsense-lockup.png', lockup(1200, 320, 224, 150, INK), [1200, 320], true],
  ['brand/email-header.png', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 120" width="600" height="120">` +
     `<rect width="600" height="120" fill="${PAPER}"/>` + lockup(600, 120, 72, 44, INK).replace(/^<svg[^>]*>|<\/svg>$/g, '') + `</svg>`,
     [1200, 240], false], // shown at 600 x 120 in emails (2x for sharp phones)
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, content, size, transparent] of outputs) {
  const out = path.join(assets, file);
  if (!size) { fs.writeFileSync(out, content + '\n'); console.log('wrote', file); continue; }
  const [w, h] = Array.isArray(size) ? size : [size, size];
  await page.setViewportSize({ width: w, height: h });
  const sized = content.replace(/<svg ([^>]*?)width="\d+" height="\d+"/, '<svg $1').replace('<svg ', `<svg width="${w}" height="${h}" `);
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${sized}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: out, omitBackground: transparent, clip: { x: 0, y: 0, width: w, height: h } });
  console.log('rendered', file, `${w}x${h}`);
}
await browser.close();
