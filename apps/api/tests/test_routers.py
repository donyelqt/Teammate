"""Contract tests for the board, card, comment, and activity routes.

Every route gets two tests: a success path (valid auth, valid request -> 200
plus the expected body) and a non-member rejection path (valid auth for a
principal who is not a member of the target workspace -> 403 or 404).

Rejection comes from Postgres RLS, not from Python: the router sets the
caller's `sub` claim on the connection and the policies decide. The tests
assert on the HTTP shape of that decision, so a broken policy fails the test
just as surely as a broken handler would.
"""

from __future__ import annotations

import pytest

from .conftest import (
    BOARD_ID,
    MEMBER,
    OUTSIDER,
    OWNER,
    WORKSPACE_ID,
    auth_header,
)


# ---------------------------------------------------------------------------
# Boards
# ---------------------------------------------------------------------------
async def test_list_boards_returns_member_boards(client, seeded) -> None:
    response = await client.get("/api/v1/boards", headers=auth_header(OWNER))
    assert response.status_code == 200
    assert any(b["id"] == seeded["board_id"] for b in response.json())


async def test_list_boards_hides_non_member_workspace(client, seeded) -> None:
    response = await client.get("/api/v1/boards", headers=auth_header(OUTSIDER))
    assert response.status_code == 200
    assert response.json() == []


async def test_get_board_succeeds_for_member(client, seeded) -> None:
    response = await client.get(
        f"/api/v1/boards/{BOARD_ID}", headers=auth_header(MEMBER)
    )
    assert response.status_code == 200
    assert response.json()["id"] == str(BOARD_ID)


async def test_get_board_rejects_non_member(client, seeded) -> None:
    response = await client.get(
        f"/api/v1/boards/{BOARD_ID}", headers=auth_header(OUTSIDER)
    )
    assert response.status_code == 404


async def test_create_board_succeeds_for_member(client, seeded) -> None:
    response = await client.post(
        "/api/v1/boards",
        headers=auth_header(MEMBER),
        json={"workspace_id": str(WORKSPACE_ID), "name": "New Board"},
    )
    assert response.status_code == 201
    body = response.json()
    assert body["name"] == "New Board"
    assert body["workspace_id"] == str(WORKSPACE_ID)
    assert body["created_by"] == str(MEMBER)


async def test_create_board_rejects_non_member(client, seeded) -> None:
    response = await client.post(
        "/api/v1/boards",
        headers=auth_header(OUTSIDER),
        json={"workspace_id": str(WORKSPACE_ID), "name": "Injected"},
    )
    assert response.status_code == 403


async def test_delete_board_rejects_member(client, seeded) -> None:
    response = await client.delete(
        f"/api/v1/boards/{BOARD_ID}", headers=auth_header(MEMBER)
    )
    assert response.status_code == 403


async def test_delete_board_succeeds_for_owner(client, seeded) -> None:
    create = await client.post(
        "/api/v1/boards",
        headers=auth_header(OWNER),
        json={"workspace_id": str(WORKSPACE_ID), "name": "To Delete"},
    )
    assert create.status_code == 201
    board_id = create.json()["id"]

    response = await client.delete(
        f"/api/v1/boards/{board_id}", headers=auth_header(OWNER)
    )
    assert response.status_code == 204

    gone = await client.get(
        f"/api/v1/boards/{board_id}", headers=auth_header(OWNER)
    )
    assert gone.status_code == 404


# ---------------------------------------------------------------------------
# Cards
# ---------------------------------------------------------------------------
async def test_list_cards_in_board_succeeds_for_member(client, seeded) -> None:
    response = await client.get(
        f"/api/v1/boards/{BOARD_ID}/cards", headers=auth_header(MEMBER)
    )
    assert response.status_code == 200
    cards = response.json()
    assert any(c["id"] == seeded["card_id"] for c in cards)


async def test_list_cards_in_board_rejects_non_member(client, seeded) -> None:
    response = await client.get(
        f"/api/v1/boards/{BOARD_ID}/cards", headers=auth_header(OUTSIDER)
    )
    assert response.status_code == 404


async def test_list_cards_in_list_succeeds_for_member(client, seeded) -> None:
    response = await client.get(
        f"/api/v1/boards/{BOARD_ID}/lists/{seeded['list_id']}/cards",
        headers=auth_header(MEMBER),
    )
    assert response.status_code == 200
    assert any(c["id"] == seeded["card_id"] for c in response.json())


async def test_list_cards_in_list_rejects_non_member(client, seeded) -> None:
    response = await client.get(
        f"/api/v1/boards/{BOARD_ID}/lists/{seeded['list_id']}/cards",
        headers=auth_header(OUTSIDER),
    )
    assert response.status_code == 404


async def test_create_card_succeeds_for_member(client, seeded) -> None:
    response = await client.post(
        f"/api/v1/boards/{BOARD_ID}/lists/{seeded['list_id']}/cards",
        headers=auth_header(MEMBER),
        json={"title": "New Card"},
    )
    assert response.status_code == 201
    body = response.json()
    assert body["title"] == "New Card"
    assert body["list_id"] == seeded["list_id"]
    assert body["created_by"] == str(MEMBER)


