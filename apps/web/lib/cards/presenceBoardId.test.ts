import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

/**
 * Schema-level regression for the realtime presence bug.
 *
 * `card_presence` has no board_id column, but the subscription filters on it.
 * The server rejects a filter on a missing column, so no presence row reaches
 * any client. These tests guard the invariants the fix depends on:
 *
 *   1. board_id exists and equals the board of the row's card, and
 *   2. the repository's upsert repairs board_id on the update branch, because
 *      the repository only writes last_seen on conflict, and
 *   3. a client cannot write a board_id that disagrees with its card, and
 *   4. board_id follows the card when the card moves to another board.
 *
 * Both need the real database. Skipped when SUPABASE_URL is unset.
 *
 * No generated database types are checked in, so the select shapes below are
 * widened by hand rather than asserted against a schema type.
 */
// Integration test against the local Supabase stack. The URL and key come
// from the same validated contract the app uses; the demo credentials are
// test-only and never ship to the browser. These reads are the one place the
// lint rule is waived, because the rule guards the browser contract and this
// file has no browser bundle.
import { readPublicEnvSafe } from "../../src/lib/env";

function readTestEnv(): { supabaseUrl: string; supabaseAnonKey: string } {
  try {
    return readPublicEnvSafe();
  } catch {
    return { supabaseUrl: "", supabaseAnonKey: "" };
  }
}

const { supabaseUrl: URL, supabaseAnonKey: ANON_KEY } = readTestEnv();
// eslint-disable-next-line no-restricted-properties -- test credential, not a public key
const DEMO_EMAIL = process.env.SUPABASE_DEMO_EMAIL as string;
// eslint-disable-next-line no-restricted-properties -- test credential, not a public key
const DEMO_PASSWORD = process.env.SUPABASE_DEMO_PASSWORD as string;

const describeDb =
  URL && ANON_KEY && DEMO_EMAIL && DEMO_PASSWORD ? describe : describe.skip;

type CardRow = { id: string; lists: { board_id: string } | null };
type PresenceRow = { board_id: string | null };
type ListRow = { id: string };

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

async function firstListOn(
  client: SupabaseClient,
  boardId: string,
): Promise<string> {
  const { data, error } = await client
    .from("lists")
    .select("id")
    .eq("board_id", boardId)
    .limit(1)
    .single() as unknown as { data: ListRow | null; error: unknown };
  if (error || !data) throw new Error(`no list on board ${boardId}`);
  return data.id;
}

function presenceRow(cardId: string, userId: string, editorSession: string) {
  return {
    card_id: cardId,
    user_id: userId,
    editor_session: editorSession,
    last_seen: new Date().toISOString(),
  };
}

describeDb("card_presence board_id derivation", () => {
  it("fills board_id from the row's card", async () => {
    const { client, cardId, boardId, userId } = await authenticatedClient();
    const editorSession = `test-${Date.now()}`;

    const { error: writeError } = await client
      .from("card_presence")
      .upsert(presenceRow(cardId, userId, editorSession));
    if (writeError) throw writeError;

    expect(await readBoardId(client, editorSession)).toBe(boardId);

    await client.from("card_presence").delete().eq("editor_session", editorSession);
  });

  it("repairs board_id when the repository upserts an existing row", async () => {
    const { client, cardId, boardId, userId } = await authenticatedClient();
    const editorSession = `test-${Date.now()}`;

    const { error: insertError } = await client
      .from("card_presence")
      .upsert(presenceRow(cardId, userId, editorSession), {
        onConflict: "card_id,user_id,editor_session",
      });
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
      .upsert(presenceRow(cardId, userId, editorSession), {
        onConflict: "card_id,user_id,editor_session",
      });
    if (upsertError) throw upsertError;

    expect(await readBoardId(client, editorSession)).toBe(boardId);

    await client.from("card_presence").delete().eq("editor_session", editorSession);
  });

  it("never trusts a client-supplied board_id", async () => {
    const { client, cardId, boardId, userId } = await authenticatedClient();
    const editorSession = `test-${Date.now()}`;

    // The card is on its own board. Claim a different one on write. The trigger
    // must overwrite it with the card's real board.
    const { error: writeError } = await client
      .from("card_presence")
      .upsert(
        { ...presenceRow(cardId, userId, editorSession), board_id: "00000000-0000-0000-0000-000000000000" },
        { onConflict: "card_id,user_id,editor_session" },
      );
    if (writeError) throw writeError;

    expect(await readBoardId(client, editorSession)).toBe(boardId);

    await client.from("card_presence").delete().eq("editor_session", editorSession);
  });

  it("follows a card when it moves to another board", async () => {
    const { client, cardId, boardId, userId } = await authenticatedClient();
    const editorSession = `test-${Date.now()}`;

    const { error: insertError } = await client
      .from("card_presence")
      .upsert(presenceRow(cardId, userId, editorSession), {
        onConflict: "card_id,user_id,editor_session",
      });
    if (insertError) throw insertError;

    expect(await readBoardId(client, editorSession)).toBe(boardId);

    // Move the card to another board the demo user can see.
    const { data: other } = await client
      .from("boards")
      .select("id")
      .neq("id", boardId)
      .limit(1)
      .single() as unknown as { data: { id: string } | null; error: unknown };
    if (!other) return; // single-board workspace: nothing to move to

    const { error: moveError } = await client
      .from("cards")
      .update({ list_id: await firstListOn(client, other.id) })
      .eq("id", cardId);
    if (moveError) throw moveError;

    expect(await readBoardId(client, editorSession)).toBe(other.id);

    await client.from("card_presence").delete().eq("editor_session", editorSession);
  });
});
