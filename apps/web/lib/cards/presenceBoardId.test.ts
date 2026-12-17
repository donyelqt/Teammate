import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

/**
 * Schema-level regression for the realtime presence bug.
 *
 * `card_presence` has no board_id column, but the subscription filters on it.
 * The server rejects a filter on a missing column, so no presence row reaches
 * any client. This test guards the two invariants the fix depends on:
 *
 *   1. board_id exists and equals the board of the row's card, and
 *   2. the repository's upsert repairs board_id on the update branch, because
 *      the repository only writes last_seen on conflict.
 *
 * Both need the real database. Skipped when SUPABASE_URL is unset.
 *
 * No generated database types are checked in, so the select shapes below are
 * widened by hand rather than asserted against a schema type.
 */
const URL = process.env.SUPABASE_URL!;
const ANON_KEY = process.env.SUPABASE_ANON_KEY!;
const DEMO_EMAIL = process.env.SUPABASE_DEMO_EMAIL!;
const DEMO_PASSWORD = process.env.SUPABASE_DEMO_PASSWORD!;

const describeDb =
  URL && ANON_KEY && DEMO_EMAIL && DEMO_PASSWORD ? describe : describe.skip;

type CardRow = { id: string; lists: { board_id: string } | null };
type PresenceRow = { board_id: string | null };

async function authenticatedClient() {
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { error: signInError } = await client.auth.signInWithPassword({
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
  });
  if (signInError) throw signInError;

  const result = (await client
    .from("cards")
    .select("id, lists!inner(board_id)")
    .limit(1)
    .single()) as unknown as { data: CardRow | null; error: unknown };

  if (result.error || !result.data) throw new Error("no card to test against");
  if (!result.data.lists) throw new Error("card has no board");

  const { data: user, error: userError } = await client.auth.getUser();
  if (userError || !user.user) throw new Error("demo user has no id");

  return {
    client,
    cardId: result.data.id,
    boardId: result.data.lists.board_id,
    userId: user.user.id,
  };
}

async function readBoardId(
  client: SupabaseClient,
  editorSession: string,
): Promise<string | null> {
  const { data, error } = await client
    .from("card_presence")
    .select("board_id")
    .eq("editor_session", editorSession)
    .single() as unknown as { data: PresenceRow | null; error: unknown };
  if (error) throw error;
  return data?.board_id ?? null;
}

describeDb("card_presence board_id derivation", () => {
  it("fills board_id from the row's card", async () => {
    const { client, cardId, boardId, userId } = await authenticatedClient();
    const editorSession = `test-${Date.now()}`;

    const { error: writeError } = await client.from("card_presence").upsert({
      card_id: cardId,
      user_id: userId,
      editor_session: editorSession,
      last_seen: new Date().toISOString(),
    });
    if (writeError) throw writeError;

    expect(await readBoardId(client, editorSession)).toBe(boardId);

    await client.from("card_presence").delete().eq("editor_session", editorSession);
  });

  it("repairs board_id when the repository upserts an existing row", async () => {
    const { client, cardId, boardId, userId } = await authenticatedClient();
    const editorSession = `test-${Date.now()}`;

    const row = {
      card_id: cardId,
      user_id: userId,
      editor_session: editorSession,
      last_seen: new Date().toISOString(),
    };

    const { error: insertError } = await client
      .from("card_presence")
      .upsert(row, { onConflict: "card_id,user_id,editor_session" });
    if (insertError) throw insertError;

    // The trigger cannot recover this on insert alone. The repository's upsert
    // writes only last_seen on conflict, so this is the branch that must be
    // covered by the trigger's update clause.
    const { error: nullifyError } = await client
      .from("card_presence")
      .update({ board_id: null })
      .eq("editor_session", editorSession);
    if (nullifyError) throw nullifyError;

    const { error: upsertError } = await client
      .from("card_presence")
      .upsert(row, { onConflict: "card_id,user_id,editor_session" });
    if (upsertError) throw upsertError;

    expect(await readBoardId(client, editorSession)).toBe(boardId);

    await client.from("card_presence").delete().eq("editor_session", editorSession);
  });
});
