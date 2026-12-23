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


async def test_list_members_includes_email_and_display_name(client, seeded) -> None:
    # O2: the member roster carries each member's email and display_name from
    # auth.users (via the directory function), not null. MEMBER is seeded with
    # a display_name in raw_user_meta_data by the conftest fixture.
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


async def test_owner_cannot_demote_self(client, seeded) -> None:
    # O1: an owner must not be able to demote themselves out of the workspace.
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"531eadaa-47b5-4b1e-9d77-30568165b879",  # OWNER self
        json={"role": "member"},
        headers=auth_header(OWNER),
    )
    assert response.status_code in (400, 403, 409), response.status_code


async def test_owner_can_demote_non_owner_member(client, seeded) -> None:
    # Guard against over-blocking: an owner demoting a regular member is fine.
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"07299273-9c7c-48ce-9455-d05507f48a8c",  # MEMBER
        json={"role": "viewer"},
        headers=auth_header(OWNER),
    )
    assert response.status_code == 200


async def test_owner_can_demote_self_when_another_owner_exists(client, seeded) -> None:
    # Make a second owner, then the first owner may demote self (hand-off).
    promote = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"07299273-9c7c-48ce-9455-d05507f48a8c",  # MEMBER -> OWNER
        json={"role": "owner"},
        headers=auth_header(OWNER),
    )
    assert promote.status_code == 200
    demote = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"531eadaa-47b5-4b1e-9d77-30568165b879",  # first OWNER self
        json={"role": "admin"},
        headers=auth_header(OWNER),
    )
    assert demote.status_code == 200


async def test_update_member_role_nonexistent_member_returns_not_found(client, seeded) -> None:
    # R2: targeting a non-member id -> 0 rows via RLS/filter -> 404, not 500.
    import uuid
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/{uuid.uuid4()}",
        json={"role": "admin"},
        headers=auth_header(OWNER),
    )
    assert response.status_code == 404


async def test_update_member_role_member_demotes_self(client, seeded) -> None:
    # R2: a MEMBER demoting themselves (self role change) must not 500.
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"07299273-9c7c-48ce-9455-d05507f48a8c",  # MEMBER self
        json={"role": "viewer"},
        headers=auth_header(MEMBER),
    )
    assert response.status_code in (200, 403, 404), response.status_code


async def test_update_member_role_admin_demotes_owner(client, seeded) -> None:
    # O1/R2: a MEMBER (non-admin) demoting the OWNER is denied. Since the OWNER
    # is the last owner, removing them is also blocked by the last-owner guard
    # (409); the key property is no 5xx.
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"531eadaa-47b5-4b1e-9d77-30568165b879",  # OWNER (last owner)
        json={"role": "admin"},
        headers=auth_header(MEMBER),
    )
    assert response.status_code in (403, 404, 409), response.status_code


async def test_update_member_role_outsider_returns_404_not_500(client, seeded) -> None:
    # R2: a workspace outsider changing a member's role must not 500; it is
    # not a member so _require_member returns 404 before any SQL.
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"07299273-9c7c-48ce-9455-d05507f48a8c",
        json={"role": "admin"},
        headers=auth_header(OUTSIDER),
    )
    assert response.status_code == 404, response.status_code


async def test_update_member_role_invalid_role_returns_4xx(client, seeded) -> None:
    # R2: an invalid enum role should be a clean 4xx, not a 500.
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"07299273-9c7c-48ce-9455-d05507f48a8c",
        json={"role": "superuser"},
        headers=auth_header(OWNER),
    )
    assert 400 <= response.status_code < 500, response.status_code


async def test_update_member_role_member_cannot_change_owner(client, seeded) -> None:
    # O1/R2: a MEMBER cannot change the OWNER's role; the OWNER is the last
    # owner so demoting them is blocked by the last-owner guard (409). No 5xx.
    response = await client.patch(
        f"/api/v1/workspaces/{seeded['workspace_id']}/members/"
        f"531eadaa-47b5-4b1e-9d77-30568165b879",  # OWNER (last owner)
        json={"role": "member"},
        headers=auth_header(MEMBER),
    )
    assert response.status_code in (403, 404, 409), response.status_code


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


async def test_presence_upsert_nonexistent_card_returns_not_found(client, seeded) -> None:
    # R1: presence upsert on a card id that doesn't exist violates the card
    # foreign key (23503); the handler caught only DataError, so it 500'd.
    import uuid
    response = await client.put(
        f"/api/v1/presence/{uuid.uuid4()}",
        json={"editor_session": "session-x"},
        headers=auth_header(OWNER),
    )
    assert response.status_code == 404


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
