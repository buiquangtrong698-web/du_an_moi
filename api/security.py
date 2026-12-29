import base64
import hashlib
import hmac
import json
import os
import secrets
import time

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from dotenv import load_dotenv
from fastapi import Request, Response

load_dotenv()


_PASSWORD_HASHER = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=2,
    hash_len=32,
    salt_len=16,
)
_DEV_SECRETS = {
    "change-this-development-secret",
    "change-this-to-a-long-random-secret",
    "",
}
_TOKEN_SECRET = os.getenv("SECRET_KEY", "change-this-development-secret")
_TOKEN_LIFETIME = 60 * 60 * 24 * 7
TOKEN_LIFETIME = _TOKEN_LIFETIME

TOKEN_COOKIE_NAME = "steamcam_access_token"
CSRF_COOKIE_NAME = "steamcam_csrf_token"
CSRF_HEADER_NAME = "X-CSRF-Token"

_IS_PRODUCTION = (
    os.getenv("APP_ENV", "development").strip().lower() == "production"
    or os.getenv("VERCEL_ENV", "").strip().lower() == "production"
)
if _IS_PRODUCTION and _TOKEN_SECRET.strip() in _DEV_SECRETS:
    raise RuntimeError("SECRET_KEY phải được cấu hình bảo mật trước khi chạy Production.")

_DUMMY_PASSWORD_HASH = _PASSWORD_HASHER.hash("steamcam-dummy-password-placeholder")


def hash_password(password: str) -> str:
    return _PASSWORD_HASHER.hash(password)


def verify_password(password: str, stored_hash: str) -> bool:
    if stored_hash.startswith("$argon2"):
        try:
            return _PASSWORD_HASHER.verify(stored_hash, password)
        except VerifyMismatchError:
            return False
    try:
        iterations, salt_hex, digest_hex = stored_hash.split("$", 2)
        digest = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), int(iterations)
        )
        return hmac.compare_digest(digest.hex(), digest_hex)
    except (ValueError, TypeError):
        return False


def verify_password_constant_time(password: str, stored_hash: str | None) -> bool:
    if not stored_hash:
        verify_password(password, _DUMMY_PASSWORD_HASH)
        return False
    return verify_password(password, stored_hash)


def create_access_token(member_id: int, token_version: int = 0) -> str:
    payload = json.dumps(
        {
            "sub": int(member_id),
            "ver": int(token_version),
            "exp": int(time.time()) + _TOKEN_LIFETIME,
        },
        separators=(",", ":"),
    ).encode("utf-8")
    encoded = base64.urlsafe_b64encode(payload).rstrip(b"=")
    signature = hmac.new(_TOKEN_SECRET.encode("utf-8"), encoded, hashlib.sha256).digest()
    return (
        f"{encoded.decode('ascii')}."
        f"{base64.urlsafe_b64encode(signature).rstrip(b'=').decode('ascii')}"
    )


def decode_access_token(token: str) -> dict[str, int] | None:
    try:
        encoded, signature = token.split(".", 1)
        expected = hmac.new(
            _TOKEN_SECRET.encode("utf-8"), encoded.encode("ascii"), hashlib.sha256
        ).digest()
        supplied = base64.urlsafe_b64decode(signature + "=" * (-len(signature) % 4))
        if not hmac.compare_digest(expected, supplied):
            return None
        payload = base64.urlsafe_b64decode(encoded + "=" * (-len(encoded) % 4))
        claims = json.loads(payload)
        exp = int(claims["exp"])
        if exp <= int(time.time()):
            return None
        return {
            "sub": int(claims["sub"]),
            "ver": int(claims.get("ver", 0)),
            "exp": exp,
        }
    except (ValueError, KeyError, TypeError, json.JSONDecodeError):
        return None


def read_access_token(token: str) -> int | None:
    claims = decode_access_token(token)
    return claims["sub"] if claims else None


def generate_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def _should_use_secure_cookie(request: Request | None = None) -> bool:
    if _IS_PRODUCTION:
        return True
    if request is not None:
        if request.url.scheme == "https":
            return True
        if request.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower() == "https":
            return True
    return False


def set_auth_cookies(
    response: Response,
    access_token: str,
    csrf_token: str,
    request: Request | None = None,
) -> None:
    secure = _should_use_secure_cookie(request)
    response.set_cookie(
        key=TOKEN_COOKIE_NAME,
        value=access_token,
        max_age=_TOKEN_LIFETIME,
        httponly=True,
        secure=secure,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        max_age=_TOKEN_LIFETIME,
        httponly=False,
        secure=secure,
        samesite="lax",
        path="/",
    )


def clear_auth_cookies(response: Response, request: Request | None = None) -> None:
    secure = _should_use_secure_cookie(request)
    response.delete_cookie(
        key=TOKEN_COOKIE_NAME,
        httponly=True,
        secure=secure,
        samesite="lax",
        path="/",
    )
    response.delete_cookie(
        key=CSRF_COOKIE_NAME,
        httponly=False,
        secure=secure,
        samesite="lax",
        path="/",
    )
