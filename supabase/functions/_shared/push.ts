// Admin push alerts through the Expo push service (which delivers through
// Firebase Cloud Messaging on Android). No per-message fee.
export const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

export interface Notification {
  alert_id: string;
  kind: "opened" | "closed" | "cancelled";
  heat_index_c: number | null;
}

export interface ExpoMessage {
  to: string;
  title: string;
  body: string;
  sound: "default";
  priority: "high";
  channelId: string;
  data: Record<string, string>;
}

const fmt = (v: number | null | undefined) =>
  v === null || v === undefined ? "–" : (Math.round(v * 10) / 10).toFixed(1);

export function messageText(n: Notification, roomName: string, limitC: number) {
  switch (n.kind) {
    case "opened":
      return {
        title: `${roomName}: heat alert`,
        body: `${roomName} heat index is ${fmt(n.heat_index_c)} °C, limit ${fmt(limitC)} °C`,
      };
    case "closed":
      return {
        title: `${roomName}: back to normal`,
        body: `${roomName} heat index is back to ${fmt(n.heat_index_c)} °C`,
      };
    case "cancelled":
      return {
        title: `${roomName}: class cancelled`,
        body: `A teacher cancelled the class in ${roomName} (heat index ${fmt(n.heat_index_c)} °C)`,
      };
  }
}

export function buildMessages(
  tokens: string[],
  notifications: Notification[],
  room: { id: string; name: string; limit: number },
): ExpoMessage[] {
  const out: ExpoMessage[] = [];
  for (const n of notifications) {
    const { title, body } = messageText(n, room.name, room.limit);
    for (const to of tokens) {
      out.push({
        to, title, body, sound: "default", priority: "high", channelId: "heat-alerts",
        data: { type: n.kind, alert_id: n.alert_id, room_id: room.id },
      });
    }
  }
  return out;
}

export interface PushResult {
  ok: boolean;
  invalidTokens: string[];
}

// Sends in chunks of 100 (Expo's limit). ok=false on network/HTTP failure so
// the caller retries with the next reading.
export async function sendExpoPush(
  messages: ExpoMessage[],
  fetchFn: typeof fetch = fetch,
  accessToken?: string,
  url: string = EXPO_PUSH_URL,
): Promise<PushResult> {
  const invalid: string[] = [];
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    let res: Response;
    try {
      res = await fetchFn(url, { method: "POST", headers, body: JSON.stringify(chunk) });
    } catch {
      return { ok: false, invalidTokens: invalid };
    }
    if (!res.ok) return { ok: false, invalidTokens: invalid };
    const json = await res.json().catch(() => null) as { data?: Array<{ status: string; details?: { error?: string } }> } | null;
    json?.data?.forEach((ticket, idx) => {
      if (ticket.status === "error" && ticket.details?.error === "DeviceNotRegistered") {
        invalid.push(chunk[idx].to);
      }
    });
  }
  return { ok: true, invalidTokens: invalid };
}
