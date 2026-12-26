"""Tests for the list, workspace, and presence routes.

The role-change tests exercise the API matrix and the RLS/trigger backstops:
non-manager members get 403, admins are blocked from owner rows, last-owner
removal gets 409, and non-members/non-member targets keep 404. The presence
tests exercise the RLS chain directly.
"""

from __future__ import annotations

import uuid

import pytest

from server.core.db import Conn
from tests.conftest import (
    INSTANCE_ID,
    MEMBER,
    OUTSIDER,
    OWNER,
    auth_header,
)


async def test_list_lists_for_board_succeeds_for_member(client, seeded) -> None:
    response = await client.get(
        f"/api/v1/boards/{seeded['board_id']}/lists",
        headers=auth_header(OWNER),
    )
    assert response.status_code == 200
    ids = {row["id"] for row in response.json()}
    assert seeded["list_id"] in ids


async def test_list_lists_hides_non_member_board(client, seeded) -> None:
    response = await client.get(
        f"/api/v1/boards/{seeded['board_id']}/lists",
        headers=auth_header(OUTSIDER),
    )
    assert response.status_code == 404


async def add_member(
    conn: Conn,
    workspace_id: str,
    role: str,
    user_id: uuid.UUID | None = None,
) -> uuid.UUID:
    """Add a user (or attach an existing one) to a workspace directly.

    The API has no invite endpoint, so fixtures seed memberships through the
    table. Writes run as the superuser so RLS cannot filter the fixture.
    """
    await conn.execute("RESET ROLE")
    if user_id is None:
        user_id = uuid.uuid4()
        await conn.execute(
            "INSERT INTO auth.users"
            " (id, email, instance_id, aud, role, encrypted_password, created_at, updated_at)"
            " VALUES ($1, $2, $3, 'authenticated', 'authenticated', 'x', now(), now())",
            user_id,
            f"member-{user_id}@example.test",
            INSTANCE_ID,
        )
    await conn.execute(
        "INSERT INTO workspace_members (workspace_id, user_id, role)"
        " VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
        workspace_id,
        user_id,
        role,
    )
    await conn.execute("SET ROLE authenticated")
    return user_id


async def create_workspace(
    conn: Conn,
    name: str,
    slug: str,
    created_by: uuid.UUID,
) -> str:
    """Create a workspace fixture row and return its id."""
    await conn.execute("RESET ROLE")
    workspace_id = uuid.uuid4()
    await conn.execute(
        "INSERT INTO workspaces (id, name, slug, created_by) VALUES ($1, $2, $3, $4)",
        workspace_id,
        name,
        slug,
        str(created_by),
    )
    await conn.execute("SET ROLE authenticated")
    return str(workspace_id)


async def create_user(conn: Conn, email: str) -> uuid.UUID:
    """Insert a bare auth.users row (no membership) as superuser and return its id."""
    await conn.execute("RESET ROLE")
    user_id = uuid.uuid4()
    await conn.execute(
        "INSERT INTO auth.users"
        " (id, email, instance_id, aud, role, encrypted_password, created_at, updated_at)"
        " VALUES ($1, $2, $3, 'authenticated', 'authenticated', 'x', now(), now())",
        user_id,
        email,
        INSTANCE_ID,
    )
    await conn.execute("SET ROLE authenticated")
    return user_id


@pytest.fixture
async def role_seeded(seeded, db_conn):
    """A two-owner workspace with an admin and an ordinary member.

    A separate workspace keeps the sole-owner invariant intact for the tests
    that use the seeded workspace.
    """
    workspace_id = await create_workspace(
        db_conn,
        "Role Workspace",
        f"role-{uuid.uuid4().hex[:12]}",
        OWNER,
    )
    owner_id = await add_member(db_conn, workspace_id, "owner", OWNER)
    member_id = await add_member(db_conn, workspace_id, "member", MEMBER)
    member2_id = await add_member(db_conn, workspace_id, "member")
    viewer_id = await add_member(db_conn, workspace_id, "viewer")
    admin_id = await add_member(db_conn, workspace_id, "admin")
    second_owner_id = await add_member(db_conn, workspace_id, "owner")
    return {
        "workspace_id": workspace_id,
        "owner_id": owner_id,
        "member_id": member_id,
        "member2_id": member2_id,
        "viewer_id": viewer_id,
        "admin_id": admin_id,
        "second_owner_id": second_owner_id,
    }


