"""Presence routes.

Who is editing which card. RLS scopes `card_presence` to the caller's
workspace memberships, so handlers set the principal and upsert or delete the
caller's own rows only. Paths are card-scoped; the board is derivable from the
card under RLS.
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
    "/presence/{card_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["presence"],
)
async def upsert_presence(
    card_id: str,
    body: PresenceUpsertRequest,
    user: AuthDep,
    conn: DbDep,
) -> None:
    await set_user(conn, str(user.id))
    try:
        await conn.execute(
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


@router.delete(
    "/presence/{card_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["presence"],
)
async def delete_presence(
    card_id: str,
    editor_session: str,
    user: AuthDep,
    conn: DbDep,
) -> None:
    await set_user(conn, str(user.id))
    try:
        await conn.execute(
            "DELETE FROM card_presence "
            "WHERE card_id = $1 AND user_id = $2 AND editor_session = $3",
            card_id,
            user.id,
            editor_session,
        )
    except DataError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc
