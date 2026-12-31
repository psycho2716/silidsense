import fixture from '@shared/heat_index_cases.json';
import { canCancelClass, formatC, formatLimit, heatIndexC, levelFor, LEVELS, limitSentence } from '../heatIndex';

describe('heat index levels (PAGASA / DepEd)', () => {
  it.each([
    [26.9, 'Normal', 'Hayo', '#16A34A'],
    [27, 'Caution', 'Hinay', '#FACC15'],
    [32.9, 'Caution', 'Hinay', '#FACC15'],
    [33, 'Extreme caution', 'Hinga', '#F97316'],
    [41.6, 'Extreme caution', 'Hinga', '#F97316'],
    [42, 'Danger', 'Hinto', '#DC2626'],
    [51.9, 'Danger', 'Hinto', '#DC2626'],
    [52, 'Extreme danger', 'Hinto', '#7F1D1D'],
  ])('%s °C is %s / %s', (v, name, deped, color) => {
    const l = levelFor(v);
    expect([l.name, l.deped, l.color]).toEqual([name, deped, color]);
  });

  it('decides on the value shown (41.96 shows 42.0 and is Danger)', () => {
    expect(levelFor(41.96).name).toBe('Danger');
    expect(levelFor(41.94).name).toBe('Extreme caution');
  });

  it('has five levels in order', () => {
    expect(LEVELS.map((l) => l.index)).toEqual([0, 1, 2, 3, 4]);
  });

  it('Cancel class is available only from 42 °C', () => {
    expect(canCancelClass(41.9)).toBe(false);
    expect(canCancelClass(42)).toBe(true);
    expect(canCancelClass(null)).toBe(false);
  });

  it('matches the NWS reference for 20 pairs within 0.1 °C', () => {
    expect(fixture.cases).toHaveLength(20);
    for (const c of fixture.cases) {
      expect(Math.abs(heatIndexC(c.temperature_c, c.humidity_pct) - c.heat_index_c)).toBeLessThanOrEqual(0.1);
    }
  });

  it('formats values', () => {
    expect(formatC(40.44)).toBe('40.4 °C');
    expect(formatC(null)).toBe('–');
    expect(formatLimit(42)).toBe('42 °C');
    expect(formatLimit(40.5)).toBe('40.5 °C');
  });
});

test('says how far the room is from alerting', () => {
  expect(limitSentence(39.9, 42)).toBe('2.1 °C below the alert.');
  expect(limitSentence(42, 42)).toBe('At the alert temperature.');
  expect(limitSentence(43.5, 42)).toBe('1.5 °C over the alert.');
});
