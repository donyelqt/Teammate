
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
