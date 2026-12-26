
create or replace function is_workspace_creator(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from workspaces w
    where w.id = target
      and w.created_by = auth.uid()
  );
$$;

create or replace function has_no_other_members(target uuid, actor uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1
    from workspace_members m
    where m.workspace_id = target
      and m.user_id <> actor
  );
$$;

revoke all on function is_workspace_creator(uuid) from public, anon;
revoke all on function has_no_other_members(uuid, uuid) from public, anon;
grant execute on function is_workspace_creator(uuid) to authenticated;
grant execute on function has_no_other_members(uuid, uuid) to authenticated;

drop policy if exists workspace_members_insert on workspace_members;

create policy workspace_members_insert on workspace_members
  for insert with check (
    workspace_role_of(workspace_id) in ('owner', 'admin')
    or (
      user_id = auth.uid()
      and role = 'owner'
      and is_workspace_creator(workspace_id)
      and has_no_other_members(workspace_id, auth.uid())
    )
  );

create or replace function workspace_members_keep_one()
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

    if (
      select count(*)
      from workspace_members m
      where m.workspace_id = old.workspace_id
    ) <= 1 then
      raise exception 'workspace must keep at least one member'
        using errcode = '23514';
    end if;
  end if;

  return old;
end;
$$;

drop trigger if exists workspace_members_keep_one on workspace_members;
create trigger workspace_members_keep_one
before delete on workspace_members
for each row execute function workspace_members_keep_one();