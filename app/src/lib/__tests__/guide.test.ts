import fs from 'node:fs';
import path from 'node:path';

import { LEVELS } from '../heatIndex';
import { GUIDE, PROJECT_REF, searchGuide, sectionText, SQL_EDITOR_URL } from '../guide';

const migrations = fs
  .readdirSync(path.join(__dirname, '../../../../supabase/migrations'))
  .map((f) => fs.readFileSync(path.join(__dirname, '../../../../supabase/migrations', f), 'utf8'))
  .join('\n');

const codeBlocks = GUIDE.flatMap((s) => s.blocks).filter((b): b is Extract<typeof b, { kind: 'code' }> => b.kind === 'code');

describe('admin guide', () => {
  it('has unique, non-empty sections', () => {
    const ids = GUIDE.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of GUIDE) {
      expect(s.title.length).toBeGreaterThan(3);
      expect(s.summary.length).toBeGreaterThan(10);
      expect(s.blocks.length).toBeGreaterThan(0);
    }
  });

  it('every SQL function it tells the admin to run exists in the migrations', () => {
    const called = codeBlocks.flatMap((b) => [...b.code.matchAll(/app_private\.([a-z_]+)\(/g)].map((m) => m[1]));
    expect(called).toEqual(expect.arrayContaining(['promote_to_admin', 'purge_old_readings']));
    for (const fn of called) {
      expect(migrations).toMatch(new RegExp(`create or replace function app_private\\.${fn}\\(`));
    }
  });

  it('sends device work to the Devices tab, not the SQL editor', () => {
    for (const b of codeBlocks.filter((c) => /select|update/.test(c.code))) expect(b.code).not.toMatch(/devices|rooms|create_room|rotate_|set_device/);
    const text = GUIDE.filter((s) => ['add-room', 'range', 'maintenance'].includes(s.id)).map(sectionText).join(' ');
    expect(text).toContain('Devices');
    expect(text).toMatch(/Make a new device key/);
    expect(text).toMatch(/Turn the device off/);
  });

  it('the level table is the app’s own level list', () => {
    const levels = GUIDE.find((s) => s.id === 'levels')!.blocks.find((b) => b.kind === 'table');
    expect(levels && levels.kind === 'table' && levels.rows).toEqual(LEVELS.map((l) => [l.range, l.name, l.deped]));
  });

  it('links point at the live project and the public repository', () => {
    expect(SQL_EDITOR_URL).toContain(PROJECT_REF);
    const links = GUIDE.flatMap((s) => s.blocks).filter((b) => b.kind === 'link');
    for (const l of links) expect(l.kind === 'link' && l.url).toMatch(/^https:\/\/(github\.com\/psycho2716\/silidsense|supabase\.com\/dashboard)/);
  });

  it('linked repository documents exist', () => {
    const root = path.join(__dirname, '../../../..');
    for (const l of GUIDE.flatMap((s) => s.blocks)) {
      if (l.kind !== 'link') continue;
      const m = /\/blob\/main\/(.+)$/.exec(l.url);
      if (m) expect(fs.existsSync(path.join(root, m[1]))).toBe(true);
    }
  });

  it('search finds topics by any words, case-insensitively', () => {
    expect(searchGuide('').length).toBe(GUIDE.length);
    expect(searchGuide('OFFLINE').map((s) => s.id)).toEqual(expect.arrayContaining(['troubleshooting', 'alerts']));
    expect(searchGuide('new device key').map((s) => s.id)).toEqual(expect.arrayContaining(['maintenance', 'troubleshooting']));
    expect(searchGuide('qr sticker').map((s) => s.id)).toContain('add-room');
    expect(searchGuide('zzzz nothing')).toEqual([]);
    expect(sectionText(GUIDE[0])).toContain(GUIDE[0].title);
  });
});
