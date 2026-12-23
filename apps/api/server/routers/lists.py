"""List routes.

Lists belong to a board, which belongs to a workspace. RLS walks that chain
from the caller's `auth.uid()`, so a non-member's query returns nothing. The
web app reads the board's lists (and only reads them); this serves them.
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from ..core.auth import AuthUser, get_current_user
from ..core.db import Conn, DataError, fetch_row_optional
from ..core.deps import DbDep, uuid_or_404
from ..core.serialize import stringify

router = APIRouter()

AuthDep = Annotated[AuthUser, Depends(get_current_user)]

ListCols = "id, board_id, name, position, wip_limit, created_at::text, updated_at::text"


class ListResponse(BaseModel):
    id: str
    board_id: str
    name: str
    position: int
    wip_limit: int | None
    created_at: str
    updated_at: str


async def _board_visible(conn: Conn, board_id: uuid.UUID) -> bool:
    """True when the caller can see the board under RLS."""
    row = await fetch_row_optional(conn, "SELECT 1 FROM boards WHERE id = $1", board_id)
    return row is not None


@router.get(
    "/boards/{board_id}/lists",
    response_model=list[ListResponse],
    tags=["lists"],
)
async def list_lists(
    board_id: str,
    user: AuthDep,
    conn: DbDep,
) -> list[ListResponse]:
    board_uuid = uuid_or_404(board_id)
    try:
        rows = await conn.fetch(
            f"SELECT {ListCols} FROM lists WHERE board_id = $1 ORDER BY position",
            board_uuid,
        )
    except DataError:
        rows = []
    if not rows and not await _board_visible(conn, board_uuid):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Board not found."
        )
    return [ListResponse.model_validate(stringify(dict(r))) for r in rows]
