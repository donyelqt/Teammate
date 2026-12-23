import { z } from "zod";

/**
 * Wire shapes of the FastAPI backend (`apps/api/server/routers/*`), mirrored
 * here as the single source of truth for the web data layer. Every repository
 * validates its API responses against these schemas before mapping to domain
 * types, so the contract and the handlers cannot drift silently.
 *
 * The handlers return exactly these fields (see the `...Response` Pydantic
 * models); zod strips any extras a handler might later add, which keeps the
 * web contract strict about what the web actually consumes.
 */

export const HealthResponseSchema = z.object({
  status: z.string(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const BoardResponseSchema = z.object({
  id: z.string(),
  workspace_id: z.string(),
  name: z.string(),
  position: z.number(),
  created_by: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type BoardResponse = z.infer<typeof BoardResponseSchema>;

export const ListResponseSchema = z.object({
  id: z.string(),
  board_id: z.string(),
  name: z.string(),
  position: z.number(),
  wip_limit: z.number().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type ListResponse = z.infer<typeof ListResponseSchema>;

export const CardResponseSchema = z.object({
  id: z.string(),
  list_id: z.string(),
  title: z.string(),
  description: z.string(),
  position: z.number(),
  assignee_ids: z.array(z.string()),
  due_at: z.string().nullable(),
  labels: z.array(z.string()),
  archived_at: z.string().nullable(),
  created_by: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type CardResponse = z.infer<typeof CardResponseSchema>;

export const CommentResponseSchema = z.object({
  id: z.string(),
  card_id: z.string(),
  author_id: z.string(),
  body: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type CommentResponse = z.infer<typeof CommentResponseSchema>;

export const WorkspaceResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  role: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type WorkspaceResponse = z.infer<typeof WorkspaceResponseSchema>;


export const MemberResponseSchema = z.object({
  user_id: z.string(),
  email: z.string().nullable(),
  display_name: z.string().nullable(),
  role: z.string(),
});

export type MemberResponse = z.infer<typeof MemberResponseSchema>;

export const membersResponseSchema = z.array(MemberResponseSchema);

export const ApiErrorSchema = z.object({
  detail: z.string(),
});

export type ApiError = z.infer<typeof ApiErrorSchema>;

/** Generic paginated/list envelopes are arrays; these helpers keep call sites terse. */
export const boardsResponseSchema = z.array(BoardResponseSchema);
export const listsResponseSchema = z.array(ListResponseSchema);
export const cardsResponseSchema = z.array(CardResponseSchema);
export const commentsResponseSchema = z.array(CommentResponseSchema);
export const workspacesResponseSchema = z.array(WorkspaceResponseSchema);