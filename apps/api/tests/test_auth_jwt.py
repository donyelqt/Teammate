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
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import HTTPException

from server.core import auth
from server.core.config import get_settings

USER_ID = uuid.UUID("531eadaa-47b5-4b1e-9d77-30568165b879")
HS256_SECRET = "test-only-not-a-real-secret-32-characters"


ISSUER = "https://example.supabase.co"


def _claims(**extra) -> dict:
    base = {
        "sub": str(USER_ID),
        "role": "authenticated",
        "aud": "authenticated",
        "iss": ISSUER,
        "exp": 2**31,
    }
    base.update(extra)
    return base


def _hs256_token(user_id: uuid.UUID = USER_ID) -> str:
    return jwt.encode(
        _claims(sub=str(user_id)),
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
            "iss": ISSUER,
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
    # Local HS256 dev requires the explicit opt-in (URL + secret with
    # asymmetric-capable config would otherwise reject HS256).
    monkeypatch.setenv("TEAMMATE_SUPABASE_JWT_SECRET", HS256_SECRET)
    monkeypatch.setenv("TEAMMATE_ALLOW_HS256", "1")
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


async def test_hs256_rejected_when_asymmetric_configured_without_opt_in(monkeypatch):
    # R4: an HS256 token must not be verified against the shared secret when
    # the deployment is configured for asymmetric keys and has not explicitly
    # allowed HS256. A forged HS256 token would otherwise be accepted.
    monkeypatch.setenv("TEAMMATE_SUPABASE_JWT_SECRET", HS256_SECRET)
    monkeypatch.setenv("TEAMMATE_SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.delenv("TEAMMATE_ALLOW_HS256", raising=False)
    get_settings.cache_clear()
    # Asymmetric client knows the RS256 key, so it cannot verify HS256.
    monkeypatch.setattr(auth, "_get_jwk_client", lambda: _FakeJWKClient(None, "RS256"))
    forged = _hs256_token()
    with pytest.raises(HTTPException) as exc:
        await auth._verify_token(forged)
    assert exc.value.status_code == 401


async def test_hs256_allowed_when_explicitly_opted_in(monkeypatch):
    # The same HS256 token verifies when HS256 is explicitly allowed (local dev).
    monkeypatch.setenv("TEAMMATE_SUPABASE_JWT_SECRET", HS256_SECRET)
    monkeypatch.setenv("TEAMMATE_SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("TEAMMATE_ALLOW_HS256", "1")
    get_settings.cache_clear()
    monkeypatch.setattr(auth, "_get_jwk_client", lambda: _FakeJWKClient(None, "RS256"))
    user = await auth._verify_token(_hs256_token())
    assert user == USER_ID


async def test_token_with_foreign_issuer_rejected(monkeypatch):
    # O4: a token signed by a trusted key but issued by a different issuer must
    # be rejected (issuer substitution).
    monkeypatch.setenv("TEAMMATE_SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.delenv("TEAMMATE_SUPABASE_JWT_SECRET", raising=False)
    get_settings.cache_clear()
    from cryptography.hazmat.primitives.asymmetric import ec

    key = ec.generate_private_key(ec.SECP256R1())
    foreign = jwt.encode(
        _claims(iss="https://evil.example.com"),
        key,
        algorithm="ES256",
        headers={"kid": "test-kid"},
    )
    with pytest.raises(HTTPException) as exc:
        await auth._verify_token(foreign)
    assert exc.value.status_code == 401


async def test_jwks_malformed_json_is_401_not_500(monkeypatch):
    # R5: a JWKS endpoint that returns a non-JSON body must yield 401, not a 500
    # from a JSON decode error escaping the verify path. Use a real ES256 keypair
    # so the only failure is the JWKS fetch, proving it is mapped to 401.
    key = ec.generate_private_key(ec.SECP256R1())
    token = jwt.encode(
        _claims(),
        key,
        algorithm="ES256",
        headers={"kid": "test-kid"},
    )

    async def _bad_json(url: str):
        raise ValueError("not json")

    monkeypatch.setenv("TEAMMATE_SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.delenv("TEAMMATE_SUPABASE_JWT_SECRET", raising=False)
    get_settings.cache_clear()
    monkeypatch.setattr(auth, "_workers_fetch", _bad_json)
    with pytest.raises(HTTPException) as exc:
        await auth._verify_token(token)
    assert exc.value.status_code == 401
    assert "not json" not in str(exc.value.detail)


async def test_invalid_token_detail_does_not_leak_internals(monkeypatch):
    # R6: a 401 detail must not echo the exception type/message or config
    # flags; it should be a fixed, generic message.
    monkeypatch.setenv("TEAMMATE_SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.delenv("TEAMMATE_SUPABASE_JWT_SECRET", raising=False)
    get_settings.cache_clear()

    class _LeakyJWKClient:
        async def get_signing_key_from_jwt(self, token: str):
            raise jwt.PyJWTError("internal key load failed: TEAMMATE_SUPABASE_URL=set")

    monkeypatch.setattr(auth, "_get_jwk_client", lambda: _LeakyJWKClient())
    key = ec.generate_private_key(ec.SECP256R1())
    token = jwt.encode(
        _claims(),
        key,
        algorithm="ES256",
        headers={"kid": "test-kid"},
    )
    with pytest.raises(HTTPException) as exc:
        await auth._verify_token(token)
    assert exc.value.status_code == 401
    detail = str(exc.value.detail)
    assert "internal key load failed" not in detail
    assert "TEAMMATE_SUPABASE_URL" not in detail
    assert "PyJWTError" not in detail



@pytest.mark.parametrize("iss_suffixed", [False, True])
async def test_token_with_or_without_auth_v1_issuer_verifies(
    monkeypatch, iss_suffixed: bool
):
    # Real Supabase tokens carry iss = <url>/auth/v1; older/local tokens may
    # omit the path. Both must verify against the bare project URL (O4 fix).
    iss = "https://example.supabase.co" + ("/auth/v1" if iss_suffixed else "")
    from cryptography.hazmat.primitives.asymmetric import ec

    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()
    token = jwt.encode(
        {
            "sub": str(USER_ID),
            "role": "authenticated",
            "aud": "authenticated",
            "iss": iss,
            "exp": 2**31,
            "kid": "test-kid",
        },
        private_key,
        algorithm="ES256",
        headers={"kid": "test-kid"},
    )
    monkeypatch.setattr(auth, "_get_jwk_client", lambda: _FakeJWKClient(public_key, "ES256"))
    assert await auth._verify_token(token) == USER_ID


async def test_foreign_issuer_rejected(monkeypatch):
    # A token minted by another authority must be rejected (O4).
    from cryptography.hazmat.primitives.asymmetric import ec

    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()
    token = jwt.encode(
        {
            "sub": str(USER_ID),
            "role": "authenticated",
            "aud": "authenticated",
            "iss": "https://evil.example.com/auth/v1",
            "exp": 2**31,
            "kid": "test-kid",
        },
        private_key,
        algorithm="ES256",
        headers={"kid": "test-kid"},
    )
    monkeypatch.setattr(auth, "_get_jwk_client", lambda: _FakeJWKClient(public_key, "ES256"))
    with pytest.raises(HTTPException) as exc:
        await auth._verify_token(token)
    assert exc.value.status_code == 401