@pytest.fixture
async def sole_admin_seeded(seeded, db_conn):
    """A sole-owner workspace with an admin, for 403-before-409 precedence."""
    workspace_id = await create_workspace(
        db_conn,
        "Solo Admin Workspace",
        f"solo-admin-{uuid.uuid4().hex[:12]}",
        OWNER,
    )
    owner_id = await add_member(db_conn, workspace_id, "owner", OWNER)
    admin_id = await add_member(db_conn, workspace_id, "admin")
    return {"workspace_id": workspace_id, "owner_id": owner_id, "admin_id": admin_id}


async def test_list_workspaces_returns_member_workspaces(client, seeded) -> None:
    response = await client.get("/api/v1/workspaces", headers=auth_header(OWNER))
    assert response.status_code == 200
    assert any(ws["id"] == seeded["workspace_id"] for ws in response.json())


async def test_list_workspaces_hides_non_member(client, seeded) -> None:
    response = await client.get("/api/v1/workspaces", headers=auth_header(OUTSIDER))
    assert response.status_code == 200
    assert response.json() == []


async def test_list_members_includes_email_and_display_name(client, seeded) -> None:
    response = await client.get(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members",
        headers=auth_header(OWNER),
    )
    assert response.status_code == 200
    by_id = {m["user_id"]: m for m in response.json()}
    member = by_id[str(MEMBER)]
    assert member["email"] == "member@example.test"
    assert member["display_name"] == "Member Person"


async def test_create_workspace_succeeds_and_creator_is_owner(client, seeded) -> None:
    slug = "new-workspace-" + "a" * 12
    response = await client.post(
        "/api/v1/workspaces",
        json={"name": "New Workspace", "slug": slug},
        headers=auth_header(MEMBER),
    )
    assert response.status_code == 201
    body = response.json()
    assert body["slug"] == slug
    assert body["role"] == "owner"
    listed = await client.get(
        f"/api/v1/workspaces/{body['id']}/members", headers=auth_header(MEMBER)
    )
    assert listed.status_code == 200
    assert any(m["user_id"] == str(MEMBER) for m in listed.json())


async def test_create_workspace_duplicate_slug_returns_conflict(client, seeded) -> None:
    slug = "dup-slug-" + "b" * 12
    first = await client.post(
        "/api/v1/workspaces",
        json={"name": "First", "slug": slug},
        headers=auth_header(MEMBER),
    )
    assert first.status_code == 201
    second = await client.post(
        "/api/v1/workspaces",
        json={"name": "Second", "slug": slug},
        headers=auth_header(MEMBER),
    )
    assert second.status_code == 409


async def test_list_members_returns_roster(client, seeded) -> None:
    response = await client.get(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members",
        headers=auth_header(OWNER),
    )
    assert response.status_code == 200
    roles = {row["role"] for row in response.json()}
    assert "owner" in roles
    assert "member" in roles


async def test_list_members_hides_non_member(client, seeded) -> None:
    response = await client.get(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members",
        headers=auth_header(OUTSIDER),
    )
    assert response.status_code == 404


async def test_owner_can_promote_member_to_admin(client, seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/07299273-9c7c-48ce-9455-d05507f48a8c",
        json={"role": "admin"},
        headers=auth_header(OWNER),
    )
    assert response.status_code == 200
    assert response.json()["role"] == "admin"


async def test_owner_cannot_demote_self_when_last_owner(client, seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"531eadaa-47b5-4b1e-9d77-30568165b879",
        json={"role": "member"},
        headers=auth_header(OWNER),
    )
    assert response.status_code == 409, response.status_code
    assert response.json()["detail"] == "Cannot change the last owner's role."


async def test_owner_can_demote_non_owner_member(client, seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"07299273-9c7c-48ce-9455-d05507f48a8c",
        json={"role": "viewer"},
        headers=auth_header(OWNER),
    )
    assert response.status_code == 200


async def test_owner_can_demote_self_when_another_owner_exists(client, seeded) -> None:
    promote = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"07299273-9c7c-48ce-9455-d05507f48a8c",
        json={"role": "owner"},
        headers=auth_header(OWNER),
    )
    assert promote.status_code == 200
    demote = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"531eadaa-47b5-4b1e-9d77-30568165b879",
        json={"role": "admin"},
        headers=auth_header(OWNER),
    )
    assert demote.status_code == 200


async def test_update_member_role_nonexistent_member_returns_not_found(client, seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/{uuid.uuid4()}",
        json={"role": "admin"},
        headers=auth_header(OWNER),
    )
    assert response.status_code == 404


async def test_update_member_role_member_demotes_self(client, seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"07299273-9c7c-48ce-9455-d05507f48a8c",
        json={"role": "viewer"},
        headers=auth_header(MEMBER),
    )
    assert response.status_code == 403, response.status_code
    assert response.json()["detail"] == "You do not have permission to change this role."


