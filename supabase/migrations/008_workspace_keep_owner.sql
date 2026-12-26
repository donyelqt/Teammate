
create or replace function workspace_members_keep_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if not exists (
      select 1 from workspaces w where w.id = old.workspace_id
    ) then
      return old;
    end if;

    if old.role = 'owner'
      and not exists (
        select 1
        from workspace_members m
        where m.workspace_id = old.workspace_id
          and m.role = 'owner'
          and m.user_id <> old.user_id
      ) then
      raise exception 'workspace must keep at least one owner'
        using errcode = '23514';
    end if;

    return old;
  end if;

  if new.role is distinct from 'owner'
    and not exists (
      select 1
      from workspace_members m
      where m.workspace_id = new.workspace_id
        and m.role = 'owner'
        and m.user_id <> new.user_id
    ) then
    raise exception 'workspace must keep at least one owner'
      using errcode = '23514';
  end if;

  if old.workspace_id is distinct from new.workspace_id
    and old.role = 'owner'
    and not exists (
      select 1
      from workspace_members m
      where m.workspace_id = old.workspace_id
        and m.role = 'owner'
        and m.user_id <> old.user_id
    ) then
    raise exception 'workspace must keep at least one owner'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists workspace_members_keep_owner on workspace_members;
create trigger workspace_members_keep_owner
before update or delete on workspace_members
for each row execute function workspace_members_keep_owner();