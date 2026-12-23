"""Shared FastAPI dependencies.

``DbDep`` is a request-scoped connection that is stepped into the authenticated
role before the handler runs (via ``set_user``). Wiring "authenticate" and
"bind the principal to the connection" into one dependency means every
user-scoped query executes with the caller's RLS role applied, and a future
handler cannot omit the ``set_user`` call (which would silently leave RLS
scoping wrong or bypassed).

``get_db`` owns the connection lifecycle (acquire, commit/rollback on exit,
reset before pooling). This dependency wraps it and applies the principal.

``get_current_user`` is a cached FastAPI dependency, so the principal is
resolved once per request even though both ``DbDep`` and a handler's ``user``
parameter may request it.
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, HTTPException, status

from .auth import AuthUser, get_current_user
from .db import Conn, get_db, set_user


async def _authed_db(
    user: Annotated[AuthUser, Depends(get_current_user)],
    conn: Annotated[Conn, Depends(get_db)],
) -> AsyncIterator[Conn]:
    await set_user(conn, str(user.id))
    yield conn


# A request-scoped connection already bound to the caller's role. Handlers that
# also need the principal's id (e.g. to set created_by) still take ``user:
# AuthDep``; the connection they receive is guaranteed to be scoped to them.
DbDep = Annotated[Conn, Depends(_authed_db)]


def uuid_or_404(value: str) -> uuid.UUID:
    """Parse a UUID string, raising 404 if it is not a valid UUID.

    Call this before touching the database: a failed uuid cast aborts the
    transaction, and a follow-up query then raises 25P02 (500). Validating
    here keeps the not-found contract for every caller that has one.
    """
    try:
        return uuid.UUID(value)
    except (ValueError, AttributeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Not found.",
        ) from exc


__all__ = ["DbDep", "uuid_or_404"]
