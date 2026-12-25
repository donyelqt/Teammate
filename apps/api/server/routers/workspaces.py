"""Workspace routes.

Workspaces and their member roster. RLS scopes every row to the caller's
workspaces and memberships. The role-change handler adds the explicit
owner/admin matrix so non-manager members get 403 and last-owner removals
get 409; RLS and the database trigger remain the backstop for direct writes.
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
    LastOwnerViolationError,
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


class InviteMemberRequest(BaseModel):
    user_id: uuid.UUID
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


def role_change_denial(
    actor_role: str,
    current_role: str,
    next_role: str,
    owner_count: int,
) -> str | None:
    """Return "owner-only" or "last-owner" when an owner/admin actor is denied.

    The handler rejects any authenticated member who is not an owner or admin
    before calling this. Owners may change any role, subject to the last-owner
    invariant. Admins may change admin/member/viewer only; owner rows stay
    read-only for them. RLS and the database trigger remain the backstop for
    direct writes.
    """
    involves_owner = current_role == "owner" or next_role == "owner"
    if involves_owner and actor_role != "owner":
        return "owner-only"
    if current_role == "owner" and next_role != "owner" and owner_count <= 1:
        return "last-owner"
    return None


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


@router.post(
    "/workspaces/{workspace_id}/members",
    response_model=MemberResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["workspaces"],
)
async def invite_member(
    workspace_id: str,
    body: InviteMemberRequest,
    actor: AuthDep,
    conn: DbDep,
) -> MemberResponse:
    if not await _require_member(conn, workspace_id, actor.id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found.")
    try:
        # The insert matrix (owner any role, admin non-owner, creator self-owner)
        # lives in RLS policy 010, the same source create_workspace uses. This
        # endpoint deliberately does not re-implement it; the denial surfaces as
        # 42501 and maps to 403 below.
        row = await conn.fetchrow(
            "INSERT INTO workspace_members (workspace_id, user_id, role)"
            " VALUES ($1, $2, $3) RETURNING " + MemberCols,
            workspace_id,
            body.user_id,
            body.role,
        )
    except InsufficientPrivilegeError as exc:
        log.warning(
            "invite_member denied: reason=rls actor=%s workspace=%s target=%s role=%s",
            actor.id,
            workspace_id,
            body.user_id,
            body.role,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not permitted to add this member.",
        ) from exc
    except ForeignKeyViolationError as exc:
        log.warning(
            "invite_member unknown user: workspace=%s target=%s",
            workspace_id,
            body.user_id,
        )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="User not found."
        ) from exc
    except UniqueViolationError as exc:
        log.warning(
            "invite_member duplicate: workspace=%s target=%s",
            workspace_id,
            body.user_id,
        )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Already a member."
        ) from exc
    except DataError as exc:
        log.warning("invite_member rejected input: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid workspace request.",
        ) from exc
    except PostgresError as exc:
        log.warning("invite_member failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Failed to add member.",
        ) from exc
    if row is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Failed to add member.")
    return MemberResponse(
        user_id=str(row["user_id"]),
        email=None,
        display_name=None,
        role=str(row["role"]),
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
    try:
        # Lock the workspace so concurrent role changes serialize before the
        # owner count is read. The last-owner invariant is a safety property.
        await conn.fetchval(
            "SELECT id FROM workspaces WHERE id = $1 FOR UPDATE",
            workspace_id,
        )
        actor_role = await conn.fetchval(
            "SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
            workspace_id,
            actor.id,
        )
        # Non-managers are denied before the target/owner-count reads. The
        # denial is uniform for any member role that is not owner/admin and
        # avoids a lookup/count for the common forbidden case. Non-members
        # still get 404 from _require_member above.
        if str(actor_role) not in ("owner", "admin"):
            log.warning(
                "update_member_role denied: reason=not-manager "
                "actor=%s workspace=%s target=%s next=%s",
                actor.id,
                workspace_id,
                user_id,
                body.role,
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to change this role.",
            )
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
        owner_count = None
        if str(current["role"]) == "owner" or body.role == "owner":
            owner_count = await conn.fetchval(
                "SELECT count(*) FROM workspace_members WHERE workspace_id = $1 AND role = 'owner'",
                workspace_id,
            )
        denial = role_change_denial(
            str(actor_role),
            str(current["role"]),
            body.role,
            int(owner_count or 0),
        )
        if denial == "owner-only":
            log.warning(
                "update_member_role denied: reason=owner-row "
                "actor=%s workspace=%s target=%s current=%s next=%s",
                actor.id,
                workspace_id,
                user_id,
                current["role"],
                body.role,
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to change this role.",
            )
        if denial == "last-owner":
            log.warning(
                "update_member_role denied: reason=last-owner "
                "actor=%s workspace=%s target=%s current=%s next=%s",
                actor.id,
                workspace_id,
                user_id,
                current["role"],
                body.role,
            )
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
    except LastOwnerViolationError as exc:
        log.warning("update_member_role denied: reason=last-owner trigger: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot change the last owner's role.",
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