async def test_create_card_rejects_non_member(client, seeded) -> None:
    response = await client.post(
        f"/api/v1/boards/{BOARD_ID}/lists/{seeded['list_id']}/cards",
        headers=auth_header(OUTSIDER),
        json={"title": "Injected"},
    )
    assert response.status_code in (403, 404)


async def test_update_card_succeeds_for_member(client, seeded) -> None:
    response = await client.patch(
        f"/api/v1/cards/{seeded['card_id']}",
        headers=auth_header(MEMBER),
        json={"title": "Renamed"},
    )
    assert response.status_code == 200
    assert response.json()["title"] == "Renamed"


async def test_update_card_with_current_base_succeeds(client, seeded) -> None:
    first = await client.patch(
        f"/api/v1/cards/{seeded['card_id']}",
        headers=auth_header(MEMBER),
        json={"title": "Base"},
    )
    assert first.status_code == 200
    base = first.json()["updated_at"]

    response = await client.patch(
        f"/api/v1/cards/{seeded['card_id']}",
        headers=auth_header(MEMBER),
        json={"title": "Current", "base_updated_at": base},
    )
    assert response.status_code == 200
    assert response.json()["title"] == "Current"


# The app fixture runs every request in one transaction, where Postgres
# now() is frozen, so a second PATCH cannot produce a newer updated_at.
# This timestamp is unambiguously older than any card the API creates.
STALE_BASE_UPDATED_AT = "2000-01-01T00:00:00+00:00"


async def test_update_card_with_stale_base_returns_conflict(client, seeded) -> None:
    first = await client.patch(
        f"/api/v1/cards/{seeded['card_id']}",
        headers=auth_header(MEMBER),
        json={"title": "First"},
    )
    assert first.status_code == 200

    stale = await client.patch(
        f"/api/v1/cards/{seeded['card_id']}",
        headers=auth_header(MEMBER),
        json={"title": "Stale", "base_updated_at": STALE_BASE_UPDATED_AT},
    )
    assert stale.status_code == 409

    listed = await client.get(
        f"/api/v1/boards/{BOARD_ID}/lists/{seeded['list_id']}/cards",
        headers=auth_header(MEMBER),
    )
    card = next((row for row in listed.json() if row["id"] == seeded["card_id"]), None)
    assert card is not None
    assert card["title"] == "First"


async def test_move_card_with_stale_base_returns_conflict(client, seeded) -> None:
    first = await client.patch(
        f"/api/v1/cards/{seeded['card_id']}",
        headers=auth_header(MEMBER),
        json={"list_id": seeded["list_id"], "position": 0},
    )
    assert first.status_code == 200

    stale = await client.patch(
        f"/api/v1/cards/{seeded['card_id']}",
        headers=auth_header(MEMBER),
        json={
            "list_id": seeded["list_id"],
            "position": 2,
            "base_updated_at": STALE_BASE_UPDATED_AT,
        },
    )
    assert stale.status_code == 409

    listed = await client.get(
        f"/api/v1/boards/{BOARD_ID}/lists/{seeded['list_id']}/cards",
        headers=auth_header(MEMBER),
    )
    card = next((row for row in listed.json() if row["id"] == seeded["card_id"]), None)
    assert card is not None
    assert card["position"] == 0


async def test_update_card_db_error_does_not_leak_internals(client, seeded) -> None:
    # R6: a DB-level error on update (invalid due_at cast) must return a generic
    # 400, not the raw PostgresError text (constraint/cast internals).
    response = await client.patch(
        f"/api/v1/cards/{seeded['card_id']}",
        json={"due_at": "not-a-date"},
        headers=auth_header(MEMBER),
    )
    assert response.status_code == 400
    detail = str(response.json().get("detail", ""))
    assert "invalid input syntax" not in detail.lower()
    assert "DETAIL" not in detail
    assert "cards" not in detail.lower() or detail.lower() == "card"


async def test_update_card_rejects_non_member(client, seeded) -> None:
    response = await client.patch(
        f"/api/v1/cards/{seeded['card_id']}",
        headers=auth_header(OUTSIDER),
        json={"title": "Hijacked"},
    )
    assert response.status_code == 404


async def test_update_card_malformed_id_returns_not_found(client, seeded) -> None:
    response = await client.patch(
        "/api/v1/cards/not-a-uuid",
        headers=auth_header(MEMBER),
        json={"title": "Renamed"},
    )
    assert response.status_code == 404


async def test_update_card_malformed_list_id_returns_bad_request(client, seeded) -> None:
    response = await client.patch(
        f"/api/v1/cards/{seeded['card_id']}",
        headers=auth_header(MEMBER),
        json={"list_id": "not-a-uuid"},
    )
    assert response.status_code == 400


async def test_delete_card_rejects_non_member(client, seeded) -> None:
    response = await client.delete(
        f"/api/v1/cards/{seeded['card_id']}",
        headers=auth_header(OUTSIDER),
    )
    assert response.status_code == 404


