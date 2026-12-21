import { z } from "zod";

import {
  isWorkspaceId,
  isWorkspaceRole,
  type WorkspaceId,
  type WorkspaceRole,
} from "@teammate/shared";

import type { ApiClient } from "@/lib/api/client";

export interface WorkspaceSummary {
  id: WorkspaceId;
  name: string;
  slug: string;
  role: WorkspaceRole;
}

export interface WorkspaceRepository {
  list(): Promise<WorkspaceSummary[]>;
  create(name: string, slug: string): Promise<WorkspaceSummary>;
}

const WorkspaceResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  role: z.string(),
});

function toSummary(row: { id: string; name: string; slug: string; role: string }): WorkspaceSummary | null {
  if (!isWorkspaceId(row.id)) return null;
  if (typeof row.name !== "string" || row.name.length === 0) return null;
  if (typeof row.slug !== "string" || row.slug.length === 0) return null;
  if (!isWorkspaceRole(row.role)) return null;
  return { id: row.id, name: row.name, slug: row.slug, role: row.role };
}

/**
 * Workspace list/create over the FastAPI backend. `GET /workspaces` returns
 * the caller's memberships joined with their workspaces; `POST /workspaces`
 * creates a workspace and makes the creator its owner.
 */
export function createWorkspaceRepository(api: ApiClient): WorkspaceRepository {
  return {
    async list(): Promise<WorkspaceSummary[]> {
      const rows = await api.get(
        "/api/v1/workspaces",
        z.array(WorkspaceResponseSchema),
      );
      const summaries: WorkspaceSummary[] = [];
      for (const row of rows) {
        const summary = toSummary(row);
        if (summary) summaries.push(summary);
      }
      return summaries;
    },
    async create(name: string, slug: string): Promise<WorkspaceSummary> {
      const row = await api.post(
        "/api/v1/workspaces",
        { name, slug },
        WorkspaceResponseSchema,
      );
      const summary = toSummary(row);
      if (!summary) throw new Error("Invalid workspace returned from API");
      return summary;
    },
  };
}