"""Authentication dependency.

Verifies the `Authorization: Bearer <token>` header and returns the
authenticated user's id. Supabase access tokens are verified against the
project's JWKS endpoint (https://<ref>.supabase.co/auth/v1/.well-known/jwks.json),
which handles the asymmetric signing keys the project uses (ES256 / RS256). A
shared HS256 secret is supported as an opt-in fallback for local setups that
still issue HS256 tokens, but is not required for cloud.

The JWKS is cached by PyJWT's PyJWKClient (with a lifespan), so a warm request
does not re-fetch per call. A Supabase auth call per request would add a network
round-trip and a second failure mode on top of the one we already report, so
verification is local once the keys are cached.
"""

from __future__ import annotations

import logging
import uuid
from typing import Annotated, Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import get_settings

log = logging.getLogger("teammate.auth")

# The Workers runtime provides a global ``fetch``. _fetch_jwks calls it by
# name; that name is resolved at call time (present in the Worker, absent in
# CPython where this path isn't reached because the JWK client is patched).

_bearer_scheme = HTTPBearer(auto_error=False)

# JWKS is fetched with the Workers ``fetch`` API (PyJWT's PyJWKClient uses
# urllib, which fails in the Workers runtime with "Connection refused" on this
# host) and cached per process. Keys are selected by the token's ``kid``.
_jwks_cache: dict[str, Any] | None = None
_jwks_url: str | None = None
# The JWKS is fetched once at startup (async) and cached; the hot path
# (_fetch_jwks) is synchronous and reads the cache, so token verification does
# no network I/O per request. The Workers fetch is a JS Promise and must be
# awaited in async code, which is why the fetch happens in the lifespan, not
# the per-request sync path.
_jwks_data: dict[str, Any] | None = None


async def _refresh_jwks() -> None:
    """Fetch the project JWKS via the Workers ``fetch`` API and cache it.

    Called once during startup. Failures here leave the cache empty; requests
    then fail closed (401) rather than crashing, which is the correct behavior
    when the signing-key set is unreachable.
    """
    global _jwks_data, _jwks_url
    settings = get_settings()
    if not settings.supabase_url:
        # Leave unset; verification will raise via the missing-URL path.
        return
    url = f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
    try:
        import js  # type: ignore[import-not-found]

        resp = await js.globalThis.fetch(url, {"headers": {"accept": "application/json"}})
        if resp.status != 200:
            log.warning("JWKS fetch failed: HTTP %s", resp.status)
            return
        _jwks_data = await resp.json()
        _jwks_url = url
    except Exception as exc:
        log.warning("JWKS prefetch failed: %s", exc)


async def _get_jwks() -> dict[str, Any]:
    """Return the JWKS, fetching (and awaiting it) on a cache miss.

    The Workers ``fetch`` returns a Promise, so this is async and awaits it.
    The result is cached for subsequent requests.
    """
    global _jwks_data, _jwks_url
    settings = get_settings()
    if not settings.supabase_url:
        raise RuntimeError("TEAMMATE_SUPABASE_URL is not set.")
    url = f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
    if _jwks_data is not None and _jwks_url == url:
        return _jwks_data
    try:
        import js  # type: ignore[import-not-found]
    except ImportError as exc:  # CPython/local: no Workers JS bridge
        raise RuntimeError("Workers JS bridge (js) unavailable; cannot fetch JWKS") from exc

    resp = await js.globalThis.fetch(url, {"headers": {"accept": "application/json"}})
    if resp.status != 200:
        raise RuntimeError(f"JWKS fetch failed: HTTP {resp.status}")
    _jwks_data = await resp.json()
    _jwks_url = url
    return _jwks_data


def _key_for_kid(jwks: dict[str, Any], token: str) -> Any:
    import jwt as _jwt

    header = _jwt.get_unverified_header(token)
    kid = header.get("kid")
    for key in jwks.get("keys", []):
        if kid is None or key.get("kid") == kid:
            from jwt.PyJWK import PyJWK

            return PyJWK(key, algorithm=header.get("alg"))
    raise jwt.InvalidTokenError("No matching JWK for kid")


