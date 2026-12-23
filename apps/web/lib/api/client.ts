import { readPublicEnvSafe } from "@/lib/env";

/**
 * Minimal parse interface at the HTTP boundary. Decouples the client from any
 * schema library (zod major version, valibot, etc.): anything with a `parse`
 * that turns unknown JSON into a typed value works. This lets the shared
 * package own the contract schemas without pinning a zod version here.
 */
export interface Schema<T> {
  parse(data: unknown): T;
}

export interface ApiClientOptions {
  baseUrl?: string | undefined;
  /** Returns the Supabase access token (JWT) to send as a Bearer credential. */
  getToken?: (() => Promise<string | null>) | undefined;
}

// API base URL comes from the validated public env (NEXT_PUBLIC_API_URL),
// falling back to the local dev server. Kept in one place (src/lib/env.ts).
// Resolved lazily in the constructor so importing this module never requires
// env to be present (unit tests, non-browser contexts).

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function parseError(res: Response): Promise<string> {
  let detail = res.statusText;
  try {
    const body: unknown = await res.json();
    if (typeof body === "object" && body !== null && "detail" in body) {
      const d: unknown = body.detail;
      if (typeof d === "string") detail = d;
    }
  } catch {
    // non-JSON error body; keep statusText
  }
  return detail;
}

export class ApiClient {
  private readonly baseUrl: string;
  private readonly getToken: (() => Promise<string | null>) | undefined;

  constructor(options?: ApiClientOptions) {
    this.baseUrl = options?.baseUrl ?? readPublicEnvSafe().apiBaseUrl;
    this.getToken = options?.getToken;
  }

  private async send(
    path: string,
    init: RequestInit,
  ): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    if (init.body !== undefined && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    if (this.getToken !== undefined) {
      const token = await this.getToken();
      if (token) headers.set("Authorization", `Bearer ${token}`);
    }
    const res = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    if (!res.ok) {
      throw new ApiError(res.status, await parseError(res));
    }
    return res;
  }

  async get<T>(path: string, schema: Schema<T>): Promise<T> {
    const res = await this.send(path, { method: "GET" });
    return schema.parse((await res.json()) as unknown);
  }

  async post<T>(path: string, body: unknown, schema: Schema<T>): Promise<T> {
    const res = await this.send(path, {
      method: "POST",
      body: JSON.stringify(body),
    });
    return schema.parse((await res.json()) as unknown);
  }

  async patch<T>(path: string, body: unknown, schema: Schema<T>): Promise<T> {
    const res = await this.send(path, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    return schema.parse((await res.json()) as unknown);
  }

  async delete(path: string): Promise<void> {
    await this.send(path, { method: "DELETE" });
  }

  async putVoid(path: string, body: unknown): Promise<void> {
    const res = await this.send(path, {
      method: "PUT",
      body: JSON.stringify(body),
    });
    // 204 No Content: no body to parse.
    if (res.status !== 204) await res.json().catch(() => undefined);
  }
}

export function createApiClient(options?: ApiClientOptions): ApiClient {
  return new ApiClient(options);
}