
drop policy if exists workspace_members_insert on workspace_members;

create policy workspace_members_insert on workspace_members
  for insert with check (
    workspace_role_of(workspace_id) = 'owner'
    or (workspace_role_of(workspace_id) = 'admin' and role <> 'owner')
    or (
      user_id = auth.uid()
      and role = 'owner'
      and is_workspace_creator(workspace_id)
      and has_no_other_members(workspace_id, auth.uid())
    )
  );