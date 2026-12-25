-- Enforce the product rule that a card, list, or board stays in its
-- workspace. A user who is a member of two workspaces must not be able to
-- move a row across the boundary with a direct write. The API has a pre-check,
-- but the database is the boundary that direct Supabase clients also hit.

create or replace function public.cards_keep_workspace()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  old_workspace uuid;
  new_workspace uuid;
begin
  if new.list_id is not distinct from old.list_id then
    return new;
  end if;

  select b.workspace_id into old_workspace
  from public.lists l
  join public.boards b on b.id = l.board_id
  where l.id = old.list_id;

  select b.workspace_id into new_workspace
  from public.lists l
  join public.boards b on b.id = l.board_id
  where l.id = new.list_id;

  if old_workspace is null or new_workspace is null or old_workspace <> new_workspace then
    raise exception 'card cannot move across workspaces'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists cards_keep_workspace on public.cards;
create trigger cards_keep_workspace
before update of list_id on public.cards
for each row
execute function public.cards_keep_workspace();

create or replace function public.lists_keep_workspace()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  old_workspace uuid;
  new_workspace uuid;
begin
  select b.workspace_id into old_workspace
  from public.boards b
  where b.id = old.board_id;

  select b.workspace_id into new_workspace
  from public.boards b
  where b.id = new.board_id;

  if old_workspace is null or new_workspace is null or old_workspace <> new_workspace then
    raise exception 'list cannot move across workspaces'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists lists_keep_workspace on public.lists;
create trigger lists_keep_workspace
before update of board_id on public.lists
for each row
execute function public.lists_keep_workspace();

create or replace function public.boards_keep_workspace()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.workspace_id is distinct from old.workspace_id then
    raise exception 'board cannot change workspace'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists boards_keep_workspace on public.boards;
create trigger boards_keep_workspace
before update of workspace_id on public.boards
for each row
execute function public.boards_keep_workspace();