"""Comment routes.

A comment is authored by the caller (`author_id = auth.uid()` is enforced by
RLS on insert). Deletion is allowed for the author or a workspace admin/owner
— that check lives in the `comments_delete` policy, not here.
"""

from __future__ import annotations

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from ..core.auth import AuthUser, get_current_user
from ..core.db import (
    Conn,
    DataError,
    InsufficientPrivilegeError,
    PostgresError,
    get_db,
    set_user,
)
from ..core.serialize import stringify

log = logging.getLogger("teammate.comments")


router = APIRouter()

AuthDep = Annotated[AuthUser, Depends(get_current_user)]
DbDep = Annotated[Conn, Depends(get_db)]

Cols = "id, card_id, author_id, body, created_at::text, updated_at::text"


async def _card_visible(conn: Conn, card_id: str) -> bool:
    """True when the caller can see the card under RLS."""
    try:
        row = await conn.fetchrow("SELECT 1 FROM cards WHERE id = $1", card_id)
    except DataError:
        return False
    return row is not None


class CommentResponse(BaseModel):
    id: str
    card_id: str
    author_id: str
    body: str
    created_at: str
    updated_at: str


class CreateCommentRequest(BaseModel):
    id: str | None = None  # optional client-supplied id for optimistic round-trip
    body: str = Field(..., min_length=1, max_length=5000)


async def _board_with_cards_visible(conn: Conn, board_id: str) -> bool:
    """True when the caller can see the board under RLS."""
    try:
        row = await conn.fetchrow("SELECT 1 FROM boards WHERE id = $1", board_id)
    except DataError:
        return False
    return row is not None


@router.get(
    "/boards/{board_id}/comments",
    response_model=list[CommentResponse],
    tags=["comments"],
)
async def list_board_comments(
    board_id: str,
    user: AuthDep,
    conn: DbDep,
) -> list[CommentResponse]:
    await set_user(conn, str(user.id))
    try:
        rows = await conn.fetch(
            f"SELECT {Cols} FROM comments "
            "WHERE card_id IN ("
            "SELECT c.id FROM cards c JOIN lists l ON l.id = c.list_id WHERE l.board_id = $1"
            ") ORDER BY card_id, created_at",
            board_id,
        )
    except DataError:
        rows = []
    if not rows and not await _board_with_cards_visible(conn, board_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Board not found.")
    return [CommentResponse.model_validate(stringify(dict(r))) for r in rows]


@router.get(
    "/cards/{card_id}/comments",
    response_model=list[CommentResponse],
    tags=["comments"],
)
async def list_comments(
    card_id: str,
    user: AuthDep,
    conn: DbDep,
) -> list[CommentResponse]:
    await set_user(conn, str(user.id))
    try:
        rows = await conn.fetch(
            f"SELECT {Cols} FROM comments WHERE card_id = $1 ORDER BY created_at",
            card_id,
        )
    except DataError:
        rows = []
    if not rows and not await _card_visible(conn, card_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found.")
    return [CommentResponse.model_validate(stringify(dict(r))) for r in rows]


@router.post(
    "/cards/{card_id}/comments",
    response_model=CommentResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["comments"],
)
async def create_comment(
    card_id: str,
    body: CreateCommentRequest,
    user: AuthDep,
    conn: DbDep,
) -> CommentResponse:
    await set_user(conn, str(user.id))
    if not await _card_visible(conn, card_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found.")
    try:
        row = await conn.fetchrow(
            "INSERT INTO comments (id, card_id, author_id, body) "
            f"VALUES ($1, $2, $3, $4) RETURNING {Cols}",
            body.id or str(__import__("uuid").uuid4()),
            card_id,
            str(user.id),
            body.body,
        )
    except InsufficientPrivilegeError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this workspace.",
        ) from exc
    except PostgresError as exc:
        log.warning("create_comment failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    if row is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Comment not created.")
    return CommentResponse.model_validate(stringify(dict(row)))


@router.delete("/comments/{comment_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["comments"])
async def delete_comment(
    comment_id: str,
    user: AuthDep,
    conn: DbDep,
) -> None:
    await set_user(conn, str(user.id))
    row = await conn.fetchrow("SELECT id FROM comments WHERE id = $1", comment_id)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Comment not found.")
    try:
        result = await conn.execute("DELETE FROM comments WHERE id = $1", comment_id)
    except InsufficientPrivilegeError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the author or a workspace admin may delete this comment.",
        ) from exc
    # RLS lets the statement succeed but match zero rows for a non-author.
    if result is None or result.endswith("DELETE 0"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the author or a workspace admin may delete this comment.",
        )


__all__ = ["router"]
