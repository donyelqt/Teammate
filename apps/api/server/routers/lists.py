"""List routes.

Lists belong to a board, which belongs to a workspace. RLS walks that chain
from the caller's `auth.uid()`, so a non-member's query returns nothing. The
web app reads the board's lists (and only reads them); this serves them.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from ..core.auth import AuthUser, get_current_user
from ..core.db import Conn, DataError, fetch_row_optional, get_db, set_user
from ..core.serialize import stringify

router = APIRouter()

AuthDep = Annotated[AuthUser, Depends(get_current_user)]
DbDep = Annotated[Conn, Depends(get_db)]

ListCols = "id, board_id, name, position, wip_limit, created_at::text, updated_at::text"


class ListResponse(BaseModel):
    id: str
    board_id: str
    name: str
    position: int
    wip_limit: int | None
    created_at: str
    updated_at: str


async def _board_visible(conn: Conn, board_id: str) -> bool:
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
    await set_user(conn, str(user.id))
    try:
        rows = await conn.fetch(
            f"SELECT {ListCols} FROM lists WHERE board_id = $1 ORDER BY position",
            board_id,
        )
    except DataError:
        rows = []
    if not rows and not await _board_visible(conn, board_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Board not found."
        )
    return [ListResponse.model_validate(stringify(dict(r))) for r in rows]
