import {
  boardsResponseSchema,
  BoardResponseSchema,
  isBoardId,
  isWorkspaceId,
  listsResponseSchema,
  type BoardId,
  type WorkspaceId,
} from "@teammate/shared";
import type { ApiClient } from "@/lib/api/client";
import type { BoardList } from "@/lib/boards/listRow";
import { sortLists, strictParseListRow } from "@/lib/boards/listRow";

export interface BoardSummary {
  readonly id: BoardId;
  readonly name: string;
  readonly workspaceId: WorkspaceId | null;
}

export interface BoardRepository {
  /** The board's name and workspace id (for the header). */
  get(boardId: BoardId): Promise<{ name: string; workspaceId: string | null }>;
  /** The board's lists, ordered by position. */
  list(boardId: BoardId): Promise<BoardList[]>;
  /** Every board the caller can see, for the workspace switcher. */
  listAll(): Promise<BoardSummary[]>;
}

/**
 * Board metadata over the FastAPI backend. The backend enforces RLS against the
 * caller's Supabase-verified JWT, so the web sends only the access token.
 */
export function createBoardRepository(api: ApiClient): BoardRepository {
  return {
    async get(boardId: BoardId) {
      const row = await api.get(`/api/v1/boards/${boardId}`, BoardResponseSchema);
      return {
        name: row.name,
        workspaceId: row.workspace_id || null,
      };
    },
    async list(boardId: BoardId) {
      const rows = await api.get(
        `/api/v1/boards/${boardId}/lists`,
        listsResponseSchema,
      );
      return sortLists(rows.map((row) => strictParseListRow(row)));
    },
    async listAll() {
      const rows = await api.get(
        "/api/v1/boards",
        boardsResponseSchema,
      );
      const summaries: BoardSummary[] = [];
      for (const row of rows) {
        if (!isBoardId(row.id) || row.name.length === 0) continue;
        summaries.push({
          id: row.id,
          name: row.name,
          workspaceId: isWorkspaceId(row.workspace_id) ? row.workspace_id : null,
        });
      }
      return summaries;
    },
  };
}
