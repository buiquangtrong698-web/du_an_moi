import hmac
from typing import Annotated, TypeAlias

from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy.orm import Session

from .database import get_db
from .model import Member
from .security import (
    CSRF_COOKIE_NAME,
    CSRF_HEADER_NAME,
    TOKEN_COOKIE_NAME,
    decode_access_token,
)

DbSession: TypeAlias = Annotated[Session, Depends(get_db)]

_UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


def _verify_csrf_for_cookie_auth(request: Request) -> None:
    if request.method.upper() not in _UNSAFE_METHODS:
        return
    csrf_cookie = request.cookies.get(CSRF_COOKIE_NAME) or ""
    csrf_header = request.headers.get(CSRF_HEADER_NAME) or ""
    if not csrf_cookie or not csrf_header or not hmac.compare_digest(csrf_cookie, csrf_header):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Thiếu hoặc sai mã bảo vệ CSRF. Vui lòng tải lại trang và thử lại.",
        )


def _resolve_member_from_token(token: str, db: Session) -> Member | None:
    claims = decode_access_token(token)
    if not claims:
        return None
    member = db.get(Member, claims["sub"])
    if not member or not member.is_active:
        return None
    if int(member.token_version or 0) != int(claims.get("ver", 0)):
        return None
    return member


def get_optional_member(
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
    db: Session = Depends(get_db),
) -> Member | None:
    if authorization:
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() != "bearer" or not token:
            return None
        return _resolve_member_from_token(token.strip(), db)

    cookie_token = request.cookies.get(TOKEN_COOKIE_NAME)
    if not cookie_token:
        return None
    member = _resolve_member_from_token(cookie_token, db)
    if not member:
        return None
    _verify_csrf_for_cookie_auth(request)
    return member


def get_current_member(
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
    db: Session = Depends(get_db),
) -> Member:
    member = get_optional_member(request=request, authorization=authorization, db=db)
    if not member:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Vui lòng đăng nhập.",
        )
    return member


CurrentMember: TypeAlias = Annotated[Member, Depends(get_current_member)]
OptionalMember: TypeAlias = Annotated[Member | None, Depends(get_optional_member)]


def require_admin(member: CurrentMember) -> Member:
    if member.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ quản trị viên mới được thực hiện thao tác này.",
        )
    return member


def require_leader(member: CurrentMember) -> Member:
    if member.position != "Trưởng nhóm":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ trưởng nhóm mới được thay đổi chức vụ thành viên.",
        )
    return member


AdminMember: TypeAlias = Annotated[Member, Depends(require_admin)]
LeaderMember: TypeAlias = Annotated[Member, Depends(require_leader)]
