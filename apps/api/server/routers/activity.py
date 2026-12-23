"""Board activity feed.

The last 50 events for a board. Row-level security on `activity_events` keys
off `workspace_id`, so a non-member's query returns an empty list rather than
an error — the route still needs the caller authenticated to reach the
endpoint at all.
"""

from __future__ import annotations

import json
import logging
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from ..core.auth import AuthUser, get_current_user
from ..core.db import fetch_row_optional
from ..core.deps import DbDep, uuid_or_404

log = logging.getLogger("teammate.activity")

router = APIRouter()

AuthDep = Annotated[AuthUser, Depends(get_current_user)]

Cols = "id, workspace_id, board_id, card_id, actor_id, kind, payload::text, created_at::text"


class ActivityEventResponse(BaseModel):
    id: int
    workspace_id: str
    board_id: str | None
    card_id: str | None
    actor_id: str
    kind: str
    payload: dict
    created_at: str


@router.get(
    "/boards/{board_id}/activity",
    response_model=list[ActivityEventResponse],
    tags=["activity"],
)
async def list_activity(
    board_id: str,
    user: AuthDep,
    conn: DbDep,
) -> list[ActivityEventResponse]:
    board_uuid = uuid_or_404(board_id)
    # O3: reject non-members with 404 rather than returning an empty 200.
    # The boards select is RLS-scoped, so a non-member sees no row.
    if await fetch_row_optional(conn, "SELECT 1 FROM boards WHERE id = $1", board_uuid) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Board not found.",
        )
    rows = await conn.fetch(
        f"SELECT {Cols} FROM activity_events WHERE board_id = $1 ORDER BY id DESC LIMIT 50",
        board_uuid,
    )
    out: list[ActivityEventResponse] = []
    for r in rows:
        payload = r["payload"]
        if isinstance(payload, str):
            try:
                payload = json.loads(payload)
            except json.JSONDecodeError:
                payload = {}
        out.append(
            ActivityEventResponse.model_validate(
                {
                    "id": str(r["id"]),
                    "workspace_id": str(r["workspace_id"]),
                    "board_id": (str(r["board_id"]) if r["board_id"] is not None else None),
                    "card_id": (str(r["card_id"]) if r["card_id"] is not None else None),
                    "actor_id": str(r["actor_id"]),
                    "kind": r["kind"],
                    "payload": payload,
                    "created_at": r["created_at"],
                }
            )
        )
    return out


__all__ = ["router"]