async def test_update_member_role_member_cannot_demote_owner(client, seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"531eadaa-47b5-4b1e-9d77-30568165b879",
        json={"role": "admin"},
        headers=auth_header(MEMBER),
    )
    assert response.status_code == 403, response.status_code


async def test_update_member_role_outsider_returns_404_not_500(client, seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/07299273-9c7c-48ce-9455-d05507f48a8c",
        json={"role": "admin"},
        headers=auth_header(OUTSIDER),
    )
    assert response.status_code == 404, response.status_code


async def test_update_member_role_invalid_role_returns_4xx(client, seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/07299273-9c7c-48ce-9455-d05507f48a8c",
        json={"role": "superuser"},
        headers=auth_header(OWNER),
    )
    assert 400 <= response.status_code < 500, response.status_code


async def test_update_member_role_member_cannot_change_owner(client, seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"531eadaa-47b5-4b1e-9d77-30568165b879",
        json={"role": "member"},
        headers=auth_header(MEMBER),
    )
    assert response.status_code == 403, response.status_code


async def test_update_member_role_rejects_non_admin(client, seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/07299273-9c7c-48ce-9455-d05507f48a8c",
        json={"role": "admin"},
        headers=auth_header(MEMBER),
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "You do not have permission to change this role."


async def test_update_member_role_member_peer_demote_returns_403(client, role_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{role_seeded['member2_id']}",
        json={"role": "viewer"},
        headers=auth_header(role_seeded["member_id"]),
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "You do not have permission to change this role."


async def test_update_member_role_member_noop_peer_returns_403(client, role_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{role_seeded['member2_id']}",
        json={"role": "member"},
        headers=auth_header(role_seeded["member_id"]),
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "You do not have permission to change this role."


async def test_update_member_role_member_nonexistent_target_returns_403(
    client, role_seeded
) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{uuid.uuid4()}",
        json={"role": "admin"},
        headers=auth_header(role_seeded["member_id"]),
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "You do not have permission to change this role."


async def test_viewer_cannot_change_member(client, role_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{role_seeded['member_id']}",
        json={"role": "admin"},
        headers=auth_header(role_seeded["viewer_id"]),
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "You do not have permission to change this role."


async def test_viewer_noop_member_returns_403(client, role_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{role_seeded['member_id']}",
        json={"role": "viewer"},
        headers=auth_header(role_seeded["viewer_id"]),
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "You do not have permission to change this role."


async def test_admin_noop_non_owner_returns_200(client, role_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{role_seeded['member_id']}",
        json={"role": "member"},
        headers=auth_header(role_seeded["admin_id"]),
    )
    assert response.status_code == 200


async def test_owner_noop_non_owner_returns_200(client, role_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{role_seeded['member_id']}",
        json={"role": "member"},
        headers=auth_header(OWNER),
    )
    assert response.status_code == 200


async def test_admin_demotes_last_owner_returns_403_not_409(client, sole_admin_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{sole_admin_seeded['workspace_id']}/members/{sole_admin_seeded['owner_id']}",
        json={"role": "member"},
        headers=auth_header(sole_admin_seeded["admin_id"]),
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "You do not have permission to change this role."


async def test_admin_cannot_promote_self_to_owner(client, role_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{role_seeded['admin_id']}",
        json={"role": "owner"},
        headers=auth_header(role_seeded["admin_id"]),
    )
    assert response.status_code == 403


async def test_admin_cannot_noop_owner_row(client, role_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{role_seeded['second_owner_id']}",
        json={"role": "owner"},
        headers=auth_header(role_seeded["admin_id"]),
    )
    assert response.status_code == 403


async def test_owner_can_noop_owner_row(client, role_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{role_seeded['second_owner_id']}",
        json={"role": "owner"},
        headers=auth_header(OWNER),
    )
    assert response.status_code == 200


async def test_admin_cannot_promote_member_to_owner(client, role_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{role_seeded['member_id']}",
        json={"role": "owner"},
        headers=auth_header(role_seeded["admin_id"]),
    )
    assert response.status_code == 403


async def test_admin_cannot_demote_owner(client, role_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{role_seeded['second_owner_id']}",
        json={"role": "admin"},
        headers=auth_header(role_seeded["admin_id"]),
    )
    assert response.status_code == 403


async def test_admin_can_change_non_owner_role(client, role_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{role_seeded['member_id']}",
        json={"role": "viewer"},
        headers=auth_header(role_seeded["admin_id"]),
    )
    assert response.status_code == 200


async def test_admin_can_promote_member_to_admin(client, role_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{role_seeded['member_id']}",
        json={"role": "admin"},
        headers=auth_header(role_seeded["admin_id"]),
    )
    assert response.status_code == 200


async def test_admin_can_promote_viewer_to_admin(client, role_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{role_seeded['viewer_id']}",
        json={"role": "admin"},
        headers=auth_header(role_seeded["admin_id"]),
    )
    assert response.status_code == 200


async def test_admin_can_downgrade_another_admin_to_member(client, role_seeded, db_conn) -> None:
    second_admin = await add_member(db_conn, role_seeded["workspace_id"], "admin")
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{second_admin}",
        json={"role": "member"},
        headers=auth_header(role_seeded["admin_id"]),
    )
    assert response.status_code == 200


async def test_owner_can_promote_admin_to_owner(client, role_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{role_seeded['admin_id']}",
        json={"role": "owner"},
        headers=auth_header(OWNER),
    )
    assert response.status_code == 200


async def test_owner_can_demote_other_owner(client, role_seeded) -> None:
    response = await client.patch(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members/{OWNER}",
        json={"role": "admin"},
        headers=auth_header(role_seeded["second_owner_id"]),
    )
    assert response.status_code == 200




async def test_owner_can_invite_member(client, role_seeded, db_conn) -> None:
    invitee = await create_user(db_conn, "invitee-owner@example.test")
    response = await client.post(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members",
        json={"user_id": str(invitee), "role": "member"},
        headers=auth_header(OWNER),
    )
    assert response.status_code == 201
    assert response.json()["role"] == "member"


async def test_admin_can_invite_member(client, role_seeded, db_conn) -> None:
    invitee = await create_user(db_conn, "invitee-admin@example.test")
    response = await client.post(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members",
        json={"user_id": str(invitee), "role": "member"},
        headers=auth_header(role_seeded["admin_id"]),
    )
    assert response.status_code == 201


async def test_admin_cannot_invite_owner(client, role_seeded, db_conn) -> None:
    invitee = await create_user(db_conn, "invitee-as-owner@example.test")
    response = await client.post(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members",
        json={"user_id": str(invitee), "role": "owner"},
        headers=auth_header(role_seeded["admin_id"]),
    )
    assert response.status_code == 403


async def test_member_cannot_invite(client, role_seeded, db_conn) -> None:
    invitee = await create_user(db_conn, "invitee-by-member@example.test")
    response = await client.post(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members",
        json={"user_id": str(invitee), "role": "member"},
        headers=auth_header(role_seeded["member_id"]),
    )
    assert response.status_code == 403


async def test_invite_existing_member_returns_conflict(client, role_seeded) -> None:
    response = await client.post(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members",
        json={"user_id": str(role_seeded["member_id"]), "role": "member"},
        headers=auth_header(OWNER),
    )
    assert response.status_code == 409


async def test_invite_unknown_user_returns_not_found(client, role_seeded) -> None:
    response = await client.post(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members",
        json={"user_id": str(uuid.uuid4()), "role": "member"},
        headers=auth_header(OWNER),
    )
    assert response.status_code == 404


async def test_non_member_gets_not_found_on_invite(client, role_seeded, db_conn) -> None:
    invitee = await create_user(db_conn, "invitee-by-outsider@example.test")
    response = await client.post(
        f"/api/v1/workspaces/{role_seeded['workspace_id']}/members",
        json={"user_id": str(invitee), "role": "member"},
        headers=auth_header(OUTSIDER),
    )
    assert response.status_code == 404


async def test_upsert_and_delete_presence_succeeds(client, seeded) -> None:
    headers = auth_header(OWNER)
    up = await client.put(
        f"/api/v1/presence/{seeded['card_id']}",
        json={"editor_session": "session-a"},
        headers=headers,
    )
    assert up.status_code == 204
    deleted = await client.delete(
        f"/api/v1/presence/{seeded['card_id']}",
        params={"editor_session": "session-a"},
        headers=headers,
    )
    assert deleted.status_code == 204


async def test_presence_upsert_nonexistent_card_returns_not_found(client, seeded) -> None:
    response = await client.put(
        f"/api/v1/presence/{uuid.uuid4()}",
        json={"editor_session": "session-x"},
        headers=auth_header(OWNER),
    )
    assert response.status_code == 404


async def test_presence_does_not_cross_workspaces(client, seeded) -> None:
    up = await client.put(
        f"/api/v1/presence/{seeded['card_id']}",
        json={"editor_session": "session-x"},
        headers=auth_header(OUTSIDER),
    )
    assert up.status_code == 404
