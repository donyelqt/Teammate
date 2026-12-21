"""Presence routes.

Who is editing which card on a board. RLS scopes `card_presence` to the
caller's workspace memberships, so handlers set the principal and upsert or
delete the caller's own row only.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from ..core.auth import AuthUser, get_current_user
from ..core.db import Conn, DataError, get_db, set_user

router = APIRouter()

AuthDep = Annotated[AuthUser, Depends(get_current_user)]
DbDep = Annotated[Conn, Depends(get_db)]


class PresenceUpsertRequest(BaseModel):
    editor_session: str = Field(..., min_length=1, max_length=128)


@router.put(
    "/boards/{board_id}/presence/{card_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["presence"],
)
async def upsert_presence(
    board_id: str,
    card_id: str,
    body: PresenceUpsertRequest,
    user: AuthDep,
    conn: DbDep,
) -> None:
    await set_user(conn, str(user.id))
    # RLS scopes card_presence writes to the caller; if the card isn't in a
    # workspace the caller belongs to, the insert/delete affects zero rows.
    try:
        result = await conn.execute(
            "INSERT INTO card_presence (card_id, user_id, editor_session, last_seen) "
            "VALUES ($1, $2, $3, now()) "
            "ON CONFLICT (card_id, user_id, editor_session) "
            "DO UPDATE SET last_seen = now()",
            card_id,
            user.id,
            body.editor_session,
        )
    except DataError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc
    # RLS write policy is per-user; zero rows means the caller can't touch this card.
    if result is not None and result.endswith("DELETE 0"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Card not found."
        )


@router.delete(
    "/boards/{board_id}/presence/{card_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["presence"],
)
async def delete_presence(
    board_id: str,
    card_id: str,
    user: AuthDep,
    conn: DbDep,
) -> None:
    await set_user(conn, str(user.id))
    # Delete only this caller's rows on the card; RLS scopes the write.
    try:
        result = await conn.execute(
            "DELETE FROM card_presence WHERE card_id = $1 AND user_id = $2",
            card_id,
            user.id,
        )
    except DataError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc
    # No editor_session param on the web path; delete all of the caller's rows
    # for this card to stop editing cleanly.
    _ = result
