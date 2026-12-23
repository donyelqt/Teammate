-- Presence writes must be scoped to workspaces the caller belongs to.
--
-- The previous card_presence_write policy only checked ``user_id = auth.uid()``,
-- so any authenticated user could insert/update a presence row for any card,
-- including cards in workspaces they do not belong to. The select policy was
-- already membership-scoped; the write was not. Replace it so writes require
-- membership in the card's workspace (and ownership of their own row).

drop policy if exists card_presence_write on card_presence;

create policy card_presence_write on card_presence
  for all
  using (
    user_id = auth.uid()
    and exists (
      select 1
      from cards c
      join lists l on l.id = c.list_id
      join boards b on b.id = l.board_id
      join workspace_members m on m.workspace_id = b.workspace_id
      where c.id = card_presence.card_id and m.user_id = auth.uid()
    )
  )
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from cards c
      join lists l on l.id = c.list_id
      join boards b on b.id = l.board_id
      join workspace_members m on m.workspace_id = b.workspace_id
      where c.id = card_presence.card_id and m.user_id = auth.uid()
    )
  );
