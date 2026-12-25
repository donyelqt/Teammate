"""Card routes.

Cards belong to a list, which belongs to a board, which belongs to a
workspace. RLS walks that chain from the caller's `auth.uid()`, so every
handler only needs to set the principal and run the query.
"""

from __future__ import annotations

import logging
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from ..core.auth import AuthUser, get_current_user
from ..core.db import (
    Conn,
    DataError,
    InsufficientPrivilegeError,
    PostgresError,
    fetch_row_optional,
)
from ..core.deps import DbDep, uuid_or_404
from ..core.serialize import stringify

log = logging.getLogger("teammate.cards")


router = APIRouter()

AuthDep = Annotated[AuthUser, Depends(get_current_user)]

CardCols = (
    "id, list_id, title, description, position, assignee_ids, "
    "due_at::text, labels, archived_at::text, created_by, "
    "created_at::text, updated_at::text"
)


class CardResponse(BaseModel):
    id: str
    list_id: str
    title: str
    description: str
    position: int
    assignee_ids: list[str]
    due_at: str | None
    labels: list[str]
    archived_at: str | None
    created_by: str
    created_at: str
    updated_at: str


class CreateCardRequest(BaseModel):
    id: str | None = None  # optional client-supplied id for optimistic round-trip
    title: str = Field(..., min_length=1, max_length=300)
    description: str = Field(default="")
    position: int = Field(default=0)
    assignee_ids: list[str] = Field(default_factory=list)
    due_at: str | None = None
    labels: list[str] = Field(default_factory=list)


class UpdateCardRequest(BaseModel):
    title: str | None = None
    description: str | None = None
    position: int | None = None
    assignee_ids: list[str] | None = None
    due_at: str | None = None
    labels: list[str] | None = None
    list_id: str | None = None
    # Optimistic-concurrency token. When present, the update only applies if
    # the card still carries this exact updated_at; otherwise the server
    # returns 409 so the client can surface a conflict instead of silently
    # overwriting a newer write (ADR-0006). Omitted for older callers.
    base_updated_at: str | None = None


async def _get_card(conn: Conn, card_id: str) -> dict | None:
    # Malformed uuid / no such row -> None (treated as not found by callers).
    return await fetch_row_optional(conn, f"SELECT {CardCols} FROM cards WHERE id = $1", card_id)


async def _board_visible(conn: Conn, board_id: uuid.UUID) -> bool:
    """True when the caller can see the board under RLS."""
    row = await fetch_row_optional(conn, "SELECT 1 FROM boards WHERE id = $1", board_id)
    return row is not None


async def _list_visible(conn: Conn, list_id: uuid.UUID) -> bool:
    """True when the caller can see the list under RLS."""
    return await fetch_row_optional(conn, "SELECT 1 FROM lists WHERE id = $1", list_id) is not None


def _as_uuid(value: str | uuid.UUID) -> uuid.UUID:
    return value if isinstance(value, uuid.UUID) else uuid.UUID(value)


def _parse_uuid(value: str, field: str) -> uuid.UUID:
    try:
        return _as_uuid(value)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid {field}.",
        ) from exc


async def _list_workspace(conn: Conn, list_id: uuid.UUID) -> uuid.UUID | None:
    row = await fetch_row_optional(
        conn,
        "SELECT b.workspace_id FROM lists l "
        "JOIN boards b ON b.id = l.board_id WHERE l.id = $1",
        list_id,
    )
    return row["workspace_id"] if row else None


async def _validate_assignees(
    conn: Conn,
    workspace_id: uuid.UUID,
    assignee_ids: list[str],
) -> None:
    if not assignee_ids:
        return
    try:
        uuids = [_as_uuid(value) for value in assignee_ids]
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid assignee id.",
        ) from exc
    rows = await conn.fetch(
        "SELECT user_id FROM workspace_members "
        "WHERE workspace_id = $1 AND user_id = ANY($2)",
        workspace_id,
        uuids,
    )
    seen = {str(row["user_id"]) for row in rows}
    missing = [value for value, uu in zip(assignee_ids, uuids) if str(uu) not in seen]
    if missing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Assignees must be members of this workspace.",
        )


@router.get(
    "/boards/{board_id}/cards",
    response_model=list[CardResponse],
    tags=["cards"],
)
async def list_cards_in_board(
    board_id: str,
    user: AuthDep,
    conn: DbDep,
) -> list[CardResponse]:
    board_uuid = uuid_or_404(board_id)
    try:
        rows = await conn.fetch(
            "SELECT c.id, c.list_id, c.title, c.description, c.position, "
            "c.assignee_ids, c.due_at::text, c.labels, c.archived_at::text, "
            "c.created_by, c.created_at::text, c.updated_at::text "
            "FROM cards c JOIN lists l ON l.id = c.list_id "
            "WHERE l.board_id = $1 "
            "ORDER BY l.position, c.position",
            board_uuid,
        )
    except DataError:
        rows = []
    if not rows and not await _board_visible(conn, board_uuid):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Board not found.")
    return [CardResponse.model_validate(stringify(dict(r))) for r in rows]


