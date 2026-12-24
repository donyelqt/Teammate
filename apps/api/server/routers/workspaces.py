"""Workspace routes.

Workspaces and their member roster. RLS scopes every row to the caller's
workspaces and memberships, so handlers set the principal and query directly.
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
    ForeignKeyViolationError,
    InsufficientPrivilegeError,
    PostgresError,
    UniqueViolationError,
    fetch_row_optional,
)
from ..core.deps import DbDep

log = logging.getLogger("teammate.workspaces")


router = APIRouter()

AuthDep = Annotated[AuthUser, Depends(get_current_user)]

MemberCols = "user_id, role, joined_at::text"


class WorkspaceResponse(BaseModel):
    id: str
    name: str
    slug: str
    role: str
    created_at: str
    updated_at: str


class CreateWorkspaceRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    slug: str = Field(..., min_length=3, max_length=40, pattern=r"^[a-z0-9-]{3,40}$")


class MemberResponse(BaseModel):
    user_id: str
    email: str | None
    display_name: str | None
    role: str


class UpdateMemberRoleRequest(BaseModel):
    role: str = Field(..., pattern=r"^(owner|admin|member|viewer)$")


async def _require_member(conn: Conn, workspace_id: object, user_id: object) -> bool:
    return (
        await fetch_row_optional(
            conn,
            "SELECT 1 FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
            workspace_id,
            user_id,
        )
        is not None
    )


@router.get("/workspaces", response_model=list[WorkspaceResponse], tags=["workspaces"])
async def list_workspaces(
    user: AuthDep,
    conn: DbDep,
) -> list[WorkspaceResponse]:
    rows = await conn.fetch(
        """
        SELECT w.id, w.name, w.slug, w.created_at::text, w.updated_at::text, m.role
        FROM workspace_members m
        JOIN workspaces w ON w.id = m.workspace_id
        WHERE m.user_id = $1
        ORDER BY w.name
        """,
        user.id,
    )
    return [
        WorkspaceResponse(
            id=str(r["id"]),
            name=str(r["name"]),
            slug=str(r["slug"]),
            role=str(r["role"]),
            created_at=str(r["created_at"]),
            updated_at=str(r["updated_at"]),
        )
        for r in rows
    ]


@router.post(
    "/workspaces",
    response_model=WorkspaceResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["workspaces"],
)
async def create_workspace(
    body: CreateWorkspaceRequest,
    user: AuthDep,
    conn: DbDep,
) -> WorkspaceResponse:
    # Generate the id in the API so we can add the creator's membership by id
    # without an RLS-gated SELECT (the workspace SELECT is gated on
    # `is_workspace_member`, so the row is only visible once the membership
    # exists, and the membership insert needs the id). `INSERT ... RETURNING`
    # on `workspaces` under RLS also mis-evaluates the policy, so we insert
    # plainly and read back by id after the membership is in place.
    workspace_id = uuid.uuid4()
    try:
        await conn.execute(
            "INSERT INTO workspaces (id, name, slug, created_by) VALUES ($1, $2, $3, $4)",
            workspace_id,
            body.name,
            body.slug,
            str(user.id),
        )
        await conn.execute(
            "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')",
            workspace_id,
            user.id,
        )
    except (DataError, UniqueViolationError) as exc:
        # DataError for malformed input; UniqueViolationError for the slug
        # unique index (SQLSTATE 23505). Both surface as a 409 conflict.
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Workspace slug already exists.",
        ) from exc
    row = await conn.fetchrow(
        "SELECT id, name, slug, created_at::text, updated_at::text FROM workspaces WHERE id = $1",
        workspace_id,
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Workspace not created."
        )
    return WorkspaceResponse(
        id=str(row["id"]),
        name=str(row["name"]),
        slug=str(row["slug"]),
        role="owner",
        created_at=str(row["created_at"]),
        updated_at=str(row["updated_at"]),
    )


@router.get(
    "/workspaces/{workspace_id}/members",
    response_model=list[MemberResponse],
    tags=["workspaces"],
)
async def list_members(
    workspace_id: str,
    user: AuthDep,
    conn: DbDep,
) -> list[MemberResponse]:
    try:
        # O2: use the security-definer directory so the roster carries each
        # member's email/display_name from auth.users; it also returns empty
        # unless the caller is a member of the workspace.
        rows = await conn.fetch(
            "SELECT user_id, email, display_name, role::text AS role "
            "FROM workspace_member_directory($1::uuid)",
            workspace_id,
        )
    except DataError:
        rows = []
    if not rows and not await _require_member(conn, workspace_id, user.id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found.")
    return [
        MemberResponse(
            user_id=str(r["user_id"]),
            email=r["email"],
            # Fall back to the email local-part so a member without a
            # display_name (e.g. a magic-link user whose auth metadata is
            # empty) still renders a human name instead of a bare uuid.
            display_name=r["display_name"] or (r["email"].split("@")[0] if r["email"] else None),
            role=str(r["role"]),
        )
        for r in rows
    ]


@router.patch(
    "/workspaces/{workspace_id}/members/{user_id}",
    response_model=MemberResponse,
    tags=["workspaces"],
)
async def update_member_role(
    workspace_id: str,
    user_id: str,
    body: UpdateMemberRoleRequest,
    actor: AuthDep,
    conn: DbDep,
) -> MemberResponse:
    if not await _require_member(conn, workspace_id, actor.id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found.")
    # O1: prevent self-demotion that would leave the workspace with no owner.
    # Fetch the target's current role and the workspace's owner count; if the
    # change would remove the last owner, reject with 409.
    try:
        current = await conn.fetchrow(
            "SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
            workspace_id,
            user_id,
        )
        if current is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Member not found.",
            )
        if str(current["role"]) != body.role:
            owner_count = await conn.fetchval(
                "SELECT count(*) FROM workspace_members WHERE workspace_id = $1 AND role = 'owner'",
                workspace_id,
            )
            # O1: never allow a change that leaves the workspace without an
            # owner (covers an owner demoting themselves when sole owner).
            removing_last_owner = (
                str(current["role"]) == "owner"
                and body.role != "owner"
                and int(owner_count or 0) <= 1
            )
            if removing_last_owner:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Cannot change the last owner's role.",
                )
        row = await conn.fetchrow(
            "UPDATE workspace_members SET role = $1 "
            "WHERE workspace_id = $2 AND user_id = $3 RETURNING " + MemberCols,
            body.role,
            workspace_id,
            user_id,
        )
    except InsufficientPrivilegeError as exc:
        log.warning("update_member_role denied: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not permitted to change this member's role.",
        ) from exc
    except ForeignKeyViolationError as exc:
        log.warning("update_member_role referenced missing member: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Member not found.",
        ) from exc
    except DataError as exc:
        log.warning("update_member_role rejected input: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid workspace request.",
        ) from exc
    except PostgresError as exc:
        log.warning("update_member_role failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Failed to update member role.",
        ) from exc
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found.")
    return MemberResponse(
        user_id=str(row["user_id"]),
        email=None,
        display_name=None,
        role=str(row["role"]),
    )
