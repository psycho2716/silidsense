// Minimal, dependency-free clients for PostgREST and Auth (plain fetch), so
// the device endpoint pulls in no third-party code.

export function env(name: string): string | undefined {
  return Deno.env.get(name) ?? undefined;
}

function firstKey(jsonVar: string, legacyVar: string): string {
  const raw = env(jsonVar);
  if (raw) {
    try {
      const keys = JSON.parse(raw) as Record<string, string>;
      if (keys.default) return keys.default;
    } catch { /* fall back to the legacy variable */ }
  }
  const legacy = env(legacyVar);
  if (!legacy) throw new Error(`Missing ${jsonVar} / ${legacyVar}`);
  return legacy;
}

export const secretKey = () => firstKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
export const publishableKey = () => firstKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");

export interface DbError {
  code: string;
  message: string;
}
export type DbResult<T> = { data: T | null; error: DbError | null };

export class Rest {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly authorization: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  private async call<T>(method: string, path: string, body?: unknown, prefer?: string): Promise<DbResult<T>> {
    const headers: Record<string, string> = {
      apikey: this.apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (this.authorization) headers.Authorization = this.authorization;
    if (prefer) headers.Prefer = prefer;
    let res: Response;
    try {
      res = await this.fetchFn(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      return { data: null, error: { code: "network", message: String(e) } };
    }
    const text = await res.text();
    const parsed = text ? JSON.parse(text) : null;
    if (!res.ok) {
      return { data: null, error: { code: String(parsed?.code ?? res.status), message: String(parsed?.message ?? res.statusText) } };
    }
    return { data: parsed as T, error: null };
  }

  rpc<T>(fn: string, args: Record<string, unknown>) {
    return this.call<T>("POST", `/rest/v1/rpc/${fn}`, args);
  }
  select<T>(table: string, query: string) {
    return this.call<T[]>("GET", `/rest/v1/${table}?${query}`);
  }
  update(table: string, query: string, patch: Record<string, unknown>) {
    return this.call<null>("PATCH", `/rest/v1/${table}?${query}`, patch, "return=minimal");
  }
  delete(table: string, query: string) {
    return this.call<null>("DELETE", `/rest/v1/${table}?${query}`, undefined, "return=minimal");
  }
  async getUser(): Promise<{ id: string } | null> {
    try {
      const res = await this.fetchFn(`${this.baseUrl}/auth/v1/user`, {
        headers: { apikey: this.apiKey, Authorization: this.authorization },
      });
      if (!res.ok) return null;
      const u = await res.json();
      return typeof u?.id === "string" ? { id: u.id } : null;
    } catch {
      return null;
    }
  }
}

const baseUrl = () => env("SUPABASE_URL")!.replace(/\/$/, "");

// Service access (bypasses RLS) — server side only.
export function serviceClient(fetchFn: typeof fetch = fetch): Rest {
  const key = secretKey();
  // New secret keys go in apikey only; legacy service_role JWTs also as Bearer.
  const auth = key.startsWith("sb_") ? "" : `Bearer ${key}`;
  return new Rest(baseUrl(), key, auth, fetchFn);
}

// Acts as the signed-in user: RLS and auth.uid() apply.
export function userClient(authorization: string, fetchFn: typeof fetch = fetch): Rest {
  return new Rest(baseUrl(), publishableKey(), authorization, fetchFn);
}

/** PostgREST filter value list: in.("a","b") */
export const inList = (values: string[]) =>
  `in.(${values.map((v) => `"${v.replace(/["\\]/g, "")}"`).join(",")})`;

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
