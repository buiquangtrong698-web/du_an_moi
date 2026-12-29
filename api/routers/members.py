import uuid

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import func, or_, select

from ..dependencies import (
    AdminMember,
    CurrentMember,
    DbSession,
    LeaderMember,
    require_admin,
)
from ..model import ActivityLog, Event, EventRegistration, Member, Notification, UploadedFile
from ..schema import (
    AdminMemberUpdate,
    MemberPositionUpdate,
    MemberRead,
    MemberSummaryRead,
)
from ..services import (
    MAX_AVATAR_BYTES,
    get_upload_dir,
    reject_null_fields,
    validate_image_bytes,
)

router = APIRouter(prefix="/api", tags=["members"])


@router.get("/admin/stats", dependencies=[Depends(require_admin)])
def admin_stats(db: DbSession):
    return {
        "accounts": db.scalar(select(func.count()).select_from(Member)) or 0,
        "members": db.scalar(
            select(func.count()).select_from(Member).where(Member.is_active.is_(True))
        )
        or 0,
        "events": db.scalar(select(func.count()).select_from(Event)) or 0,
        "notifications": db.scalar(select(func.count()).select_from(Notification)) or 0,
        "registrations": db.scalar(
            select(func.count()).select_from(EventRegistration)
        )
        or 0,
    }


@router.post("/upload/avatar")
def upload_avatar(
    member: CurrentMember,
    db: DbSession,
    file: UploadFile = File(...),
):
    content = file.file.read(MAX_AVATAR_BYTES + 1)
    detected_mime, extension = validate_image_bytes(content)

    upload_dir = get_upload_dir()
    stored_name = f"{uuid.uuid4().hex}{extension}"
    destination = upload_dir / stored_name
    destination.write_bytes(content)

    upload = UploadedFile(
        member_id=member.id,
        original_name=(file.filename or "avatar")[:255],
        stored_name=stored_name,
        mime_type=detected_mime,
        size_bytes=len(content),
        storage_path=str(destination),
    )
    db.add(upload)
    member.avatar_url = f"/uploads/{stored_name}"
    db.add(
        ActivityLog(
            member_id=member.id,
            action="avatar_updated",
            entity_type="member",
            entity_id=member.id,
        )
    )
    db.commit()
    db.refresh(member)
    return {"url": member.avatar_url, "filename": stored_name}


@router.get("/members", response_model=list[MemberSummaryRead])
def list_members(
    db: DbSession,
    q: str | None = Query(default=None, max_length=100),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=200),
):
    query = (
        select(Member)
        .where(Member.is_active.is_(True))
        .order_by(Member.created_at.desc())
    )
    if q and q.strip():
        search = f"%{q.strip()}%"
        query = query.where(
            or_(
                Member.full_name.ilike(search),
                Member.nickname.ilike(search),
                Member.username.ilike(search),
            )
        )
    return db.scalars(query.offset(skip).limit(limit)).all()


@router.get("/members/featured", response_model=list[MemberSummaryRead])
def list_featured_members(db: DbSession):
    query = (
        select(Member)
        .where(Member.is_active.is_(True), Member.is_featured.is_(True))
        .order_by(Member.created_at.desc(), Member.id.desc())
        .limit(5)
    )
    return db.scalars(query).all()


@router.get(
    "/admin/members",
    response_model=list[MemberRead],
    dependencies=[Depends(require_admin)],
)
def list_all_members(
    db: DbSession,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=200),
):
    query = select(Member).order_by(Member.created_at.desc())
    return db.scalars(query.offset(skip).limit(limit)).all()


@router.patch(
    "/leader/members/{member_id}/position",
    response_model=MemberRead,
)
def update_member_position(
    member_id: int,
    payload: MemberPositionUpdate,
    leader: LeaderMember,
    db: DbSession,
):
    member = db.get(Member, member_id)
    if not member or not member.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy thành viên đang hoạt động.",
        )

    if payload.position == "Trưởng nhóm":
        existing_leader = db.scalar(
            select(Member.id).where(
                Member.position == "Trưởng nhóm",
                Member.id != member.id,
            )
        )
        if existing_leader:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Nhóm chỉ có thể có một trưởng nhóm.",
            )

    member.position = payload.position
    db.commit()
    db.refresh(member)
    return member


@router.patch("/admin/members/{member_id}", response_model=MemberRead)
def update_member_access(
    member_id: int,
    payload: AdminMemberUpdate,
    admin: AdminMember,
    db: DbSession,
):
    reject_null_fields(payload, {"role", "position", "is_active", "is_featured"})
    values = payload.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Cần cung cấp quyền, chức vụ hoặc trạng thái tài khoản.",
        )

    if "position" in values:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ trưởng nhóm mới được thay đổi chức vụ thành viên.",
        )

    member = db.get(Member, member_id)
    if not member:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy tài khoản thành viên.",
        )

    new_role = values.get("role", member.role)
    new_is_active = values.get("is_active", member.is_active)
    new_is_featured = values.get("is_featured", member.is_featured)
    if not new_is_active and member.is_featured and "is_featured" not in values:
        values["is_featured"] = False
        new_is_featured = False
    if new_is_featured and not new_is_active:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Chỉ thành viên đang hoạt động mới được chọn nổi bật.",
        )
    if new_is_featured and not member.is_featured:
        featured_count = (
            db.scalar(
                select(func.count())
                .select_from(Member)
                .where(Member.is_active.is_(True), Member.is_featured.is_(True))
            )
            or 0
        )
        if featured_count >= 5:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Danh sách chỉ có thể có tối đa 5 thành viên nổi bật.",
            )
    removes_active_admin = (
        member.role == "admin"
        and member.is_active
        and (new_role != "admin" or not new_is_active)
    )
    if removes_active_admin:
        if member.id == admin.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Không thể tự hạ quyền hoặc vô hiệu hóa tài khoản admin đang dùng.",
            )
        active_admin_count = (
            db.scalar(
                select(func.count())
                .select_from(Member)
                .where(Member.role == "admin", Member.is_active.is_(True))
            )
            or 0
        )
        if active_admin_count <= 1:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Phải luôn có ít nhất một admin đang hoạt động.",
            )

    should_revoke_sessions = (member.is_active and not new_is_active) or (
        member.role == "admin" and new_role != "admin"
    )
    for field, value in values.items():
        setattr(member, field, value)
    if should_revoke_sessions:
        member.token_version = int(member.token_version or 0) + 1
        member.is_logged_in = False
        member.session_expires_at = None

    db.commit()
    db.refresh(member)
    return member
