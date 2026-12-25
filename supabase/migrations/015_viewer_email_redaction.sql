-- Member rosters should not leak member emails to viewers. Owners and admins
-- need the email for invitations and moderation; viewers need names only.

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
    case
      when workspace_role_of(target_workspace) = 'viewer' then null
      else u.email
    end,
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
  'Display roster for one workspace. Emails are withheld from viewers. Empty unless the caller is a member.';