@router.get(
    "/boards/{board_id}/lists/{list_id}/cards",
    response_model=list[CardResponse],
    tags=["cards"],
)
async def list_cards_in_list(
    board_id: str,
    list_id: str,
    user: AuthDep,
    conn: DbDep,
) -> list[CardResponse]:
    list_uuid = uuid_or_404(list_id)
    try:
        rows = await conn.fetch(
            f"SELECT {CardCols} FROM cards WHERE list_id = $1 ORDER BY position",
            list_uuid,
        )
    except DataError:
        rows = []
    if not rows and not await _list_visible(conn, list_uuid):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="List not found.")
    return [CardResponse.model_validate(stringify(dict(r))) for r in rows]


@router.post(
    "/boards/{board_id}/lists/{list_id}/cards",
    response_model=CardResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["cards"],
)
async def create_card(
    board_id: str,
    list_id: str,
    body: CreateCardRequest,
    user: AuthDep,
    conn: DbDep,
) -> CardResponse:
    list_uuid = uuid_or_404(list_id)
    if not await _list_visible(conn, list_uuid):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="List not found.")
    workspace_id = await _list_workspace(conn, list_uuid)
    if workspace_id is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="List not found.")
    await _validate_assignees(conn, workspace_id, body.assignee_ids)
    try:
        row = await conn.fetchrow(
            "INSERT INTO cards "
            "(id, list_id, title, description, position, assignee_ids, due_at, labels, created_by) "
            "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) "
            f"RETURNING {CardCols}",
            body.id or str(__import__('uuid').uuid4()),
            list_id,
            body.title,
            body.description,
            body.position,
            body.assignee_ids,
            body.due_at,
            body.labels,
            str(user.id),
        )
    except InsufficientPrivilegeError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this workspace.",
        ) from exc
    except PostgresError as exc:
        log.warning("create_card failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Failed to create card.",
        ) from exc
    if row is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Card not created.")
    return CardResponse.model_validate(stringify(dict(row)))


@router.patch("/cards/{card_id}", response_model=CardResponse, tags=["cards"])
async def update_card(
    card_id: str,
    body: UpdateCardRequest,
    user: AuthDep,
    conn: DbDep,
) -> CardResponse:
    existing = await _get_card(conn, card_id)
    if existing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found.")

    target_list_id = (
        _as_uuid(existing["list_id"])
        if body.list_id is None
        else _parse_uuid(body.list_id, "list_id")
    )
    target_workspace = await _list_workspace(conn, target_list_id)
    if target_workspace is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="List not found.")
    if body.list_id is not None:
        current_workspace = await _list_workspace(conn, _as_uuid(existing["list_id"]))
        if current_workspace != target_workspace:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A card cannot move across workspaces.",
            )
    if body.assignee_ids is not None:
        await _validate_assignees(conn, target_workspace, body.assignee_ids)

    sets: list[str] = []
    args: list[object] = []
    for field in (
        "title",
        "description",
        "position",
        "assignee_ids",
        "due_at",
        "labels",
        "list_id",
    ):
        value = getattr(body, field)
        if value is None:
            continue
        sets.append(f"{field} = ${len(args) + 2}")
        args.append(value)

    if not sets:
        return CardResponse.model_validate(stringify(dict(existing)))

    sql = f"UPDATE cards SET {', '.join(sets)} WHERE id = $1"
    if body.base_updated_at is not None:
        sql += f" AND updated_at = ${len(args) + 2}"
        args.append(body.base_updated_at)
    sql += f" RETURNING {CardCols}"

    try:
        row = await conn.fetchrow(sql, card_id, *args)
    except InsufficientPrivilegeError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to update this card.",
        ) from exc
    except DataError as exc:
        log.warning("update_card rejected input: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid card update.",
        ) from exc
    except PostgresError as exc:
        log.warning("update_card failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Failed to update card.",
        ) from exc
    if row is None:
        if body.base_updated_at is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found.")
        # The guarded update matched no row: the card is gone, or another
        # write moved it past the base the client sent.
        current = await _get_card(conn, card_id)
        if current is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found.")
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Card was modified by someone else. Reload to resolve the conflict.",
        )
    return CardResponse.model_validate(stringify(dict(row)))


@router.delete("/cards/{card_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["cards"])
async def delete_card(
    card_id: str,
    user: AuthDep,
    conn: DbDep,
) -> None:
    existing = await _get_card(conn, card_id)
    if existing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found.")
    try:
        result = await conn.execute("DELETE FROM cards WHERE id = $1", card_id)
    except InsufficientPrivilegeError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to delete this card.",
        ) from exc
    # RLS lets the statement succeed but match zero rows for a non-owner.
    # asyncpg returns "DELETE 0" in that case.
    if result is None or result.endswith("DELETE 0"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to delete this card.",
        )


__all__ = ["router"]
