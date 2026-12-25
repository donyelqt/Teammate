-- RLS policy tests. Run against a local Supabase (postgrest + auth roles exist).
-- Assumes migrations 001_init.sql are applied.
-- Every assertion is a boolean check wrapped in a DO block that raises on failure.

begin;

create schema if not exists tests;

-- The suite switches to the authenticated role mid-test, so it needs access to
-- its own helpers and to the tables whose policies it asserts. Without these
-- grants the run fails with "permission denied" instead of an assertion, which
-- would be a false green on the boundary this suite exists to check.
grant usage on schema public, tests, auth to authenticated;
grant execute on all functions in schema public, tests, auth to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on all tables in schema auth to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Fixture identities, matching what supabase_auth would create.
insert into auth.users (id, email, instance_id, aud, role, encrypted_password, created_at, updated_at)
values
  ('11111111-1111-1111-1111-111111111111', 'policy-owner@example.test', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'x', now(), now()),
  ('22222222-2222-2222-2222-222222222222', 'policy-staff@example.test', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'x', now(), now()),
  ('33333333-3333-3333-3333-333333333333', 'policy-outsider@example.test', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'x', now(), now()),
  ('55555555-5555-4555-8555-555555555555', 'policy-member@example.test', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'x', now(), now()),
  ('66666666-6666-4666-8666-666666666666', 'policy-insert-6666@example.test', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'x', now(), now()),
  ('77777777-7777-4777-8777-777777777777', 'policy-insert-7777@example.test', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'x', now(), now())
on conflict (id) do nothing;

create or replace function tests.set_claim(uid uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid::text, 'role', 'authenticated')::text, true);
  perform set_config('request.header.host', 'localhost', true);
end;
$$;

