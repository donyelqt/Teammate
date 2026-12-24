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

import asyncio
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
# urllib, which fails in the Workers runtime) and cached per process. Keys are
# selected by the token's ``kid``. The fetch is async (it returns a Promise)
# and is awaited in the async request path; the result is cached.
_jwks_url: str | None = None
_jwks_data: dict[str, Any] | None = None
_jwks_lock: asyncio.Lock | None = None


async def _workers_fetch(url: str) -> Any:
    """Fetch ``url`` and return an object with a ``text()`` coroutine.

    On Cloudflare Workers this uses the runtime ``fetch`` (the ``js`` bridge).
    Under CPython/uvicorn (local runs and tests) there is no ``js`` bridge, so
    fall back to a threaded ``urllib`` request so JWKS retrieval still works
    outside the Workers runtime. The Worker path is unchanged.
    """
    try:
        import js  # type: ignore[import-not-found]
    except ImportError:
        import asyncio as _asyncio
        import urllib.request

        def _fetch() -> str:
            with urllib.request.urlopen(url, timeout=15) as resp:
                return resp.read().decode()

        class _LocalResponse:
            def __init__(self, body: str) -> None:
                self._body = body

            async def text(self) -> str:
                return self._body

        return _LocalResponse(await _asyncio.to_thread(_fetch))
    return await js.globalThis.fetch(url)


async def _resp_json(resp: Any) -> Any:
    """Parse a Workers Response JSON into a plain Python object.

    The js bridge returns a PyProxy for ``resp.json()``/awaited promises, which
    does not expose dict methods (``.get``) reliably; parse the raw text instead
    so the result is a real dict/list usable by the auth logic.
    """
    text = resp.text()
    if hasattr(text, "__await__"):
        text = await text
    if hasattr(text, "toString"):
        text = text.toString()
    import json as _json

    return _json.loads(text)


async def _ensure_jwks() -> dict[str, Any]:
    """Return the JWKS, fetching+awaiting it once on first use and caching.

    Runs in the async request path and is cached, so later requests read the
    cache. A lock ensures a single in-flight fetch. If unavailable it raises,
    which the caller maps to 401 (never a 500).
    """
    global _jwks_data, _jwks_url, _jwks_lock
    if _jwks_data is not None:
        return _jwks_data
    if _jwks_lock is None:
        _jwks_lock = asyncio.Lock()
    async with _jwks_lock:
        settings = get_settings()
        if not settings.supabase_url:
            raise RuntimeError("TEAMMATE_SUPABASE_URL is not set.")
        url = f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
        _jwks_data = await _resp_json(await _workers_fetch(url))
        _jwks_url = url
        return _jwks_data


def _key_for_kid(jwks: dict[str, Any], token: str) -> Any:
    """Select the JWK matching the token's kid and build a signing key.

    The Workers pyjwt build does not ship ``jwt.PyJWK``, so fall back to the
    algorithm's ``from_jwk`` (which needs no extra module) and wrap the result
    in a tiny object exposing ``key``/``algorithm_name``.
    """
    import jwt as _jwt

    header = _jwt.get_unverified_header(token)
    kid = header.get("kid")
    alg = header.get("alg")
    for key in jwks.get("keys", []):
        if kid is not None and key.get("kid") != kid:
            continue
        if kid is None and alg != key.get("alg"):
            continue
        if not isinstance(alg, str):
            raise jwt.InvalidTokenError("Token header missing alg")
        try:
            from jwt.PyJWK import PyJWK

            return PyJWK(key, algorithm=alg)
        except ImportError:
            algorithm = _jwt.algorithms.get_default_algorithms()[alg]
            public_key = algorithm.from_jwk(key)
            return _Key(public_key, alg)
    raise jwt.InvalidTokenError("No matching JWK for kid")


class _Key:
    """Minimal stand-in exposing ``.key``/``.algorithm_name`` like PyJWK."""

    def __init__(self, key: Any, algorithm_name: str) -> None:
        self.key = key
        self.algorithm_name = algorithm_name


class _FetchJWKClient:
    """PyJWKClient-shaped adapter that fetches the JWKS via Workers ``fetch``.

    The lookup is async (the Workers fetch is a Promise) and caches it; the
    rest of the auth code awaits this. The test double seam is unchanged in
    shape, just awaited.
    """

    async def get_signing_key_from_jwt(self, token: str) -> Any:
        return _key_for_kid(await _ensure_jwks(), token)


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
    # Supabase access tokens carry iss = <url>/auth/v1. Accept either the bare
    # project URL or the /auth/v1 form so a missing/extra path never rejects a
    # valid token. An explicit TEAMMATE_SUPABASE_JWT_ISSUER wins as-is.
    expected_issuer = settings.supabase_jwt_issuer or (settings.supabase_url or "").rstrip("/")
    # HS256 fallback: only when HS256 is explicitly opted in (local dev) OR
    # there is no JWKS configured at all (pure local). Without the opt-in, an
    # HS256 token is not verified against the shared secret, so an asymmetric
    # (JWKS) deployment rejects it and cannot be confused (R4).
    hs256_enabled = (settings.allow_hs256 or not settings.supabase_url) and bool(
        settings.supabase_jwt_secret
    )
    if hs256_enabled and _token_alg(token) == "HS256":
        return _decode_and_check_aud(
            token,
            settings.supabase_jwt_secret,
            ["HS256"],
            settings.supabase_jwt_audience,
            expected_issuer,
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
        expected_issuer,
    )


def _decode_and_check_aud(
    token: str,
    key: Any,
    algorithms: list[str],
    expected_audience: str,
    expected_issuer: str = "",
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
    # O4: enforce the issuer. Accept the bare project URL or the /auth/v1 form,
    # so a valid token is never rejected for a path difference. A foreign
    # issuer is still rejected so a token minted by another authority can't
    # be accepted.
    if expected_issuer:
        iss = payload.get("iss")
        variants = {expected_issuer, expected_issuer.rstrip("/") + "/auth/v1"}
        if iss is None or iss not in variants:
            raise jwt.InvalidIssuerError(f"Invalid issuer: {iss!r}")
    return payload


async def _verify_token(token: str) -> uuid.UUID:
    # Caller must have awaited _ensure_jwks() so the cache is populated.
    try:
        payload = await _decode_token(token)
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token expired.",
        ) from None
    except jwt.PyJWTError:
        # Malformed/expired/invalid signature/audience/kid. Generic detail so
        # exception internals are not leaked (R6); log the real cause server-side.
        log.warning("JWT verification failed", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token.",
        ) from None
    except Exception as exc:
        # No JWKS URL configured, the JWKS endpoint is unreachable, or it
        # returned a malformed body. Treat as unverifiable -> 401 rather than
        # a 500 that leaks internals (R5/R6). A real deployment error is logged
        # and will 401 consistently until fixed.
        log.warning("JWT verification unavailable: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unable to verify token.",
        ) from None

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
