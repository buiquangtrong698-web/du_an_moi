from datetime import datetime, timedelta

from fastapi import APIRouter, HTTPException, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from ..dependencies import CurrentMember, DbSession
from ..model import ActivityLog, Member
from ..schema import (
    LoginRequest,
    MemberCreate,
    MemberRead,
    MemberUpdate,
    PasswordChangeRequest,
)
from ..security import (
    TOKEN_LIFETIME,
    clear_auth_cookies,
    create_access_token,
    generate_csrf_token,
    hash_password,
    set_auth_cookies,
    verify_password,
    verify_password_constant_time,
)
from ..services import (
    add_notification,
    clear_failed_logins,
    enforce_login_rate_limit,
    get_client_ip,
    record_failed_login,
    reject_null_fields,
    validate_avatar_url,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(
    payload: MemberCreate,
    request: Request,
    response: Response,
    db: DbSession,
):
    full_name = payload.full_name.strip()
    nickname = payload.nickname.strip()
    if not full_name or not nickname:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Họ tên và biệt danh không được để trống.",
        )
    avatar_url = validate_avatar_url(payload.avatar_url)
    member = Member(
        username=payload.username.strip(),
        email=str(payload.email).lower() if payload.email else None,
        full_name=full_name,
        nickname=nickname,
        avatar_url=avatar_url,
        introduction=(payload.introduction or "").strip() or None,
        role="user",
        position="Thành viên",
        token_version=0,
        is_logged_in=True,
        session_expires_at=datetime.now() + timedelta(seconds=TOKEN_LIFETIME),
        password_hash=hash_password(payload.password),
    )
    db.add(member)
    try:
        db.flush()
        add_notification(
            db,
            "member",
            "Thành viên mới",
            f"{member.full_name} vừa tham gia nhóm Hội Bé Cam trên steamCam.",
        )
        db.commit()
        db.refresh(member)
    except IntegrityError as error:
        db.rollback()
        if payload.email:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email hoặc tên đăng nhập đã được sử dụng.",
            ) from error
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Tên đăng nhập đã được sử dụng.",
        ) from error

    access_token = create_access_token(member.id, member.token_version)
    csrf_token = generate_csrf_token()
    set_auth_cookies(response, access_token, csrf_token, request)
    return {
        "access_token": access_token,
        "csrf_token": csrf_token,
        "token_type": "bearer",
        "member": MemberRead.model_validate(member),
    }


@router.post("/login")
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: DbSession,
):
    username = (payload.username or "").strip()
    email = str(payload.email).strip().lower() if payload.email else ""
    if not username and not email:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Vui lòng nhập tên đăng nhập hoặc email.",
        )

    identifier = email if email else username.lower()
    client_ip = get_client_ip(request)
    enforce_login_rate_limit(db, identifier, client_ip)

    if email:
        query = select(Member).where(func.lower(Member.email) == email)
    else:
        query = select(Member).where(Member.username == username)
    member = db.scalar(query)

    password_valid = verify_password_constant_time(
        payload.password, member.password_hash if member else None
    )
    if not member or not member.is_active or not password_valid:
        record_failed_login(db, identifier, client_ip)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Tên đăng nhập hoặc mật khẩu không chính xác.",
        )

    clear_failed_logins(db, identifier)
    member.is_logged_in = True
    member.session_expires_at = datetime.now() + timedelta(seconds=TOKEN_LIFETIME)
    db.commit()
    db.refresh(member)

    access_token = create_access_token(member.id, member.token_version)
    csrf_token = generate_csrf_token()
    set_auth_cookies(response, access_token, csrf_token, request)
    return {
        "access_token": access_token,
        "csrf_token": csrf_token,
        "token_type": "bearer",
        "member": MemberRead.model_validate(member),
    }


@router.get("/me", response_model=MemberRead)
def read_my_account(member: CurrentMember, db: DbSession):
    if not member.is_online:
        member.is_logged_in = True
        member.session_expires_at = datetime.now() + timedelta(seconds=TOKEN_LIFETIME)
        db.commit()
        db.refresh(member)
    return member


@router.patch("/me", response_model=MemberRead)
def update_my_account(payload: MemberUpdate, member: CurrentMember, db: DbSession):
    reject_null_fields(payload, {"full_name", "nickname"})
    updates = payload.model_dump(exclude_unset=True)
    if "avatar_url" in updates:
        updates["avatar_url"] = validate_avatar_url(updates["avatar_url"])
    for field, value in updates.items():
        setattr(member, field, value.strip() if isinstance(value, str) else value)
    if not member.full_name.strip() or (
        member.nickname is not None and not member.nickname.strip()
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Họ tên và biệt danh không được để trống.",
        )
    db.commit()
    db.refresh(member)
    return member


@router.post("/change-password")
def change_password(
    payload: PasswordChangeRequest,
    member: CurrentMember,
    request: Request,
    response: Response,
    db: DbSession,
):
    if not verify_password(payload.current_password, member.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Mật khẩu hiện tại không chính xác.",
        )
    if payload.current_password == payload.new_password:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Mật khẩu mới phải khác mật khẩu hiện tại.",
        )

    member.password_hash = hash_password(payload.new_password)
    member.token_version = int(member.token_version or 0) + 1
    member.is_logged_in = True
    member.session_expires_at = datetime.now() + timedelta(seconds=TOKEN_LIFETIME)
    db.add(
        ActivityLog(
            member_id=member.id,
            action="password_changed",
            entity_type="member",
            entity_id=member.id,
        )
    )
    db.commit()
    db.refresh(member)

    access_token = create_access_token(member.id, member.token_version)
    csrf_token = generate_csrf_token()
    set_auth_cookies(response, access_token, csrf_token, request)
    return {
        "message": "Đã đổi mật khẩu thành công. Mọi phiên đăng nhập cũ đã bị thu hồi.",
        "access_token": access_token,
        "csrf_token": csrf_token,
        "token_type": "bearer",
    }


@router.post("/logout")
def logout(
    member: CurrentMember,
    request: Request,
    response: Response,
    db: DbSession,
):
    member.token_version = int(member.token_version or 0) + 1
    member.is_logged_in = False
    member.session_expires_at = None
    db.commit()
    clear_auth_cookies(response, request)
    return {"message": "Đã đăng xuất và thu hồi phiên đăng nhập."}
