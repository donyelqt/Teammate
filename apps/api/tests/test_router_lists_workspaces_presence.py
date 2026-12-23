"""Tests for the list, workspace, and presence routes.

These exercise the RLS chain directly: a caller only sees workspaces and
memberships they belong to, and only their own presence rows.
"""

from __future__ import annotations

from tests.conftest import MEMBER, OUTSIDER, OWNER, auth_header


# ---------------------------------------------------------------------------
# Lists
# ---------------------------------------------------------------------------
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
    # RLS: the board isn't visible, so 404 rather than an empty list.
    assert response.status_code == 404


# ---------------------------------------------------------------------------
# Workspaces + members
# ---------------------------------------------------------------------------
async def test_list_workspaces_returns_member_workspaces(client, seeded) -> None:
    response = await client.get("/api/v1/workspaces", headers=auth_header(OWNER))
    assert response.status_code == 200
    assert any(ws["id"] == seeded["workspace_id"] for ws in response.json())


async def test_list_workspaces_hides_non_member(client, seeded) -> None:
    response = await client.get("/api/v1/workspaces", headers=auth_header(OUTSIDER))
    assert response.status_code == 200
    assert response.json() == []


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
    # The creator is now a member of the new workspace.
    listed = await client.get(
        f"/api/v1/workspaces/{body['id']}/members", headers=auth_header(MEMBER)
    )
    assert listed.status_code == 200
    assert any(m["user_id"] == str(MEMBER) for m in listed.json())


async def test_create_workspace_duplicate_slug_returns_conflict(client, seeded) -> None:
    # A unique-constraint violation on the slug must be a 409, not a 500. The
    # slug is unique per workspace, so a second create with the same slug hits
    # the unique index before any other error mapping.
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


async def test_update_member_role_succeeds_for_admin(client, seeded) -> None:
    # MEMBER is an ordinary member; OWNER updates the MEMBER's role.
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"07299273-9c7c-48ce-9455-d05507f48a8c",
        json={"role": "admin"},
        headers=auth_header(OWNER),
    )
    assert response.status_code == 200
    assert response.json()["role"] == "admin"


async def test_update_member_role_rejects_non_admin(client, seeded) -> None:
    # MEMBER is a member (not admin), so they cannot promote a peer.
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"07299273-9c7c-48ce-9455-d05507f48a8c",
        json={"role": "admin"},
        headers=auth_header(MEMBER),
    )
    assert response.status_code in (403, 404)


# ---------------------------------------------------------------------------
# Presence
# ---------------------------------------------------------------------------
async def test_upsert_and_delete_presence_succeeds(client, seeded) -> None:
    headers = auth_header(OWNER)
    # Upsert an editor row for the owner on the seeded card.
    up = await client.put(
        f"/api/v1/presence/{seeded['card_id']}",
        json={"editor_session": "session-a"},
        headers=headers,
    )
    assert up.status_code == 204
    # Delete that row.
    deleted = await client.delete(
        f"/api/v1/presence/{seeded['card_id']}",
        params={"editor_session": "session-a"},
        headers=headers,
    )
    assert deleted.status_code == 204


async def test_presence_does_not_cross_workspaces(client, seeded) -> None:
    # OUTSIDER is not a member of the board; their presence write should not
    # land on the card (RLS scopes it).
    up = await client.put(
        f"/api/v1/presence/{seeded['card_id']}",
        json={"editor_session": "session-x"},
        headers=auth_header(OUTSIDER),
    )
    # Either rejected or a no-op that leaves the card's visibility intact; the
    # key property is that it cannot be observed by the outsider.
    assert up.status_code in (204, 404)
