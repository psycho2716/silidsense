// POST /functions/v1/class-action  { action: "cancel" | "resume", room_id }
// Called by the app with the teacher's session. The database function checks
// that the teacher is approved and paired with the room, and (for cancel)
// that the latest reading is at the Danger level. A cancellation is pushed
// to the admins.
import { json, serviceClient, userClient } from "../_shared/clients.ts";
import { notifyAdmins } from "../_shared/notify.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
};

export async function handle(req: Request, fetchFn: typeof fetch = fetch): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return json(401, { error: "not_signed_in" });

  let body: { action?: unknown; room_id?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "invalid_body" });
  }
  const action = body.action;
  const roomId = body.room_id;
  if ((action !== "cancel" && action !== "resume") || typeof roomId !== "string" || !UUID.test(roomId)) {
    return json(400, { error: "invalid_body" });
  }

  const user = userClient(auth, fetchFn);
  if (!(await user.getUser())) return json(401, { error: "not_signed_in" });

  const { data: alertId, error } = await user.rpc<string | null>(action === "cancel" ? "cancel_class" : "resume_class", {
    p_room_id: roomId,
  });
  if (error) {
    if (error.code === "42501") return json(403, { error: "forbidden", message: error.message });
    if (error.code === "55000" || error.code === "22023") {
      return json(409, { error: "not_allowed_now", message: error.message });
    }
    console.error("class action failed", error.code);
    return json(500, { error: "server_error" });
  }

  if (action === "cancel") {
    const svc = serviceClient(fetchFn);
    const { data: rooms } = await svc.select<{ room_id: string; name: string; heat_index_limit: number; heat_index_c: number | null }>(
      "room_overview", `select=room_id,name,heat_index_limit,heat_index_c&room_id=eq.${roomId}`);
    const room = rooms?.[0];
    if (room) {
      await notifyAdmins(svc, [{ alert_id: String(alertId), kind: "cancelled", heat_index_c: room.heat_index_c }],
        { id: room.room_id, name: room.name, limit: Number(room.heat_index_limit) }, fetchFn);
    }
  }
  return json(200, { ok: true, action });
}

if (import.meta.main) Deno.serve((req) => handle(req));
