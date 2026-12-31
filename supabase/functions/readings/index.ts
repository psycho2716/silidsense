// POST /functions/v1/readings  — called by the classroom devices.
//
// Auth: header x-device-key (the device's own key; only its SHA-256 is
// stored). Body: { firmware, sensor_ok, readings: [...] } (see validate.ts).
// Saves readings idempotently, mirrors the device's alert state, sends the
// admin's push alerts and replies with the room's limit, monitoring hours,
// class status, pairing code and whether the admin asked for a reset.
import { isWellFormedDeviceKey, parseUpload, sha256Hex, UploadError } from "../_shared/validate.ts";
import { inList, json, serviceClient } from "../_shared/clients.ts";
import { notifyAdmins } from "../_shared/notify.ts";
import type { Notification } from "../_shared/push.ts";

const MAX_BODY_BYTES = 64 * 1024;

export async function handle(req: Request, fetchFn: typeof fetch = fetch): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const key = req.headers.get("x-device-key");
  if (!isWellFormedDeviceKey(key)) return json(401, { error: "invalid_device_key" });

  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > MAX_BODY_BYTES) return json(413, { error: "too_large" });
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return json(413, { error: "too_large" });

  const svc = serviceClient(fetchFn);
  const { data: rows, error: devErr } = await svc.select<
    { id: string; disabled: boolean; pairing_code: string; reset_requested_at: string | null }
  >("devices", `select=id,disabled,pairing_code,reset_requested_at&key_hash=eq.${await sha256Hex(key)}`);
  const device = rows?.[0];
  if (devErr) {
    console.error("device lookup failed", devErr.code);
    return json(500, { error: "server_error" });
  }
  if (!device) {
    // A removed room: tell its device to reset and show the setup code.
    const { data: retired } = await svc.select<{ key_hash: string }>(
      "retired_device_keys",
      `select=key_hash&key_hash=eq.${await sha256Hex(key)}`,
    );
    if (retired?.length) return json(200, { reset: true });
  }
  if (!device || device.disabled) return json(401, { error: "invalid_device_key" });

  let upload;
  try {
    upload = parseUpload(JSON.parse(text), Math.floor(Date.now() / 1000));
  } catch (e) {
    const msg = e instanceof UploadError ? e.message : "Body must be JSON";
    return json(422, { error: "invalid_body", message: msg });
  }

  // deno-lint-ignore no-explicit-any
  const { data: result, error } = await svc.rpc<any>("ingest_device_readings", {
    p_device_id: device.id,
    p_readings: upload.readings,
    p_sensor_ok: upload.sensorOk,
    p_firmware: upload.firmware,
  });
  if (error || !result) {
    console.error("ingest failed", error?.code, error?.message);
    return json(500, { error: "server_error" });
  }

  const notify = (result.notify ?? []) as Notification[];
  if (notify.length) {
    const room = { id: result.room_id, name: result.room_name, limit: Number(result.heat_index_limit) };
    const sent = await notifyAdmins(svc, notify, room, fetchFn);
    if (sent) {
      const now = new Date().toISOString();
      const opened = notify.filter((n) => n.kind === "opened").map((n) => n.alert_id);
      const closed = notify.filter((n) => n.kind === "closed").map((n) => n.alert_id);
      if (opened.length) await svc.update("alerts", `id=${inList(opened)}`, { admin_notified_at: now });
      if (closed.length) await svc.update("alerts", `id=${inList(closed)}`, { admin_closed_notified_at: now });
    }
  }

  return json(200, {
    room_name: result.room_name,
    heat_index_limit: Number(result.heat_index_limit),
    monitor_start: result.monitor_start,
    monitor_end: result.monitor_end,
    class_cancelled: result.class_cancelled,
    bluetooth_id: result.bluetooth_id,
    // Shown as a QR code on the device's screen, for teachers to scan.
    pairing_code: device.pairing_code,
    // The admin reset this device in the app: it wipes itself.
    reset: device.reset_requested_at !== null,
    accepted: result.accepted,
    duplicates: result.duplicates,
    rejected: upload.rejected,
    server_time: result.server_time,
  });
}

if (import.meta.main) Deno.serve((req) => handle(req));
