// Drives the web preview of the app (see README §2) as teacher, admin and a
// pending account against the LOCAL stack seeded by supabase/scripts/dev_seed.ts.
// Requires Playwright with Chromium. Usage: node ui_check.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:8099';
const OUT = process.env.OUT ?? 'shots/';
require('node:fs').mkdirSync(OUT, { recursive: true });
const PW = 'Demo-password-1';
(async () => {
  const browser = await chromium.launch();
  const errors = [];
  async function session(email) {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${email}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`${email} console: ${m.text().slice(0, 200)}`); });
    await page.goto(BASE + '/');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(PW);
    await page.getByTestId('sign-in').click();
    return { ctx, page };
  }
  const shot = (page, name) => page.screenshot({ path: OUT + name + '.png', fullPage: true });

  // sign-in screen
  { const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 }); const p = await ctx.newPage();
    await p.goto(BASE + '/'); await p.getByText('Classroom heat alerts').waitFor(); await shot(p, '01-sign-in'); await ctx.close(); }

  // teacher
  { const { ctx, page } = await session('teacher@demo.test');
    await page.getByText('Room 204').first().waitFor({ timeout: 20000 });
    await page.waitForTimeout(1500); await shot(page, '02-teacher-rooms');
    const visible = await page.getByText('Room 202').count();
    console.log('teacher sees unpaired Room 202:', visible > 0);
    await page.getByText('Room 204').first().click();
    await page.getByText('Heat index history').waitFor(); await page.waitForTimeout(2500); await shot(page, '03-teacher-room-204');
    await page.getByText('Open the alert').click();
    await page.getByText('Respond').waitFor(); await page.waitForTimeout(1000); await shot(page, '04-teacher-alert');
    await page.getByLabel('Action taken (optional)').fill('Opened windows, water break');
    await page.getByText('Acknowledge', { exact: true }).click();
    await page.getByText('Response recorded.').waitFor({ timeout: 10000 });
    console.log('teacher acknowledged: ok');
    await ctx.close(); }

  // admin
  { const { ctx, page } = await session('admin@demo.test');
    await page.getByText('All rooms').first().waitFor({ timeout: 20000 });
    await page.getByText('Room 202').first().waitFor({ timeout: 20000 }); await page.waitForTimeout(1500);
    await shot(page, '05-admin-dashboard');
    const order = await page.evaluate(() => [...document.body.innerText.matchAll(/Room 20\d/g)].map((m) => m[0]));
    console.log('dashboard order:', [...new Set(order)].join(' > '));
    await page.getByText('Alert log').click(); await page.getByText('Opened windows, water break').waitFor({ timeout: 10000 });
    await shot(page, '06-admin-alert-log');
    console.log('admin sees teacher response with name:', await page.getByText('by Teo Teacher').count() > 0);
    await page.getByText('Accounts').click(); await page.getByText('Pat Pending').waitFor({ timeout: 10000 });
    await shot(page, '07-admin-accounts');
    await ctx.close(); }

  // pending
  { const { ctx, page } = await session('pending@demo.test');
    await page.getByText('Waiting for approval').waitFor({ timeout: 20000 }); await shot(page, '08-pending'); await ctx.close(); }

  console.log('errors:', errors.length ? errors.join('\n') : 'none');
  await browser.close();
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });
