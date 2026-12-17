# ADR-0011: Comment sync has no adapter seam yet, and that is a known gap

- Status: accepted
- Date: 2026-12-17
- Deciders: project owner

## Context

Cards sync through three pieces: an adapter module, a repository, and a reducer.

`apps/web/src/components/board/useBoardCardSync.ts` is the adapter. It owns the storage contract for the offline queue: `restoreStoredWrites` reads the persisted queue and partitions it into fresh and stale writes, `persistQueue` mirrors the live queue back to storage and clears it when empty, and `resolveJwtUserId` decodes the `sub` claim out of the Supabase access token so writes carry a branded `UserId`. BoardShell calls that module and pairs it with `createCardRepository` in `apps/web/lib/cards/cardRepository.ts` and `cardReducer` in `apps/web/lib/cards/cardReducer.ts`. The reducer holds optimistic, ack, and remote transitions, and the repository holds the writes themselves. `createOfflineQueue` in `apps/web/lib/cards/offlineQueue.ts` replays failed writes through the card repository, and card realtime arrives through `useRealtimeChannel` in `apps/web/lib/realtime/useRealtimeChannel.ts`.

Comments have the repository and the reducer. `createCommentRepository` in `apps/web/lib/cards/commentRepository.ts` lists, creates, and deletes comment rows. `commentReducer` in `apps/web/lib/cards/commentReducer.ts` holds one list per card plus the snapshot ids that let a hydrate tell a deleted row from a row written after the query.

There is no third piece for comments. `BoardShell` (`apps/web/src/components/board/BoardShell.tsx`) owns the comment state hook, the hydrate inside the board load, the reload path, the optimistic add and delete handlers, and a second `supabase.channel("comments-realtime")` subscription for comment inserts and deletes. The card path and the comment path therefore have different shapes for the same job: one has an adapter boundary, the other has component-owned wiring.

## Decision

Keep the current wiring for now, record the asymmetry, and name the shape the future work takes.

The comment path stays as it is: repository, reducer, and inline CRUD plus realtime subscription in `BoardShell`. No comment adapter is built in this pass.

The intended future shape is a `useCommentSync` seam, the comment counterpart to `useBoardCardSync`. It would own the comment CRUD handlers, the optimistic id minting, the comment realtime subscription, and the identity resolution, and it would be wired to `createCommentRepository` and `commentReducer` the way the card side is wired to `createCardRepository` and `cardReducer`. BoardShell would consume one object instead of owning comment mechanics itself.

That seam is not built yet because comments are one list per card. The state is smaller, the concurrency surface is smaller, and the inline handlers are short enough that a module would add a boundary without removing a decision. The board design review reached the same conclusion and left the comment reducer alone until comments acquire real state, such as reactions, threads, or edit history. When that happens, the seam is the intended landing point.

This is a known gap, not a contradiction. The comment path already honors [ADR-0004](0004-realtime-through-the-database.md): comment rows propagate through Postgres and the `comments` table is in the `supabase_realtime` publication, exactly like the card table. It also honors [ADR-0006](0006-last-write-wins-not-crdt.md): a comment write that lands last wins, and the reducer's `upsert` replaces a row with the same id rather than merging it. A future `useCommentSync` keeps both. It subscribes to the database rather than introducing an API broadcast, and it keeps last-write-wins rather than adding a merge for comments. Comment ids are minted client-side as ULIDs, the same pattern [ADR-0007](0007-ulids-and-optimistic-queue.md) sets for cards, so the optimistic row and the server row share one identity and the realtime echo does not duplicate it.

## Alternatives considered

| Option | Why not |
|---|---|
| Build `useCommentSync` now | Comments are one list per card and one channel. The module would add a boundary without removing a decision, and the card board has no comment-scale second consumer for it. |
| Fold comments into `cardReducer` | Couples board state to comment state. Comment rows cascade away with their card and hydrate per card, so their lifecycle is not the card lifecycle. The comment reducer's snapshot ids exist for a reason the card reducer does not need. |
| Leave the asymmetry permanent and unrecorded | The gap then reads as an oversight each time someone reads the board component, and the next person to touch comment realtime has no stated target shape to build toward. |
| Keep comment CRUD in `BoardShell` but move only the realtime subscription | Splits one concern across two owners. The subscription and the handlers that feed it belong behind the same seam. |

## Consequences

The board component keeps both card and comment mechanics for now, so it stays longer than it otherwise would. That is the accepted cost of not extracting a seam that has one consumer.

The asymmetry is now written down. Future work on comments has a stated target: `useCommentSync`, mirroring `useBoardCardSync`, wired to the existing `createCommentRepository` and `commentReducer`, keeping database-driven realtime and last-write-wins.

Comment writes still have no offline queue. A failed comment create drops the optimistic row, and a failed delete reloads the list. That gap is separate from the adapter seam and is not claimed to be solved by it.

## Files involved

- `apps/web/src/components/board/useBoardCardSync.ts` — card sync adapter: queue restore, stale partition, persist, JWT user id.
- `apps/web/src/components/board/BoardShell.tsx` — owns card wiring and, today, the comment CRUD handlers and the `comments-realtime` subscription.
- `apps/web/lib/cards/cardRepository.ts`, `apps/web/lib/cards/cardReducer.ts` — card repository and reducer.
- `apps/web/lib/cards/commentRepository.ts`, `apps/web/lib/cards/commentReducer.ts` — comment repository and reducer.
- `apps/web/lib/cards/offlineQueue.ts`, `apps/web/lib/cards/offlineQueueStorage.ts` — card offline queue and its persisted storage contract.
- `apps/web/lib/realtime/useRealtimeChannel.ts` — card realtime subscription, through the database.
- `apps/web/src/components/card/Card.tsx`, `apps/web/src/components/card/Comments.tsx` — comment UI, fed by the comment reducer state.
- `supabase/migrations/001_init.sql`, `supabase/migrations/002_realtime_publication.sql` — `comments` table and its presence in the `supabase_realtime` publication.
- `docs/adr/0004-realtime-through-the-database.md`, `docs/adr/0006-last-write-wins-not-crdt.md`, `docs/adr/0007-ulids-and-optimistic-queue.md` — decisions this seam must keep.
