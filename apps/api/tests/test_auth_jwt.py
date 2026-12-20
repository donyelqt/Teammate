"""JWT verification tests.

Two paths must work:
- Asymmetric (JWKS): tokens signed by the project's ES256/RS256 key, resolved
  by `kid` from the Supabase JWKS endpoint. This is the cloud path.
- HS256 fallback: shared-secret tokens used by local setups.

The JWKS fetch is stubbed so these tests need no network or live project.
"""

from __future__ import annotations

import uuid

import jwt
import pytest
from fastapi import HTTPException

from server.core import auth
from server.core.config import get_settings

USER_ID = uuid.UUID("531eadaa-47b5-4b1e-9d77-30568165b879")
HS256_SECRET = "test-only-not-a-real-secret-32-characters"


def _hs256_token(user_id: uuid.UUID = USER_ID) -> str:
    return jwt.encode(
        {"sub": str(user_id), "role": "authenticated", "aud": "authenticated", "exp": 2**31},
        HS256_SECRET,
        algorithm="HS256",
    )


class _FakeSigningKey:
    def __init__(self, key, algorithm_name: str) -> None:
        self.key = key
        self.algorithm_name = algorithm_name


class _FakeJWKClient:
    """Stands in for PyJWKClient; returns a key for a known kid."""

    def __init__(self, key, algorithm_name: str) -> None:
        self._key = key
        self._algorithm_name = algorithm_name

    async def get_signing_key_from_jwt(self, token: str) -> _FakeSigningKey:
        # Honour kid: a token with an unknown kid must fail (like PyJWKClient).
        kid = jwt.get_unverified_header(token).get("kid")
        if kid != "test-kid":
            raise jwt.PyJWTError("kid not found")
        return _FakeSigningKey(self._key, self._algorithm_name)


@pytest.fixture(autouse=True)
def _reset(monkeypatch):
    auth._reset_jwk_client()
    monkeypatch.setenv("TEAMMATE_SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.delenv("TEAMMATE_SUPABASE_JWT_SECRET", raising=False)
    get_settings.cache_clear()
    yield
    auth._reset_jwk_client()
    get_settings.cache_clear()


async def test_asymmetric_es256_token_verifies(monkeypatch):
    # ES256 keys are asymmetric; PyJWT can sign with an EC key for the test.
    from cryptography.hazmat.primitives.asymmetric import ec

    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()

    token = jwt.encode(
        {
            "sub": str(USER_ID),
            "role": "authenticated",
            "aud": "authenticated",
            "exp": 2**31,
            "kid": "test-kid",
        },
        private_key,
        algorithm="ES256",
        headers={"kid": "test-kid"},
    )
    monkeypatch.setattr(auth, "_get_jwk_client", lambda: _FakeJWKClient(public_key, "ES256"))

    assert await auth._verify_token(token) == USER_ID


async def test_hs256_token_uses_secret_fallback(monkeypatch):
    monkeypatch.setenv("TEAMMATE_SUPABASE_JWT_SECRET", HS256_SECRET)
    get_settings.cache_clear()

    assert await auth._verify_token(_hs256_token()) == USER_ID


async def test_hs256_token_rejected_when_no_secret_and_not_in_jwks(monkeypatch):
    # No secret, and the JWKS client rejects this HS256 token (unknown kid).
    token = _hs256_token()
    monkeypatch.setattr(auth, "_get_jwk_client", lambda: _FakeJWKClient(None, "RS256"))

    # The fake refuses because the token alg is HS256 but key is RS256 -> ensure
    # a genuine failure: make the client raise for HS256.
    class _RejectHS256(_FakeJWKClient):
        async def get_signing_key_from_jwt(self, token: str):
            if auth._token_alg(token) == "HS256":
                raise jwt.PyJWTError("asymmetric key cannot verify HS256")
            return super().get_signing_key_from_jwt(token)

    monkeypatch.setattr(auth, "_get_jwk_client", lambda: _RejectHS256(None, "RS256"))

    with pytest.raises(HTTPException) as exc:
        await auth._verify_token(token)
    assert exc.value.status_code == 401


async def test_expired_token_rejected(monkeypatch):
    from cryptography.hazmat.primitives.asymmetric import ec

    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()
    token = jwt.encode(
        {"sub": str(USER_ID), "aud": "authenticated", "exp": 1},  # expired
        private_key,
        algorithm="ES256",
        headers={"kid": "test-kid"},
    )
    monkeypatch.setattr(auth, "_get_jwk_client", lambda: _FakeJWKClient(public_key, "ES256"))
    with pytest.raises(HTTPException) as exc:
        await auth._verify_token(token)
    assert exc.value.status_code == 401
    assert "expired" in exc.value.detail.lower()


async def test_missing_subject_rejected(monkeypatch):
    from cryptography.hazmat.primitives.asymmetric import ec

    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()
    token = jwt.encode(
        {"role": "authenticated", "aud": "authenticated", "exp": 2**31, "kid": "test-kid"},
        private_key,
        algorithm="ES256",
        headers={"kid": "test-kid"},
    )
    monkeypatch.setattr(auth, "_get_jwk_client", lambda: _FakeJWKClient(public_key, "ES256"))
    with pytest.raises(HTTPException) as exc:
        await auth._verify_token(token)
    assert exc.value.status_code == 401


async def test_non_uuid_subject_rejected(monkeypatch):
    from cryptography.hazmat.primitives.asymmetric import ec

    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()
    token = jwt.encode(
        {"sub": "not-a-uuid", "aud": "authenticated", "exp": 2**31, "kid": "test-kid"},
        private_key,
        algorithm="ES256",
        headers={"kid": "test-kid"},
    )
    monkeypatch.setattr(auth, "_get_jwk_client", lambda: _FakeJWKClient(public_key, "ES256"))
    with pytest.raises(HTTPException) as exc:
        await auth._verify_token(token)
    assert exc.value.status_code == 401


async def test_unverifiable_token_is_401_not_500(monkeypatch):
    # No JWKS URL and no HS256 secret: a non-HS256 token cannot be verified
    # and must be 401, not a 500 raised by a missing-config RuntimeError.
    monkeypatch.delenv("TEAMMATE_SUPABASE_URL", raising=False)
    monkeypatch.delenv("TEAMMATE_SUPABASE_JWT_SECRET", raising=False)
    get_settings.cache_clear()
    with pytest.raises(HTTPException) as exc:
        await auth._verify_token("not-a-jwt")
    assert exc.value.status_code == 401
