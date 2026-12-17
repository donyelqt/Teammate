-- The member roster needs display data from auth.users. A direct query of
-- auth.users fails because PostgREST does not expose that schema, and a plain
-- view over it would leak every user's email and display name to any
-- authenticated caller, since a view cannot scope rows per workspace.
--
-- A security definer function solves both. It reads auth.users on the caller's
-- behalf, returns only rows of the target workspace, and returns nothing at all
-- when the caller is not a member of that workspace.
--
-- The function is dropped first because create or replace cannot widen the
-- return type of an existing function.
drop function if exists public.workspace_member_directory(uuid);

create function public.workspace_member_directory(target_workspace uuid)
returns table (user_id uuid, email text, display_name text, role workspace_role)
language sql
stable
security definer
set search_path = public
as $$
  select
    u.id,
    u.email,
    u.raw_user_meta_data ->> 'display_name',
    m.role
  from workspace_members m
  join auth.users u on u.id = m.user_id
  where m.workspace_id = target_workspace
    and is_workspace_member(target_workspace)
$$;

revoke all on function public.workspace_member_directory(uuid) from public;
revoke all on function public.workspace_member_directory(uuid) from anon;
grant execute on function public.workspace_member_directory(uuid) to authenticated;

comment on function public.workspace_member_directory(uuid) is
  'Display roster for one workspace. Empty unless the caller is a member.';