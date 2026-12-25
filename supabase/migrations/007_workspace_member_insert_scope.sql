-- Membership inserts must not let a member join a workspace they do not belong to.
--
-- The previous policy allowed any authenticated user to insert a row for
-- themselves into any workspace with any role. That is a privilege escalation:
-- a member of one workspace could become an owner of another. Replace it with
-- the real boundary:
--   * an owner or admin of the target workspace may add members;
--   * the creator of a brand-new workspace may insert themselves as owner,
--     which is the only self-insert the application needs (create_workspace).
--
-- The creator has no membership yet, so the normal select policies cannot see
-- the workspace row or the existing member count. The helpers below are
-- security definer and return booleans only. They keep the creator check and
-- the "no other members" check inside the policy without leaking workspace
-- metadata to a direct function call.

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

-- A creator must not be able to re-enter as owner after leaving. The insert
-- above only allows the creator when no other member exists. Prevent the last
-- member from leaving so the workspace cannot be drained to zero memberships,
-- which would otherwise reopen that path. Cascade deletes from workspaces are
-- allowed: the parent row is gone by then.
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