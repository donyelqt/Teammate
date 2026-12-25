-- Only owners may insert owner rows. Admins keep admin/member/viewer inserts.
--
-- 007 allowed an owner or admin to insert any role, so an admin could add
-- themselves or someone else as owner through a direct Supabase write.
-- Replace the insert policy with the actor matrix. The creator self-owner
-- insert remains the only self-insert the application needs (create_workspace).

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