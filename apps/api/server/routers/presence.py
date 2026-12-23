"""Presence routes.

Who is editing which card. RLS scopes `card_presence` to the caller's
workspace memberships, so handlers set the principal and upsert or delete the
caller's own rows only. Paths are card-scoped; the board is derivable from the
card under RLS.
"""

from __future__ import annotations

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from ..core.auth import AuthUser, get_current_user
from ..core.db import (
    DataError,
    ForeignKeyViolationError,
    InsufficientPrivilegeError,
    fetch_row_optional,
)
from ..core.deps import DbDep

log = logging.getLogger("teammate.presence")


router = APIRouter()

AuthDep = Annotated[AuthUser, Depends(get_current_user)]


async def _assert_can_write_presence(conn: DbDep, card_id: str, user: AuthUser) -> None:
    """Reject presence writes for cards the caller cannot see.

    The DB write policy only checks ``user_id = auth.uid()``, so without this
    any authenticated user could write a presence row for any card (including
    cards in workspaces they do not belong to). Resolve the card's workspace
    and require membership; a missing card or non-member is a 404.
    """
    row = await fetch_row_optional(
        conn,
        "SELECT 1 FROM cards c "
        "JOIN lists l ON l.id = c.list_id "
        "JOIN boards b ON b.id = l.board_id "
        "JOIN workspace_members m ON m.workspace_id = b.workspace_id "
        "WHERE c.id = $1 AND m.user_id = $2",
        card_id,
        user.id,
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Card not found.",
        )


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
    await _assert_can_write_presence(conn, card_id, user)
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
    except ForeignKeyViolationError as exc:
        log.warning("presence write referenced missing card: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Card not found.",
        ) from exc
    except InsufficientPrivilegeError as exc:
        log.warning("presence write denied: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not permitted to write presence.",
        ) from exc
    except DataError as exc:
        log.warning("presence write rejected input: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid presence request.",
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
    await _assert_can_write_presence(conn, card_id, user)
    try:
        await conn.execute(
            "DELETE FROM card_presence WHERE card_id = $1 AND user_id = $2 AND editor_session = $3",
            card_id,
            user.id,
            editor_session,
        )
    except ForeignKeyViolationError as exc:
        log.warning("presence delete referenced missing card: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Card not found.",
        ) from exc
    except InsufficientPrivilegeError as exc:
        log.warning("presence delete denied: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not permitted to write presence.",
        ) from exc
    except DataError as exc:
        log.warning("presence delete rejected input: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid presence request.",
        ) from exc
