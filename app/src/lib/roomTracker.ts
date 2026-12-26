// Which paired room the teacher is in, from Bluetooth signal strength.
// Plan (assumed values): the strongest paired signal that passes its room's
// signal setting for 30 s becomes the current room; after 2 minutes without
// that signal the teacher is no longer counted as in the room. Unpaired
// sensors are ignored. Computed on the phone only; never uploaded.
//
// Mirrored in Kotlin: modules/room-watch/android/.../RoomTracker.kt.
// Both are tested against shared/room_tracker_cases.json.

export const QUALIFY_MS = 30_000;
export const LEAVE_MS = 120_000;
/** A gap longer than this between passing sightings restarts the 30 s. */
export const GAP_MS = 20_000;
/** Smoothing of the signal strength (exponential moving average). */
export const RSSI_ALPHA = 0.3;

export interface PairedRoom {
  bluetoothId: string;
  signalLimit: number; // dBm, e.g. -75
}

interface Track {
  passingSince: number | null;
  lastPassingAt: number | null;
  rssi: number | null; // smoothed
}

export class RoomTracker {
  private rooms = new Map<string, PairedRoom>();
  private tracks = new Map<string, Track>();
  private current: string | null = null;

  constructor(rooms: PairedRoom[] = []) {
    this.setRooms(rooms);
  }

  setRooms(rooms: PairedRoom[]) {
    this.rooms = new Map(rooms.map((r) => [r.bluetoothId.toLowerCase(), r]));
    for (const id of [...this.tracks.keys()]) if (!this.rooms.has(id)) this.tracks.delete(id);
    if (this.current && !this.rooms.has(this.current)) this.current = null;
  }

  /** One sighting of a device broadcast. */
  observe(bluetoothId: string, rssi: number, now: number) {
    const id = bluetoothId.toLowerCase();
    const room = this.rooms.get(id);
    if (!room) return; // unpaired sensor
    const t = this.tracks.get(id) ?? { passingSince: null, lastPassingAt: null, rssi: null };
    t.rssi = t.rssi === null ? rssi : t.rssi + RSSI_ALPHA * (rssi - t.rssi);
    if (t.rssi >= room.signalLimit) {
      if (t.passingSince === null || t.lastPassingAt === null || now - t.lastPassingAt > GAP_MS) {
        t.passingSince = now;
      }
      t.lastPassingAt = now;
    } else {
      t.passingSince = null;
    }
    this.tracks.set(id, t);
    this.evaluate(now);
  }

  /** Re-evaluate without a new sighting (timers). Returns the current room. */
  tick(now: number): string | null {
    this.evaluate(now);
    return this.current;
  }

  currentRoom(): string | null {
    return this.current;
  }

  private qualified(id: string, now: number): boolean {
    const t = this.tracks.get(id);
    return !!t && t.passingSince !== null && t.lastPassingAt !== null &&
      now - t.lastPassingAt <= GAP_MS && t.lastPassingAt - t.passingSince >= QUALIFY_MS;
  }

  private evaluate(now: number) {
    // Leave the current room after 2 minutes without its passing signal.
    if (this.current) {
      const t = this.tracks.get(this.current);
      if (!t || t.lastPassingAt === null || now - t.lastPassingAt >= LEAVE_MS) this.current = null;
    }
    // The strongest qualified room wins.
    let best: string | null = null;
    let bestRssi = -Infinity;
    for (const [id, t] of this.tracks) {
      if (!this.qualified(id, now) || t.rssi === null) continue;
      if (t.rssi > bestRssi) {
        best = id;
        bestRssi = t.rssi;
      }
    }
    if (best && best !== this.current) {
      const cur = this.current ? this.tracks.get(this.current) : undefined;
      const curStillQualified = this.current ? this.qualified(this.current, now) : false;
      if (!curStillQualified || !cur || cur.rssi === null || bestRssi > cur.rssi) this.current = best;
    }
  }
}
