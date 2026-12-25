-- Take the workspace row lock on INSERT too. The update handler locks the
-- workspace row before reading the owner count; an owner INSERT could
-- otherwise commit after a stale count and cause a false 409. The insert
-- policy 010 still governs who may insert which role.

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
  -- Inserts only need the serialization lock; the insert policy owns the
  -- role matrix.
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

  -- A workspace deletion cascades memberships; the parent is already gone.
  if tg_op = 'DELETE'
    and not exists (select 1 from workspaces w where w.id = old.workspace_id) then
    return old;
  end if;

  -- Serialize role changes per workspace. The API takes the same lock before
  -- reading the owner count; direct writes take it here.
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

  -- UPDATE: non-owners cannot touch an owner row or create a new owner.
  if (old.role = 'owner' or new.role = 'owner')
    and (v_actor_role is null or v_actor_role <> 'owner') then
    raise exception 'only owners can change owner roles'
      using errcode = '42501';
  end if;

  -- Last owner invariant for a real role change.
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

  -- Moving an owner out of a workspace must leave that workspace with one.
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