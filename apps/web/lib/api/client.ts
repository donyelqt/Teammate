import { z } from "zod";

import { readPublicEnvSafe } from "@/lib/env";

export interface ApiClientOptions {
  baseUrl?: string;
}

// API base URL comes from the validated public env (NEXT_PUBLIC_API_URL),
// falling back to the local dev server. Kept in one place (src/lib/env.ts).
const API_BASE = readPublicEnvSafe().apiBaseUrl;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export class ApiClient {
  private readonly baseUrl: string;

  constructor(options?: ApiClientOptions) {
    this.baseUrl = options?.baseUrl ?? API_BASE;
  }

  async get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`);
    if (!res.ok) {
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
      throw new ApiError(res.status, detail);
    }
    const body = (await res.json()) as unknown;
    return schema.parse(body);
  }

  async post<T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new ApiError(res.status, res.statusText);
    }
    const data = (await res.json()) as unknown;
    return schema.parse(data);
  }
}

export function createApiClient(options?: ApiClientOptions): ApiClient {
  return new ApiClient(options);
}