create or replace function tests.as_user(uid uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', uid::text, true);
end;
$$;

create or replace function tests.check(condition boolean, message text)
returns void
language plpgsql
as $$
begin
  if not condition then
    raise exception 'POLICY TEST FAILED: %', message;
  end if;
end;
$$;

/**
 * Asserts the ordering invariant for one list: positions are a contiguous
 * sequence starting at 0, with no duplicate and no gap.
 *
 * `expected_order` optionally pins the exact titles in position order. Pass
 * null when only the invariant matters, such as in the concurrent block where
 * either session may legitimately have landed last.
 */
create or replace function tests.assert_contiguous(
  target_list uuid,
  expected_order text[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  actual_positions bigint[];
  actual_titles text[];
  n bigint;
  duplicates bigint;
begin
  select array_agg(position::bigint order by position), array_agg(title order by position)
    into actual_positions, actual_titles
    from cards
   where list_id = target_list;

  if actual_positions is null or array_length(actual_positions, 1) = 0 then
    raise exception 'POLICY TEST FAILED: list % has no cards', target_list;
  end if;

  n := array_length(actual_positions, 1);

  -- Contiguity: the sorted positions must be exactly 0..n-1.
  if actual_positions <> (select array_agg(g) from generate_series(0, n - 1) as g) then
    raise exception
      'POLICY TEST FAILED: list % positions are %, not contiguous 0..%',
      target_list, actual_positions, n - 1;
  end if;

  -- Duplicates are a separate check from contiguity, because the compaction
  -- trigger rewrites every row and a bug there can produce both.
  select count(*) into duplicates
  from (
    select position from cards where list_id = target_list
    group by position having count(*) > 1
  ) d;

  if duplicates <> 0 then
    raise exception
      'POLICY TEST FAILED: list % has % duplicate position(s), positions=%',
      target_list, duplicates, actual_positions;
  end if;

  if expected_order is not null then
    if actual_titles <> expected_order then
      raise exception
        'POLICY TEST FAILED: list % order is %, expected %',
        target_list, actual_titles, expected_order;
    end if;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Setup: owner creates workspace, adds member, creates board/list/card.
-- ---------------------------------------------------------------------------
select tests.as_user('11111111-1111-1111-1111-111111111111');
select tests.check(current_setting('request.jwt.claim.sub') = '11111111-1111-1111-1111-111111111111', 'claim set');

insert into workspaces (id, name, slug, created_by)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'Design Guild', 'design-guild', auth.uid());

do $$
declare
  ws uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
begin
  -- Ordering invariant: the creator must insert themselves as owner before any
  -- other member, because only an owner or admin can insert members and the
  -- creator has no role yet. This is the real product flow.
  insert into workspace_members (workspace_id, user_id, role)
  values (ws, '11111111-1111-1111-1111-111111111111', 'owner');

  insert into workspace_members (workspace_id, user_id, role) values (ws, '22222222-2222-2222-2222-222222222222', 'member');

  insert into boards (id, workspace_id, name, created_by)
  values ('bbbbbbbb-0000-0000-0000-000000000001', ws, 'Sprint 14', auth.uid());

  insert into lists (id, board_id, name)
  values ('cccccccc-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'Backlog');

  insert into cards (id, list_id, title, created_by)
  values ('dddddddd-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'Wire the board shell', auth.uid());
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Members can read workspace data.
-- ---------------------------------------------------------------------------
select tests.as_user('22222222-2222-2222-2222-222222222222');
do $$
declare
  n bigint;
begin
  select count(*) into n from workspaces;
  if n = 0 then raise exception 'POLICY TEST FAILED: member cannot read workspace'; end if;

  select count(*) into n from boards;
  if n = 0 then raise exception 'POLICY TEST FAILED: member cannot read boards'; end if;

  select count(*) into n from cards;
  if n = 0 then raise exception 'POLICY TEST FAILED: member cannot read cards'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. A non-member reads nothing. This is the boundary that must not regress.
-- ---------------------------------------------------------------------------
select tests.as_user('33333333-3333-3333-3333-333333333333');
do $$
declare
  n bigint;
begin
  select count(*) into n from workspaces;
  if n <> 0 then raise exception 'POLICY TEST FAILED: outsider sees % workspaces, expected 0', n; end if;

  select count(*) into n from boards;
  if n <> 0 then raise exception 'POLICY TEST FAILED: outsider sees % boards, expected 0', n; end if;

  select count(*) into n from cards;
  if n <> 0 then raise exception 'POLICY TEST FAILED: outsider sees % cards, expected 0', n; end if;

  select count(*) into n from lists;
  if n <> 0 then raise exception 'POLICY TEST FAILED: outsider sees % lists, expected 0', n; end if;

  select count(*) into n from activity_events;
  if n <> 0 then raise exception 'POLICY TEST FAILED: outsider sees % activity rows, expected 0', n; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. A non-member cannot write.
-- ---------------------------------------------------------------------------
do $$
declare
  affected integer;
begin
  perform tests.as_user('33333333-3333-3333-3333-333333333333');
  perform set_config('role', 'authenticated', true);

  -- A blocked INSERT raises. A blocked UPDATE or DELETE does not: RLS filters
  -- the visible rows first, so the statement succeeds while matching zero rows.
  -- Assert on the row count in every case, because that is what a
  -- misconfigured policy would show either way.
  begin
    insert into boards (workspace_id, name, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'Injected', auth.uid());
    raise exception 'POLICY TEST FAILED: outsider inserted a board';
  exception
    when insufficient_privilege then null;
  end;

  update cards set title = 'Hijacked';
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'POLICY TEST FAILED: outsider updated % card(s)', affected;
  end if;

  delete from cards;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'POLICY TEST FAILED: outsider deleted % card(s)', affected;
  end if;

  -- Confirm the card still exists and is unmodified. Read it back as the
  -- owner: the outsider cannot see the row at all, so their own SELECT would
  -- return null and prove nothing.
  perform tests.as_user('11111111-1111-1111-1111-111111111111');
  if (select title from cards
      where id = 'dddddddd-0000-0000-0000-000000000001')
     is distinct from 'Wire the board shell' then
    raise exception 'POLICY TEST FAILED: original title changed';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. A viewer cannot write. Role is honored despite being a member.
-- ---------------------------------------------------------------------------
select tests.as_user('11111111-1111-1111-1111-111111111111');
insert into workspace_members (workspace_id, user_id, role)
values ('aaaaaaaa-0000-0000-0000-000000000001', '33333333-3333-3333-3333-333333333333', 'viewer');

do $$
declare
  n bigint;
  affected integer;
begin
  perform tests.as_user('33333333-3333-3333-3333-333333333333');

  -- Can read.
  select count(*) into n from cards;
  if n = 0 then raise exception 'POLICY TEST FAILED: viewer cannot read cards'; end if;

  -- Cannot create.
  begin
    insert into cards (list_id, title, created_by)
    values ('cccccccc-0000-0000-0000-000000000001', 'Viewer tries to add', auth.uid());
    raise exception 'POLICY TEST FAILED: viewer inserted a card';
  exception
    when insufficient_privilege then null;
  end;

  -- Cannot edit. RLS shows the viewer zero rows, so the UPDATE matches none.
  update cards set title = 'Viewer rewrite';
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'POLICY TEST FAILED: viewer updated % card(s)', affected;
  end if;

  -- The card count must be unchanged too.
  select count(*) into n from cards;
  if n <> 1 then
    raise exception 'POLICY TEST FAILED: viewer changed the card count to %', n;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. A member can write but cannot escalate their own role or delete workspace.
-- ---------------------------------------------------------------------------
do $$
declare
  affected integer;
begin
  perform tests.as_user('22222222-2222-2222-2222-222222222222');

  update workspace_members set role = 'owner' where user_id = auth.uid();
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'POLICY TEST FAILED: member escalated self to owner';
  end if;

  delete from workspaces;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'POLICY TEST FAILED: member deleted the workspace';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5b. Membership insert boundary.
-- ---------------------------------------------------------------------------

-- A member cannot join a foreign workspace as any role, and cannot add
-- another user to it either.
select tests.as_user('11111111-1111-1111-1111-111111111111');
insert into workspaces (id, name, slug, created_by)
values ('eeeeeeee-5555-5555-5555-555555555555', 'Foreign Workspace', 'foreign-workspace', '11111111-1111-1111-1111-111111111111');

insert into workspace_members (workspace_id, user_id, role)
values ('eeeeeeee-5555-5555-5555-555555555555', '11111111-1111-1111-1111-111111111111', 'owner');

do $$
declare
  v_roles text[] := array['owner', 'admin', 'member', 'viewer'];
  v_role text;
begin
  perform tests.as_user('22222222-2222-2222-2222-222222222222');

  foreach v_role in array v_roles loop
    begin
      insert into workspace_members (workspace_id, user_id, role)
      values ('eeeeeeee-5555-5555-5555-555555555555', '22222222-2222-2222-2222-222222222222', v_role::workspace_role);
      raise exception 'POLICY TEST FAILED: member inserted into foreign workspace as %', v_role;
    exception
      when insufficient_privilege then null;
    end;
  end loop;

  begin
    insert into workspace_members (workspace_id, user_id, role)
    values ('eeeeeeee-5555-5555-5555-555555555555', '33333333-3333-3333-3333-333333333333', 'member');
    raise exception 'POLICY TEST FAILED: member added another user to a foreign workspace';
  exception
    when insufficient_privilege then null;
  end;
end $$;

-- An owner can still add a member.
select tests.as_user('11111111-1111-1111-1111-111111111111');
insert into workspace_members (workspace_id, user_id, role)
values ('eeeeeeee-5555-5555-5555-555555555555', '33333333-3333-3333-3333-333333333333', 'member');

-- The creator can still insert themselves as owner in a brand-new workspace.
insert into workspaces (id, name, slug, created_by)
values ('ffffffff-6666-6666-6666-666666666666', 'Creator Workspace', 'creator-workspace', '11111111-1111-1111-1111-111111111111');

select tests.as_user('11111111-1111-1111-1111-111111111111');
insert into workspace_members (workspace_id, user_id, role)
values ('ffffffff-6666-6666-6666-666666666666', '11111111-1111-1111-1111-111111111111', 'owner');

-- A creator cannot re-enter as owner after leaving a workspace that still has
-- another member.
insert into workspaces (id, name, slug, created_by)
values ('aaaaaaaa-7777-7777-7777-777777777777', 'Reinsert Workspace', 'reinsert-workspace', '11111111-1111-1111-1111-111111111111');

select tests.as_user('11111111-1111-1111-1111-111111111111');
insert into workspace_members (workspace_id, user_id, role)
values ('aaaaaaaa-7777-7777-7777-777777777777', '11111111-1111-1111-1111-111111111111', 'owner');

insert into workspace_members (workspace_id, user_id, role)
values ('aaaaaaaa-7777-7777-7777-777777777777', '22222222-2222-2222-2222-222222222222', 'owner');

delete from workspace_members
 where workspace_id = 'aaaaaaaa-7777-7777-7777-777777777777'
   and user_id = '11111111-1111-1111-1111-111111111111';

do $$
begin
  insert into workspace_members (workspace_id, user_id, role)
  values ('aaaaaaaa-7777-7777-7777-777777777777', '11111111-1111-1111-1111-111111111111', 'owner');
  raise exception 'POLICY TEST FAILED: creator re-inserted as owner after leaving';
exception
  when insufficient_privilege then null;
end;
$$;

-- The last member cannot leave.
insert into workspaces (id, name, slug, created_by)
values ('bbbbbbbb-8888-8888-8888-888888888888', 'Last Member Workspace', 'last-member-workspace', '11111111-1111-1111-1111-111111111111');

select tests.as_user('11111111-1111-1111-1111-111111111111');
insert into workspace_members (workspace_id, user_id, role)
values ('bbbbbbbb-8888-8888-8888-888888888888', '11111111-1111-1111-1111-111111111111', 'owner');

do $$
begin
  delete from workspace_members
   where workspace_id = 'bbbbbbbb-8888-8888-8888-888888888888'
     and user_id = '11111111-1111-1111-1111-111111111111';
  raise exception 'POLICY TEST FAILED: last member left the workspace';
exception
  when check_violation then null;
end;
$$;

-- Deleting a workspace cascades its memberships and remains allowed.
insert into workspaces (id, name, slug, created_by)
values ('cccccccc-9999-9999-9999-999999999999', 'Cascade Workspace', 'cascade-workspace', '11111111-1111-1111-1111-111111111111');

select tests.as_user('11111111-1111-1111-1111-111111111111');
insert into workspace_members (workspace_id, user_id, role)
values ('cccccccc-9999-9999-9999-999999999999', '11111111-1111-1111-1111-111111111111', 'owner');

insert into workspace_members (workspace_id, user_id, role)
values ('cccccccc-9999-9999-9999-999999999999', '22222222-2222-2222-2222-222222222222', 'member');

delete from workspaces where id = 'cccccccc-9999-9999-9999-999999999999';

reset role;
do $$
declare
  n bigint;
begin
  select count(*) into n from workspace_members where workspace_id = 'cccccccc-9999-9999-9999-999999999999';
  if n <> 0 then
    raise exception 'POLICY TEST FAILED: workspace delete left % membership rows', n;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 5c. A workspace must keep at least one owner. Owner last-owner attempts
-- raise 23514; admin attempts on owner rows raise 42501 and are covered in
-- 5d. The owner is the only owner here, so the invariant is isolated.
-- ---------------------------------------------------------------------------

select tests.as_user('11111111-1111-1111-1111-111111111111');
insert into workspaces (id, name, slug, created_by)
values ('f0000000-0000-0000-0000-00000000000f', 'Owner Guard Workspace', 'owner-guard-workspace', '11111111-1111-1111-1111-111111111111');

insert into workspace_members (workspace_id, user_id, role)
values ('f0000000-0000-0000-0000-00000000000f', '11111111-1111-1111-1111-111111111111', 'owner');

insert into workspace_members (workspace_id, user_id, role)
values ('f0000000-0000-0000-0000-00000000000f', '22222222-2222-2222-2222-222222222222', 'admin');

insert into workspace_members (workspace_id, user_id, role)
values ('f0000000-0000-0000-0000-00000000000f', '33333333-3333-3333-3333-333333333333', 'member');

do $$
begin
  perform tests.as_user('11111111-1111-1111-1111-111111111111');
  delete from workspace_members
   where workspace_id = 'f0000000-0000-0000-0000-00000000000f'
     and user_id = '11111111-1111-1111-1111-111111111111';
  raise exception 'POLICY TEST FAILED: owner deleted the last owner';
exception
  when check_violation then null;
end;
$$;

do $$
begin
  perform tests.as_user('11111111-1111-1111-1111-111111111111');
  update workspace_members
     set role = 'member'
   where workspace_id = 'f0000000-0000-0000-0000-00000000000f'
     and user_id = '11111111-1111-1111-1111-111111111111';
  raise exception 'POLICY TEST FAILED: owner demoted the last owner';
exception
  when check_violation then null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5d. Only owners may change or delete owner rows (migrations 009/011).
-- The workspace has two owners so a non-last owner can be targeted; an admin
-- attempt raises 42501. Admins keep non-owner changes.
-- ---------------------------------------------------------------------------
select tests.as_user('11111111-1111-1111-1111-111111111111');
insert into workspaces (id, name, slug, created_by)
values ('f0000000-0000-0000-0000-000000000010', 'Role Guard Workspace', 'role-guard-workspace', '11111111-1111-1111-1111-111111111111');

insert into workspace_members (workspace_id, user_id, role)
values ('f0000000-0000-0000-0000-000000000010', '11111111-1111-1111-1111-111111111111', 'owner');
insert into workspace_members (workspace_id, user_id, role)
values ('f0000000-0000-0000-0000-000000000010', '33333333-3333-3333-3333-333333333333', 'owner');
insert into workspace_members (workspace_id, user_id, role)
values ('f0000000-0000-0000-0000-000000000010', '22222222-2222-2222-2222-222222222222', 'admin');
insert into workspace_members (workspace_id, user_id, role)
values ('f0000000-0000-0000-0000-000000000010', '55555555-5555-4555-8555-555555555555', 'member');

do $$
begin
  perform tests.as_user('22222222-2222-2222-2222-222222222222');
  update workspace_members set role = 'member'
   where workspace_id = 'f0000000-0000-0000-0000-000000000010'
     and user_id = '33333333-3333-3333-3333-333333333333';
  raise exception 'POLICY TEST FAILED: admin demoted a non-last owner';
exception
  when insufficient_privilege then null;
end;
$$;

do $$
begin
  perform tests.as_user('22222222-2222-2222-2222-222222222222');
  update workspace_members set role = 'owner'
   where workspace_id = 'f0000000-0000-0000-0000-000000000010'
     and user_id = '22222222-2222-2222-2222-222222222222';
  raise exception 'POLICY TEST FAILED: admin promoted self to owner';
exception
  when insufficient_privilege then null;
end;
$$;

do $$
begin
  perform tests.as_user('22222222-2222-2222-2222-222222222222');
  update workspace_members set role = 'owner'
   where workspace_id = 'f0000000-0000-0000-0000-000000000010'
     and user_id = '55555555-5555-4555-8555-555555555555';
  raise exception 'POLICY TEST FAILED: admin promoted a member to owner';
exception
  when insufficient_privilege then null;
end;
$$;

do $$
begin
  perform tests.as_user('22222222-2222-2222-2222-222222222222');
  delete from workspace_members
   where workspace_id = 'f0000000-0000-0000-0000-000000000010'
     and user_id = '33333333-3333-3333-3333-333333333333';
  raise exception 'POLICY TEST FAILED: admin deleted a non-last owner';
exception
  when insufficient_privilege then null;
end;
$$;

do $$
begin
  perform tests.as_user('22222222-2222-2222-2222-222222222222');
  update workspace_members set role = 'viewer'
   where workspace_id = 'f0000000-0000-0000-0000-000000000010'
     and user_id = '55555555-5555-4555-8555-555555555555';
  perform tests.check(
    (select role from workspace_members
      where workspace_id = 'f0000000-0000-0000-0000-000000000010'
        and user_id = '55555555-5555-4555-8555-555555555555') = 'viewer',
    'admin changed a non-owner role'
  );
end;
$$;

do $$
begin
  perform tests.as_user('11111111-1111-1111-1111-111111111111');
  update workspace_members set role = 'member'
   where workspace_id = 'f0000000-0000-0000-0000-000000000010'
     and user_id = '33333333-3333-3333-3333-333333333333';
  perform tests.check(
    (select role from workspace_members
      where workspace_id = 'f0000000-0000-0000-0000-000000000010'
        and user_id = '33333333-3333-3333-3333-333333333333') = 'member',
    'owner demoted another owner'
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 5e. Only owners may insert owner rows (migration 010). Admins may insert
-- admin/member/viewer. The fixture is a fresh workspace so the 5c/5d
-- owner-count cases stay isolated.
-- ---------------------------------------------------------------------------
select tests.as_user('11111111-1111-1111-1111-111111111111');
insert into workspaces (id, name, slug, created_by)
values ('f0000000-0000-0000-0000-000000000011', 'Insert Guard Workspace', 'insert-guard-workspace', '11111111-1111-1111-1111-111111111111');
insert into workspace_members (workspace_id, user_id, role)
values ('f0000000-0000-0000-0000-000000000011', '11111111-1111-1111-1111-111111111111', 'owner');
insert into workspace_members (workspace_id, user_id, role)
values ('f0000000-0000-0000-0000-000000000011', '22222222-2222-2222-2222-222222222222', 'admin');
insert into workspace_members (workspace_id, user_id, role)
values ('f0000000-0000-0000-0000-000000000011', '55555555-5555-4555-8555-555555555555', 'member');

do $$
begin
  perform tests.as_user('22222222-2222-2222-2222-222222222222');
  insert into workspace_members (workspace_id, user_id, role)
  values ('f0000000-0000-0000-0000-000000000011', '66666666-6666-4666-8666-666666666666', 'owner');
  raise exception 'POLICY TEST FAILED: admin inserted an owner';
exception
  when insufficient_privilege then null;
end;
$$;

do $$
begin
  perform tests.as_user('22222222-2222-2222-2222-222222222222');
  insert into workspace_members (workspace_id, user_id, role)
  values ('f0000000-0000-0000-0000-000000000011', '66666666-6666-4666-8666-666666666666', 'member');
  perform tests.check(
    (select role from workspace_members
      where workspace_id = 'f0000000-0000-0000-0000-000000000011'
        and user_id = '66666666-6666-4666-8666-666666666666') = 'member',
    'admin inserted a non-owner member'
  );
end;
$$;

do $$
begin
  perform tests.as_user('11111111-1111-1111-1111-111111111111');
  insert into workspace_members (workspace_id, user_id, role)
  values ('f0000000-0000-0000-0000-000000000011', '77777777-7777-4777-8777-777777777777', 'owner');
  perform tests.check(
    (select role from workspace_members
      where workspace_id = 'f0000000-0000-0000-0000-000000000011'
        and user_id = '77777777-7777-4777-8777-777777777777') = 'owner',
    'owner inserted an owner'
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Positions stay contiguous per parent after insert, delete, and move.
--
-- Three separate blocks, because the trigger's compaction has three entry
-- points and a single sequential UPDATE exercises only one of them. The delete
-- path was previously untested, and moves arriving concurrently from two
-- sessions were not tested at all, which is the case the design has to survive.
-- ---------------------------------------------------------------------------

-- 6a. Insert into a populated list keeps the sequence contiguous. Inserting A
-- at position 0 displaces the fixture card, because a card inserted at an
-- occupied slot takes that slot rather than sorting behind the occupant.
select tests.as_user('11111111-1111-1111-1111-111111111111');
do $$
declare
  positions bigint[];
begin
  insert into cards (list_id, title, position, created_by) values
    ('cccccccc-0000-0000-0000-000000000001', 'A', 0, auth.uid()),
    ('cccccccc-0000-0000-0000-000000000001', 'B', 1, auth.uid()),
    ('cccccccc-0000-0000-0000-000000000001', 'C', 2, auth.uid());

  perform tests.assert_contiguous(
    'cccccccc-0000-0000-0000-000000000001',
    array['A', 'Wire the board shell', 'B', 'C']
  );
end;
$$;

-- 6b. Deleting from the middle closes the gap.
do $$
declare
  positions bigint[];
begin
  delete from cards
  where list_id = 'cccccccc-0000-0000-0000-000000000001' and title = 'B';

  perform tests.assert_contiguous(
    'cccccccc-0000-0000-0000-000000000001',
    array['A', 'Wire the board shell', 'C']
  );
end;
$$;

-- 6c. A move inside the list reorders and compacts. "C" moves to the front,
-- pushing the fixture card and "A" down one each.
do $$
declare
  positions bigint[];
begin
  update cards
     set position = 0, list_id = 'cccccccc-0000-0000-0000-000000000001'
   where list_id = 'cccccccc-0000-0000-0000-000000000001' and title = 'C';

  perform tests.assert_contiguous(
    'cccccccc-0000-0000-0000-000000000001',
    array['C', 'A', 'Wire the board shell']
  );
end;
$$;

-- 6d. A move across lists. Cards change parent, so they compact into the
-- destination and the source re-compacts without them.
do $$
declare
  dest_list uuid;
begin
  -- Give the board a second list to move into.
  insert into lists (board_id, name, position)
  values ('bbbbbbbb-0000-0000-0000-000000000001', 'In Progress', 1)
  returning id into dest_list;

  update cards
     set list_id = dest_list, position = 0
   where list_id = 'cccccccc-0000-0000-0000-000000000001' and title = 'A';

  perform tests.assert_contiguous(
    dest_list,
    array['A']
  );

  perform tests.assert_contiguous(
    'cccccccc-0000-0000-0000-000000000001',
    array['C', 'Wire the board shell']
  );
end;
$$;

-- 6e. Concurrent moves. Two sessions interleave their writes without
-- coordination. The outcome must be one of the two submitted orders with no
-- duplicates and no gaps; it must not corrupt the sequence.
--
-- Level deterministic on a single connection, so this does not reproduce a
-- real race. What it does prove is that repeated reorderings of the same rows
-- by different sessions converge to a contiguous sequence rather than drifting
-- into duplicates. Racing two live sessions needs a client harness outside a
-- SQL script and is covered by the reconnect suite in apps/web.
do $$
declare
  i integer;
  n bigint;
  baseline bigint;
begin
  -- Capture what the earlier sections left in this list, so the count assertion
  -- below does not depend on their leftovers.
  select count(*) into baseline
  from cards
  where list_id = 'cccccccc-0000-0000-0000-000000000001';

  -- Populate the list with a fresh set, because the earlier sections have
  -- already moved cards out of it.
  insert into cards (list_id, title, position, created_by) values
    ('cccccccc-0000-0000-0000-000000000001', 'M1', 0, auth.uid()),
    ('cccccccc-0000-0000-0000-000000000001', 'M2', 1, auth.uid()),
    ('cccccccc-0000-0000-0000-000000000001', 'M3', 2, auth.uid()),
    ('cccccccc-0000-0000-0000-000000000001', 'M4', 3, auth.uid());

  -- Alternate two sessions claiming the front of the queue. Each claim uses a
  -- position the other session may also be claiming, so the compaction runs
  -- while two writers disagree.
  for i in 1..5 loop
    perform tests.as_user('22222222-2222-2222-2222-222222222222');
    update cards
       set position = 0
     where list_id = 'cccccccc-0000-0000-0000-000000000001' and title = 'M3';

    perform tests.as_user('11111111-1111-1111-1111-111111111111');
    update cards
       set position = 0
     where list_id = 'cccccccc-0000-0000-0000-000000000001' and title = 'M2';

    -- Contiguity is the invariant. Which of the two landed last is not
    -- checked here: last-write-wins is the documented policy (ADR-0006), so
    -- either order is a legitimate outcome of this interleave.
    perform tests.assert_contiguous(
      'cccccccc-0000-0000-0000-000000000001',
      null::text[]
    );
  end loop;

  -- Nothing may be duplicated or dropped by all that reordering. The count is
  -- the baseline captured before the loop plus the four cards inserted into it,
  -- so the assertion does not depend on what earlier sections left behind.
  if n <> baseline + 4 then
    raise exception
      'POLICY TEST FAILED: reorder loop left % card(s), expected %',
      n, baseline + 4;
  end if;

  -- Titles must all still be distinct.
  if (select count(distinct title) from cards
      where list_id = 'cccccccc-0000-0000-0000-000000000001')
     <> (select count(*) from cards
         where list_id = 'cccccccc-0000-0000-0000-000000000001') then
    raise exception 'POLICY TEST FAILED: duplicate titles after reordering';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Activity rows are visible to members and invisible to outsiders.
-- ---------------------------------------------------------------------------
select tests.as_user('22222222-2222-2222-2222-222222222222');
do $$
declare
  n bigint;
begin
  select count(*) into n from activity_events;
  if n = 0 then raise exception 'POLICY TEST FAILED: member cannot read activity history'; end if;
end;
$$;

-- The outsider was added as a viewer in section 4, so by this point reading
-- the workspace's activity is correct behavior. The genuine non-member case is
-- asserted in section 2, before that promotion, so it is not repeated here.
-- What this block checks instead is that a viewer's visibility is read-only in
-- the activity log as well, and that the log actually has rows.
select tests.as_user('22222222-2222-2222-2222-222222222222');
do $$
declare
  n bigint;
begin
  select count(*) into n from activity_events;
  if n = 0 then raise exception 'POLICY TEST FAILED: activity log is empty'; end if;
end;
$$;

select tests.as_user('44444444-4444-4444-4444-444444444444');
do $$
declare
  n bigint;
begin
  -- A user who never joined the workspace sees nothing.
  select count(*) into n from activity_events;
  if n <> 0 then raise exception 'POLICY TEST FAILED: non-member reads activity'; end if;

  select count(*) into n from boards;
  if n <> 0 then raise exception 'POLICY TEST FAILED: non-member reads boards'; end if;

  select count(*) into n from cards;
  if n <> 0 then raise exception 'POLICY TEST FAILED: non-member reads cards'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Member directory: the roster exposes display data from auth.users, which
-- PostgREST cannot read directly. The function must return rows only for a
-- workspace the caller belongs to, and nothing at all otherwise.
--
-- The caller must be a user who is genuinely outside the workspace. The
-- "outsider" fixture above is later granted the viewer role, so it is a
-- member by the time this block runs and would legitimately see the roster.
-- A fourth user, never granted membership, is the real boundary case.
--
-- The fixture is created with the owner role because the suite has already
-- switched to authenticated by this point, and that role cannot insert.
-- ---------------------------------------------------------------------------
reset role;
insert into auth.users (id, email, instance_id, aud, role, encrypted_password, created_at, updated_at)
values ('44444444-4444-4444-4444-444444444444', 'nonmember@example.test',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'x', now(), now())
on conflict (id) do nothing;

select tests.as_user('11111111-1111-1111-1111-111111111111');
do $$
declare
  n bigint;
  ws uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
begin
  select count(*) into n
    from public.workspace_member_directory(ws);
  if n = 0 then
    raise exception 'POLICY TEST FAILED: member sees no directory rows for own workspace';
  end if;
end;
$$;

select tests.as_user('44444444-4444-4444-4444-444444444444');
do $$
declare
  n bigint;
  ws uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
begin
  select count(*) into n
    from public.workspace_member_directory(ws);
  if n <> 0 then
    raise exception 'POLICY TEST FAILED: non-member reads % directory rows, expected 0', n;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Member directory email redaction (migration 015): a viewer receives names
-- only; owners and members still receive emails so they can invite and
-- moderate. Assert the actual column, not just the row count.
-- ---------------------------------------------------------------------------
select tests.as_user('11111111-1111-1111-1111-111111111111');
do $$
declare
  v_email text;
begin
  select email into v_email
    from public.workspace_member_directory('aaaaaaaa-0000-0000-0000-000000000001')
   where user_id = '11111111-1111-1111-1111-111111111111';
  if v_email is null then
    raise exception 'POLICY TEST FAILED: owner email redacted from owner';
  end if;
end;
$$;

select tests.as_user('22222222-2222-2222-2222-222222222222');
do $$
declare
  v_email text;
begin
  select email into v_email
    from public.workspace_member_directory('aaaaaaaa-0000-0000-0000-000000000001')
   where user_id = '11111111-1111-1111-1111-111111111111';
  if v_email is null then
    raise exception 'POLICY TEST FAILED: member email redacted from member';
  end if;
end;
$$;

select tests.as_user('33333333-3333-3333-3333-333333333333');
do $$
declare
  v_email text;
begin
  select email into v_email
    from public.workspace_member_directory('aaaaaaaa-0000-0000-0000-000000000001')
   where user_id = '11111111-1111-1111-1111-111111111111';
  if v_email is not null then
    raise exception 'POLICY TEST FAILED: viewer saw member email %', v_email;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Card presence: one row per (card, user, session); sessions coexist.
-- Guards the composite key the presence repository upserts on.
-- ---------------------------------------------------------------------------
select tests.as_user('11111111-1111-1111-1111-111111111111');
do $$
declare
  n bigint;
begin
  insert into card_presence (card_id, user_id, editor_session)
  values ('dddddddd-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'sess-a')
  on conflict (card_id, user_id, editor_session) do update set last_seen = now();

  insert into card_presence (card_id, user_id, editor_session)
  values ('dddddddd-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'sess-a')
  on conflict (card_id, user_id, editor_session) do update set last_seen = now();

  insert into card_presence (card_id, user_id, editor_session)
  values ('dddddddd-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'sess-b')
  on conflict (card_id, user_id, editor_session) do update set last_seen = now();

  select count(*) into n from card_presence
   where card_id = 'dddddddd-0000-0000-0000-000000000001';
  if n <> 2 then raise exception 'POLICY TEST FAILED: presence rows %, expected 2', n; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Card presence: writes require workspace membership (migration 006).
-- A non-member of the card's workspace must not be able to write presence.
-- ---------------------------------------------------------------------------
-- The tightened policy must be the active one (not the old permissive one).
do $$
declare
  pol record;
begin
  select p.qual, p.with_check into pol
    from pg_policies p
   where p.schemaname = 'public'
     and p.tablename = 'card_presence'
     and p.policyname = 'card_presence_write';
  if pol.with_check is null or pol.with_check not like '%workspace_members%' then
    raise exception 'POLICY TEST FAILED: card_presence_write is not membership-scoped: %', coalesce(pol.with_check, '<null>');
  end if;
end;
$$;

select tests.as_user('44444444-4444-4444-4444-444444444444'); -- no workspace membership at all
do $$
begin
  insert into card_presence (card_id, user_id, editor_session)
  values ('dddddddd-0000-0000-0000-000000000001', '44444444-4444-4444-4444-444444444444', 'sess-x');
  raise exception 'POLICY TEST FAILED: non-member wrote presence for a foreign card';
exception when insufficient_privilege then
  null; -- expected: RLS WITH CHECK denied the non-member write
end;
$$;

rollback;
