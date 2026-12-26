import { buildMessages, type Notification, sendExpoPush } from "./push.ts";
import { env, inList, type Rest } from "./clients.ts";

// Sends notifications to every approved admin phone. Returns true when the
// caller may mark them as sent (sent, or there is no admin phone yet).
export async function notifyAdmins(
  svc: Rest,
  notifications: Notification[],
  room: { id: string; name: string; limit: number },
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  if (notifications.length === 0) return true;
  const { data, error } = await svc.rpc<Array<{ expo_token: string }>>("admin_push_tokens", {});
  if (error) {
    console.error("admin_push_tokens failed", error.code);
    return false;
  }
  const tokens = (data ?? []).map((t) => t.expo_token);
  if (tokens.length === 0) return true;
  const result = await sendExpoPush(
    buildMessages(tokens, notifications, room), fetchFn, env("EXPO_ACCESS_TOKEN"),
    env("EXPO_PUSH_URL") ?? undefined, // tests only; defaults to the Expo push service
  );
  if (result.invalidTokens.length) {
    await svc.delete("push_tokens", `expo_token=${inList(result.invalidTokens)}`);
  }
  if (result.ok) {
    await svc.update("push_tokens", `expo_token=${inList(tokens)}`, { last_used_at: new Date().toISOString() });
  }
  return result.ok;
}