class _FetchJWKClient:
    """PyJWKClient-shaped adapter that fetches the JWKS via Workers ``fetch``.

    The lookup is async (the Workers fetch is a Promise) and caches it; the
    rest of the auth code awaits this. The test double seam is unchanged in
    shape, just awaited.
    """

    async def get_signing_key_from_jwt(self, token: str) -> Any:
        jwks = await _get_jwks()
        return _key_for_kid(jwks, token)


def _get_jwk_client() -> _FetchJWKClient:
    global _jwks_url
    settings = get_settings()
    if not settings.supabase_url:
        raise RuntimeError("TEAMMATE_SUPABASE_URL is not set.")
    _jwks_url = f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
    return _FetchJWKClient()


def _reset_jwk_client() -> None:
    """Test hook: drop the cached JWKS so a test can re-populate it."""
    global _jwks_data
    _jwks_data = None


def _token_alg(token: str) -> str | None:
    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError:
        return None
    return header.get("alg")


async def _decode_token(token: str) -> dict:
    settings = get_settings()
    # HS256 fallback: only when the project still issues shared-secret tokens
    # (local) AND a secret is configured. Cloud with asymmetric keys doesn't
    # need it.
    if settings.supabase_jwt_secret and _token_alg(token) == "HS256":
        return _decode_and_check_aud(
            token,
            settings.supabase_jwt_secret,
            ["HS256"],
            settings.supabase_jwt_audience,
        )

    # Asymmetric path: resolve the key by kid from the project JWKS and verify
    # with the algorithm the key implies. The adapter awaits the JWKS fetch
    # (the Workers fetch is a Promise) and caches it. _get_jwk_client is the
    # seam the tests patch.
    signing_key = await _get_jwk_client().get_signing_key_from_jwt(token)
    return _decode_and_check_aud(
        token,
        signing_key.key,
        [signing_key.algorithm_name],
        settings.supabase_jwt_audience,
    )


def _decode_and_check_aud(
    token: str,
    key: Any,
    algorithms: list[str],
    expected_audience: str,
) -> dict:
    # Decode without PyJWT's audience enforcement, then enforce the audience
    # ourselves only when the token actually carries one. Supabase access
    # tokens have aud="authenticated"; checking it rejects a token minted for a
    # different audience. Tokens with no aud claim (e.g. older/local test
    # tokens) are not rejected for that reason.
    payload = jwt.decode(
        token,
        key,
        algorithms=algorithms,
        options={"require": ["exp", "sub"], "verify_aud": False},
    )
    aud = payload.get("aud")
    if expected_audience and aud is not None and aud != expected_audience:
        raise jwt.InvalidAudienceError(f"Invalid audience: {aud!r}")
    return payload


async def _verify_token(token: str) -> uuid.UUID:
    try:
        payload = await _decode_token(token)
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token expired.",
        ) from None
    except jwt.PyJWTError as exc:
        log.debug("JWT verification failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid token: {type(exc).__name__}: {exc}",
        ) from exc
    except (RuntimeError, OSError) as exc:
        # No JWKS URL configured, or the JWKS endpoint is unreachable. Treat
        # as unverifiable -> 401 rather than a 500 that leaks internals; a
        # valid asymmetric token with missing config is a deployment error and
        # will 401 consistently until fixed (logged below).
        log.warning("JWT verification unavailable: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Unverifiable: {type(exc).__name__}: {exc}",
        ) from exc

    sub = payload.get("sub")
    if not isinstance(sub, str):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token missing subject claim.",
        )
    try:
        return uuid.UUID(sub)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token subject is not a UUID.",
        ) from None


class AuthUser:
    """An authenticated request principal."""

    __slots__ = ("id",)

    def __init__(self, id: uuid.UUID) -> None:
        self.id = id

    def __eq__(self, other: object) -> bool:
        return isinstance(other, AuthUser) and other.id == self.id

    def __hash__(self) -> int:
        return hash(self.id)


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
) -> AuthUser:
    """Require a valid bearer token. 401 on missing or invalid token."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing bearer token.",
        )
    return AuthUser(await _verify_token(credentials.credentials))


__all__ = ["AuthUser", "_reset_jwk_client", "get_current_user"]
