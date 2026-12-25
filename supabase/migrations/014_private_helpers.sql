-- Move generic DML helpers out of the exposed public schema. These functions
-- take a table name and parent id and run dynamic SQL. They are implemented by
-- triggers, not by clients. Keeping them in public with EXECUTE to anon and
-- authenticated made any API caller able to invoke unguarded table updates.

create schema if not exists private;

alter function public.claim_position(text, uuid, integer, text, text) set schema private;
alter function public.compact_positions(text, text, uuid, uuid) set schema private;
alter function public.log_activity() set schema private;
alter function public.prune_stale_presence() set schema private;

revoke execute on function private.claim_position(text, uuid, integer, text, text)
  from public, anon, authenticated;
revoke execute on function private.compact_positions(text, text, uuid, uuid)
  from public, anon, authenticated;
revoke execute on function private.log_activity()
  from public, anon, authenticated;
revoke execute on function private.prune_stale_presence()
  from public, anon, authenticated;

-- The reorder trigger calls compact_positions by name. After the move it must
-- schema-qualify the private function or every insert/update that touches
-- position fails with 42883.
create or replace function public.reorder_positions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  parent_col text;
  parent_val uuid;
  old_val uuid;
  anchor_id uuid;
begin
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_table_name = 'boards' then
    parent_col := 'workspace_id';
  elsif tg_table_name = 'lists' then
    parent_col := 'board_id';
  else
    parent_col := 'list_id';
  end if;

  if tg_op = 'DELETE' then
    if tg_table_name = 'boards' then
      parent_val := old.workspace_id;
    elsif tg_table_name = 'lists' then
      parent_val := old.board_id;
    else
      parent_val := old.list_id;
    end if;
    old_val := parent_val;
    anchor_id := old.id;
  else
    if tg_table_name = 'boards' then
      parent_val := new.workspace_id;
      old_val := old.workspace_id;
    elsif tg_table_name = 'lists' then
      parent_val := new.board_id;
      old_val := old.board_id;
    else
      parent_val := new.list_id;
      old_val := old.list_id;
    end if;
    anchor_id := new.id;
  end if;

  perform private.compact_positions(tg_table_name, parent_col, parent_val, anchor_id);

  if tg_op = 'UPDATE' and old_val is distinct from parent_val then
    perform private.compact_positions(tg_table_name, parent_col, old_val, anchor_id);
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;