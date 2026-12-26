
create or replace function workspace_members_keep_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_workspace_id uuid;
  v_actor_role text;
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from workspaces w where w.id = new.workspace_id) then
      perform 1 from workspaces w where w.id = new.workspace_id for update;
    end if;
    return new;
  end if;

  v_workspace_id := case
    when tg_op = 'DELETE' then old.workspace_id
    else new.workspace_id
  end;

  if tg_op = 'DELETE'
    and not exists (select 1 from workspaces w where w.id = old.workspace_id) then
    return old;
  end if;

  if exists (select 1 from workspaces w where w.id = v_workspace_id) then
    perform 1 from workspaces w where w.id = v_workspace_id for update;
  end if;

  select m.role into v_actor_role
  from workspace_members m
  where m.workspace_id = v_workspace_id
    and m.user_id = auth.uid();

  if tg_op = 'DELETE' then
    if old.role = 'owner' and (v_actor_role is null or v_actor_role <> 'owner') then
      raise exception 'only owners can delete an owner'
        using errcode = '42501';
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

  if (old.role = 'owner' or new.role = 'owner')
    and (v_actor_role is null or v_actor_role <> 'owner') then
    raise exception 'only owners can change owner roles'
      using errcode = '42501';
  end if;

  if new.role is distinct from old.role
    and new.role is distinct from 'owner'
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
before insert or update or delete on workspace_members
for each row execute function workspace_members_keep_owner();