async def test_delete_card_succeeds_for_member(client, seeded) -> None:
    create = await client.post(
        f"/api/v1/boards/{BOARD_ID}/lists/{seeded['list_id']}/cards",
        headers=auth_header(MEMBER),
        json={"title": "To Delete"},
    )
    assert create.status_code == 201
    card_id = create.json()["id"]

    response = await client.delete(
        f"/api/v1/cards/{card_id}", headers=auth_header(MEMBER)
    )
    assert response.status_code == 204


# ---------------------------------------------------------------------------
# Comments
# ---------------------------------------------------------------------------
async def test_list_comments_succeeds_for_member(client, seeded) -> None:
    response = await client.get(
        f"/api/v1/cards/{seeded['card_id']}/comments",
        headers=auth_header(MEMBER),
    )
    assert response.status_code == 200
    comments = response.json()
    assert any(c["id"] == seeded["comment_id"] for c in comments)


async def test_list_comments_rejects_non_member(client, seeded) -> None:
    response = await client.get(
        f"/api/v1/cards/{seeded['card_id']}/comments",
        headers=auth_header(OUTSIDER),
    )
    assert response.status_code == 404


async def test_list_board_comments_succeeds_for_member(client, seeded) -> None:
    response = await client.get(
        f"/api/v1/boards/{seeded['board_id']}/comments",
        headers=auth_header(MEMBER),
    )
    assert response.status_code == 200
    comments = response.json()
    assert any(c["id"] == seeded["comment_id"] for c in comments)


async def test_list_board_comments_rejects_non_member(client, seeded) -> None:
    response = await client.get(
        f"/api/v1/boards/{seeded['board_id']}/comments",
        headers=auth_header(OUTSIDER),
    )
    assert response.status_code == 404


async def test_create_comment_succeeds_for_member(client, seeded) -> None:
    response = await client.post(
        f"/api/v1/cards/{seeded['card_id']}/comments",
        headers=auth_header(MEMBER),
        json={"body": "A new comment."},
    )
    assert response.status_code == 201
    body = response.json()
    assert body["body"] == "A new comment."
    assert body["author_id"] == str(MEMBER)
    assert body["card_id"] == seeded["card_id"]


async def test_create_comment_rejects_non_member(client, seeded) -> None:
    response = await client.post(
        f"/api/v1/cards/{seeded['card_id']}/comments",
        headers=auth_header(OUTSIDER),
        json={"body": "Injected"},
    )
    assert response.status_code in (403, 404)


async def test_delete_comment_succeeds_for_author(client, seeded) -> None:
    response = await client.delete(
        f"/api/v1/comments/{seeded['comment_id']}",
        headers=auth_header(OWNER),
    )
    assert response.status_code == 204


async def test_delete_comment_rejects_non_member(client, seeded) -> None:
    response = await client.delete(
        f"/api/v1/comments/{seeded['comment_id']}",
        headers=auth_header(OUTSIDER),
    )
    assert response.status_code == 404


# ---------------------------------------------------------------------------
# Activity
# ---------------------------------------------------------------------------
async def test_list_activity_succeeds_for_member(client, seeded) -> None:
    response = await client.get(
        f"/api/v1/boards/{BOARD_ID}/activity",
        headers=auth_header(MEMBER),
    )
    assert response.status_code == 200
    events = response.json()
    assert isinstance(events, list)
    assert len(events) <= 50


async def test_list_activity_non_member_returns_not_found(client, seeded) -> None:
    # O3: a non-member's activity request is a clean 404 (the board is not
    # theirs), not a 200 empty list.
    response = await client.get(
        f"/api/v1/boards/{BOARD_ID}/activity",
        headers=auth_header(OUTSIDER),
    )
    assert response.status_code == 404


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------
async def test_unauthenticated_request_is_rejected(client, seeded) -> None:
    response = await client.get("/api/v1/boards")
    assert response.status_code == 401


async def test_malformed_token_is_rejected(client, seeded) -> None:
    response = await client.get(
        "/api/v1/boards",
        headers={"Authorization": "Bearer not-a-jwt"},
    )
    assert response.status_code == 401


async def test_get_board_malformed_id_returns_not_found(client, seeded) -> None:
    response = await client.get(
        "/api/v1/boards/not-a-uuid", headers=auth_header(MEMBER)
    )
    assert response.status_code in (400, 404)


@pytest.mark.parametrize(
    "path",
    [
        "/api/v1/boards/not-a-uuid/cards",
        "/api/v1/boards/not-a-uuid/lists",
        "/api/v1/boards/not-a-uuid/activity",
    ],
)
async def test_malformed_board_id_on_list_routes_returns_not_found(
    client, seeded, path: str
) -> None:
    # A malformed uuid must not reach SQL as an aborted transaction that turns a
    # clean not-found into a 500. Each of these routes has a follow-up
    # visibility query after a DataError, so they were 500s before the fix.
    response = await client.get(path, headers=auth_header(MEMBER))
    assert response.status_code == 404
