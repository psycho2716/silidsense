// Stored in UTC, shown in Asia/Manila (UTC+8, no daylight saving time).
const MANILA_OFFSET_MS = 8 * 3600_000;

function manilaParts(d: Date) {
  const m = new Date(d.getTime() + MANILA_OFFSET_MS);
  return {
    y: m.getUTCFullYear(), mo: m.getUTCMonth(), d: m.getUTCDate(),
    h: m.getUTCHours(), mi: m.getUTCMinutes(), wd: m.getUTCDay(),
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatTimeManila(iso: string | Date): string {
  const p = manilaParts(typeof iso === 'string' ? new Date(iso) : iso);
  const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
  return `${h12}:${String(p.mi).padStart(2, '0')} ${p.h >= 12 ? 'PM' : 'AM'}`;
}

export function formatDateTimeManila(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const p = manilaParts(d);
  return `${MONTHS[p.mo]} ${p.d}, ${p.y} ${formatTimeManila(d)}`;
}

export function formatDayManila(iso: string | Date): string {
  const p = manilaParts(typeof iso === 'string' ? new Date(iso) : iso);
  return `${MONTHS[p.mo]} ${p.d}`;
}

/** "06:00:00" -> "6:00 AM" */
export function formatClock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

/** Monitoring hours: Monday to Friday, start <= local time < end. */
export function inMonitoringHours(now: Date, start: string, end: string): boolean {
  const p = manilaParts(now);
  if (p.wd < 1 || p.wd > 5) return false;
  const toMin = (s: string) => {
    const [h, m] = s.split(':').map(Number);
    return h * 60 + m;
  };
  const cur = p.h * 60 + p.mi;
  return cur >= toMin(start) && cur < toMin(end);
}

/** Start of a period in Manila, as a UTC Date (for history queries). */
export function periodStart(now: Date, period: 'day' | 'week' | 'month'): Date {
  const p = manilaParts(now);
  const midnightUtc = Date.UTC(p.y, p.mo, p.d) - MANILA_OFFSET_MS;
  const days = period === 'day' ? 0 : period === 'week' ? 6 : 29;
  return new Date(midnightUtc - days * 86400_000);
}
