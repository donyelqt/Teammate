-- card_presence has no board_id, yet the realtime subscription filters on it.
-- Without the column the server rejects the filter ("invalid column for filter
-- board_id"), so no presence rows ever reach any client.
--
-- board_id is derived from the card's list, the same way log_activity derives it
-- for activity_events. The trigger always overwrites board_id instead of filling
-- only NULL: the write policy authorizes by user_id alone, so a client could
-- otherwise attach a card on one board to a row filtered under another.
--
-- A card can change boards by moving its list_id. An AFTER trigger on cards
-- re-derives that card's presence rows. It must be AFTER, not BEFORE: a BEFORE
-- trigger sees the old list_id, so the re-derivation would keep the old board.
-- A BEFORE trigger that returns NULL also cancels the update entirely.
--
-- Backfill existing rows so historical presence is not stranded on NULL.
alter table public.card_presence
  add column if not exists board_id uuid references public.boards(id) on delete cascade;

create or replace function public.card_presence_set_board()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  select l.board_id
    into new.board_id
  from public.cards c
  join public.lists l on l.id = c.list_id
  where c.id = new.card_id;
  return new;
end;
$$;

drop trigger if exists card_presence_set_board on public.card_presence;
create trigger card_presence_set_board
before insert or update on public.card_presence
for each row execute function public.card_presence_set_board();

-- When a card moves boards, refresh the board_id on its presence rows.
create or replace function public.card_presence_follow_card_board()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.list_id is distinct from old.list_id then
    update public.card_presence p
      set board_id = (select l.board_id from public.lists l where l.id = new.list_id)
    where p.card_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists card_presence_follow_card_board on public.cards;
create trigger card_presence_follow_card_board
after update of list_id on public.cards
for each row execute function public.card_presence_follow_card_board();

-- Rows written before this migration have board_id = NULL. Derive them now.
update public.card_presence p
set board_id = (
  select l.board_id
  from public.cards c
  join public.lists l on l.id = c.list_id
  where c.id = p.card_id
)
where p.board_id is null
  and exists (
    select 1
    from public.cards c
    join public.lists l on l.id = c.list_id
    where c.id = p.card_id
  );
