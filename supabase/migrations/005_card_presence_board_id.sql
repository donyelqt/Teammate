-- card_presence has no board_id, yet the realtime subscription filters on it.
-- Without the column the server rejects the filter ("invalid column for filter
-- board_id"), so no presence rows ever reach any client.
--
-- board_id is derived from the card's list, the same way log_activity derives it
-- for activity_events. The trigger covers insert and update: the repository upserts
-- and touches only last_seen on conflict, so an insert-only trigger would leave a
-- row NULL forever.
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
  if new.board_id is null then
    select l.board_id
      into new.board_id
    from public.cards c
    join public.lists l on l.id = c.list_id
    where c.id = new.card_id;
  end if;
  return new;
end;
$$;

drop trigger if exists card_presence_set_board on public.card_presence;
create trigger card_presence_set_board
before insert or update on public.card_presence
for each row execute function public.card_presence_set_board();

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
