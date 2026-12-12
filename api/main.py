import os
import tempfile
from datetime import datetime
from pathlib import Path

import csv
import io
import uuid
from fastapi import Depends, FastAPI, File, HTTPException, Query, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError

if __package__:
    from .database import lifespan
    from .dependencies import (
        AdminMember,
        CurrentMember,
        DbSession,
        LeaderMember,
        get_current_member,
        get_optional_member,
        require_admin,
    )
    from .model import (
        ActivityLog,
        Event,
        EventRegistration,
        Member,
        Notification,
        NotificationRead as NotificationReadModel,
        Rule,
        UploadedFile,
    )
    from .schema import (
        EventCreate,
        EventRead,
        EventUpdate,
        AdminMemberUpdate,
        LoginRequest,
        MemberCreate,
        MemberPositionUpdate,
        MemberRead,
        MemberSummaryRead,
        MemberUpdate,
        NotificationRead,
        NotificationUpdate,
        RuleCreate,
        RuleRead,
        RuleUpdate,
    )
    from .security import create_access_token, hash_password, verify_password
    from .services import (
        add_notification,
        ensure_event_capacity,
        local_datetime,
        reject_blank_fields,
        reject_null_fields,
    )
else:
    from database import lifespan
    from dependencies import (
        AdminMember,
        CurrentMember,
        DbSession,
        LeaderMember,
        get_current_member,
        get_optional_member,
        require_admin,
    )
    from model import (
        ActivityLog,
        Event,
        EventRegistration,
        Member,
        Notification,
        NotificationRead as NotificationReadModel,
        Rule,
        UploadedFile,
    )
    from schema import (
        EventCreate,
        EventRead,
        EventUpdate,
        AdminMemberUpdate,
        LoginRequest,
        MemberCreate,
        MemberPositionUpdate,
        MemberRead,
        MemberSummaryRead,
        MemberUpdate,
        NotificationRead,
        NotificationUpdate,
        RuleCreate,
        RuleRead,
        RuleUpdate,
    )
    from security import create_access_token, hash_password, verify_password
    from services import (
        add_notification,
        ensure_event_capacity,
        local_datetime,
        reject_blank_fields,
        reject_null_fields,
    )


def _get_cors_origins() -> list[str]:
    origins = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5500,http://127.0.0.1:5500",
        ).split(",")
        if origin.strip()
    ]
    vercel_url = os.getenv("VERCEL_URL", "").strip()
    if vercel_url:
        origin = vercel_url if vercel_url.startswith("http") else f"https://{vercel_url}"
        if origin not in origins:
            origins.append(origin)
    return origins


app = FastAPI(title="steamCam API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_get_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

ROOT = Path(__file__).resolve().parents[1]
for directory in ("css", "html", "img", "js"):
    static_dir = ROOT / directory
    if static_dir.is_dir():
        app.mount(f"/{directory}", StaticFiles(directory=static_dir), name=directory)

_upload_dir_env = os.getenv("UPLOAD_DIR", "").strip()
if _upload_dir_env:
    UPLOAD_DIR = Path(_upload_dir_env)
elif os.getenv("VERCEL"):
    UPLOAD_DIR = Path(tempfile.gettempdir()) / "uploads"
else:
    UPLOAD_DIR = ROOT / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")


@app.get("/api/health")
def health_check():
    return {"status": "ok"}


@app.get("/api/admin/stats")
def admin_stats(admin: AdminMember, db: DbSession):
    return {
        "accounts": db.scalar(select(func.count()).select_from(Member)) or 0,
        "members": db.scalar(
            select(func.count()).select_from(Member).where(Member.is_active.is_(True))
        )
        or 0,
        "events": db.scalar(select(func.count()).select_from(Event)) or 0,
        "notifications": db.scalar(select(func.count()).select_from(Notification))
        or 0,
        "registrations": db.scalar(
            select(func.count()).select_from(EventRegistration)
        )
        or 0,
    }


@app.post("/api/upload/avatar")
def upload_avatar(
    member: CurrentMember,
    db: DbSession,
    file: UploadFile = File(...),
):
    allowed_types = {"image/jpeg", "image/png", "image/webp", "image/gif"}
    if file.content_type not in allowed_types:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Chỉ hỗ trợ ảnh JPEG, PNG, WebP hoặc GIF.",
        )
    content = file.file.read(1572865)
    if len(content) > 1572864:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Ảnh đại diện tối đa 1,5 MB.",
        )
    extension = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "image/gif": ".gif",
    }[file.content_type]
    stored_name = f"{uuid.uuid4().hex}{extension}"
    destination = UPLOAD_DIR / stored_name
    destination.write_bytes(content)
    upload = UploadedFile(
        member_id=member.id,
        original_name=file.filename or "avatar",
        stored_name=stored_name,
        mime_type=file.content_type,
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


@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register(payload: MemberCreate, db: DbSession):
    full_name = payload.full_name.strip()
    nickname = payload.nickname.strip()
    if not full_name or not nickname:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Họ tên và biệt danh không được để trống.",
        )
    member = Member(
        username=payload.username,
        email=str(payload.email).lower() if payload.email else None,
        full_name=full_name,
        nickname=nickname,
        avatar_url=payload.avatar_url,
        introduction=(payload.introduction or "").strip() or None,
        role="user",
        position="Thành viên",
        password_hash=hash_password(payload.password),
    )
    db.add(member)
    try:
        db.flush()
        add_notification(
            db, "member", "Thành viên mới", f"{member.full_name} vừa tham gia cộng đồng steamCam."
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
    return {
        "access_token": create_access_token(member.id),
        "token_type": "bearer",
        "member": MemberRead.model_validate(member),
    }


@app.post("/api/auth/login")
def login(payload: LoginRequest, db: DbSession):
    if not payload.username and not payload.email:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Vui lòng nhập tên đăng nhập hoặc email.",
        )
    if payload.email:
        query = select(Member).where(Member.email == str(payload.email).lower())
    else:
        query = select(Member).where(Member.username == payload.username)
    member = db.scalar(query)
    if not member or not member.is_active or not verify_password(
        payload.password, member.password_hash
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Tên đăng nhập hoặc mật khẩu không chính xác.",
        )
    return {
        "access_token": create_access_token(member.id),
        "token_type": "bearer",
        "member": MemberRead.model_validate(member),
    }


@app.get("/api/auth/me", response_model=MemberRead)
def read_my_account(member: CurrentMember):
    return member


@app.patch("/api/auth/me", response_model=MemberRead)
def update_my_account(payload: MemberUpdate, member: CurrentMember, db: DbSession):
    reject_null_fields(payload, {"full_name", "nickname"})
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(member, field, value.strip() if isinstance(value, str) else value)
    if not member.full_name.strip() or (
        member.nickname is not None and not member.nickname.strip()
    ):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Họ tên và biệt danh không được để trống.")
    db.commit()
    db.refresh(member)
    return member


@app.post("/api/auth/logout", dependencies=[Depends(get_current_member)])
def logout():
    return {"message": "Đã đăng xuất. Hãy xóa access token ở ứng dụng."}


@app.get("/api/members", response_model=list[MemberSummaryRead])
def list_members(
    db: DbSession,
    q: str | None = Query(default=None, max_length=100),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=200),
):
    query = select(Member).where(Member.is_active.is_(True)).order_by(Member.created_at.desc())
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


@app.get("/api/members/featured", response_model=list[MemberSummaryRead])
def list_featured_members(db: DbSession):
    query = (
        select(Member)
        .where(Member.is_active.is_(True), Member.is_featured.is_(True))
        .order_by(Member.created_at.desc(), Member.id.desc())
        .limit(5)
    )
    return db.scalars(query).all()


@app.get(
    "/api/admin/members",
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


@app.patch(
    "/api/leader/members/{member_id}/position",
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


@app.patch("/api/admin/members/{member_id}", response_model=MemberRead)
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
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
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
        featured_count = db.scalar(
            select(func.count())
            .select_from(Member)
            .where(Member.is_active.is_(True), Member.is_featured.is_(True))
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
        active_admin_count = db.scalar(
            select(func.count())
            .select_from(Member)
            .where(Member.role == "admin", Member.is_active.is_(True))
        )
        if active_admin_count <= 1:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Phải luôn có ít nhất một admin đang hoạt động.",
            )

    for field, value in values.items():
        setattr(member, field, value)
    db.commit()
    db.refresh(member)
    return member


@app.get("/api/rules", response_model=list[RuleRead])
def list_rules(db: DbSession):
    return db.scalars(select(Rule).order_by(Rule.position, Rule.id)).all()


@app.post("/api/rules", response_model=RuleRead, status_code=status.HTTP_201_CREATED)
def create_rule(payload: RuleCreate, member: AdminMember, db: DbSession):
    reject_blank_fields({"title": payload.title, "content": payload.content})
    rule = Rule(
        title=payload.title.strip(),
        content=payload.content.strip(),
        position=payload.position,
        created_by=member.id,
    )
    db.add(rule)
    add_notification(db, "rule", "Quy định mới", f"{rule.title}: {rule.content}")
    db.commit()
    db.refresh(rule)
    return rule


@app.patch(
    "/api/rules/{rule_id}",
    response_model=RuleRead,
    dependencies=[Depends(require_admin)],
)
def update_rule(rule_id: int, payload: RuleUpdate, db: DbSession):
    reject_null_fields(payload, {"title", "content", "position"})
    rule = db.get(Rule, rule_id)
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy quy định.")
    values = payload.model_dump(exclude_unset=True)
    reject_blank_fields(values)
    for field, value in values.items():
        setattr(rule, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    db.refresh(rule)
    return rule


@app.delete(
    "/api/rules/{rule_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
def delete_rule(rule_id: int, db: DbSession):
    rule = db.get(Rule, rule_id)
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy quy định.")
    db.delete(rule)
    db.commit()


@app.get("/api/events", response_model=list[EventRead])
def list_events(
    db: DbSession,
    member: Member | None = Depends(get_optional_member),
    q: str | None = Query(default=None, max_length=100),
    category: str | None = Query(default=None, max_length=50),
    status_filter: str = Query(default="all", alias="status", pattern="^(all|upcoming|past)$"),
):
    query = select(Event).order_by(Event.starts_at)
    now = datetime.now()
    if status_filter == "upcoming":
        query = query.where(Event.starts_at >= now)
    elif status_filter == "past":
        query = query.where(Event.starts_at < now)
    if category:
        query = query.where(Event.category == category)
    if q and q.strip():
        search = f"%{q.strip()}%"
        query = query.where(
            or_(Event.title.ilike(search), Event.description.ilike(search), Event.location.ilike(search))
        )
    events = db.scalars(query).all()
    registered_ids: set[int] = set()
    if member and events:
        registered_ids = set(
            db.scalars(
                select(EventRegistration.event_id).where(
                    EventRegistration.member_id == member.id,
                    EventRegistration.event_id.in_([event.id for event in events]),
                )
            ).all()
        )
    return [
        EventRead.model_validate(event).model_copy(update={"is_registered": event.id in registered_ids})
        for event in events
    ]


@app.post("/api/events", response_model=EventRead, status_code=status.HTTP_201_CREATED)
def create_event(payload: EventCreate, member: AdminMember, db: DbSession):
    reject_blank_fields(
        {
            "title": payload.title,
            "description": payload.description,
            "category": payload.category,
            "location": payload.location,
        }
    )
    starts_at = local_datetime(payload.starts_at)
    ends_at = local_datetime(payload.ends_at) if payload.ends_at else None
    if starts_at <= datetime.now():
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Sự kiện phải bắt đầu trong tương lai.")
    if ends_at and ends_at <= starts_at:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Thời gian kết thúc phải sau thời gian bắt đầu.")
    values = payload.model_dump()
    values.update(starts_at=starts_at, ends_at=ends_at)
    event = Event(**values, created_by=member.id)
    db.add(event)
    add_notification(
        db,
        "event",
        "Sự kiện mới",
        f'"{event.title}" ({event.category}) vừa được tạo.',
    )
    db.commit()
    db.refresh(event)
    return event


@app.patch(
    "/api/events/{event_id}",
    response_model=EventRead,
    dependencies=[Depends(require_admin)],
)
def update_event(event_id: int, payload: EventUpdate, db: DbSession):
    reject_null_fields(payload, {"title", "description", "category", "starts_at", "location", "capacity"})
    event = db.get(Event, event_id)
    if not event:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy sự kiện.")
    values = payload.model_dump(exclude_unset=True)
    reject_blank_fields(values)
    if "capacity" in values:
        ensure_event_capacity(event, values["capacity"])
    if values.get("starts_at") is not None:
        values["starts_at"] = local_datetime(values["starts_at"])
    if values.get("ends_at") is not None:
        values["ends_at"] = local_datetime(values["ends_at"])
    new_start = values.get("starts_at", event.starts_at)
    new_end = values.get("ends_at", event.ends_at)
    if new_end and new_end <= new_start:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Thời gian kết thúc phải sau thời gian bắt đầu.")
    for field, value in values.items():
        setattr(event, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    db.refresh(event)
    return event


@app.delete(
    "/api/events/{event_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
def delete_event(event_id: int, db: DbSession):
    event = db.get(Event, event_id)
    if not event:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy sự kiện.")
    db.delete(event)
    db.commit()


@app.post("/api/events/{event_id}/registrations", response_model=EventRead)
def register_for_event(event_id: int, member: CurrentMember, db: DbSession):
    event = db.get(Event, event_id)
    if not event:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy sự kiện.")
    if event.starts_at < datetime.now():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Sự kiện đã kết thúc.")
    if db.scalar(
        select(EventRegistration.id).where(
            EventRegistration.event_id == event_id,
            EventRegistration.member_id == member.id,
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bạn đã đăng ký sự kiện này.",
        )
    registration = EventRegistration(event_id=event_id, member_id=member.id)
    db.add(registration)
    try:
        result = db.execute(
            update(Event)
            .where(Event.id == event_id, Event.attendee_count < Event.capacity)
            .values(attendee_count=Event.attendee_count + 1)
        )
        if result.rowcount != 1:
            db.rollback()
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Sự kiện đã đủ số lượng tham gia.")
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Bạn đã đăng ký sự kiện này.") from error
    db.refresh(event)
    return EventRead.model_validate(event).model_copy(update={"is_registered": True})


@app.delete("/api/events/{event_id}/registrations", response_model=EventRead)
def cancel_event_registration(event_id: int, member: CurrentMember, db: DbSession):
    event = db.get(Event, event_id)
    if not event:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy sự kiện.")
    registration = db.scalar(
        select(EventRegistration).where(
            EventRegistration.event_id == event_id,
            EventRegistration.member_id == member.id,
        )
    )
    if not registration:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bạn chưa đăng ký sự kiện này.")
    db.delete(registration)
    event.attendee_count = max(0, event.attendee_count - 1)
    db.commit()
    db.refresh(event)
    return event


@app.get("/api/events/{event_id}/registrations/export")
def export_event_registrations(
    event_id: int,
    admin: AdminMember,
    db: DbSession,
):
    event = db.get(Event, event_id)
    if not event:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy sự kiện.")
    rows = db.execute(
        select(Member, EventRegistration.created_at)
        .join(EventRegistration, EventRegistration.member_id == Member.id)
        .where(EventRegistration.event_id == event_id)
        .order_by(Member.full_name)
    ).all()
    output = io.StringIO()
    output.write("\ufeff")
    writer = csv.writer(output)
    writer.writerow(["Họ tên", "Biệt danh", "Tên đăng nhập", "Email", "Ngày đăng ký"])
    for member, registered_at in rows:
        writer.writerow(
            [
                member.full_name,
                member.nickname or "",
                member.username,
                member.email or "",
                registered_at.isoformat() if registered_at else "",
            ]
        )
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="event-{event_id}-registrations.csv"'
        },
    )


@app.get("/api/notifications", response_model=list[NotificationRead])
def list_notifications(member: CurrentMember, db: DbSession, unread_only: bool = False):
    query = select(Notification).where(Notification.recipient_id == member.id)
    notifications = db.scalars(
        query.order_by(Notification.created_at.desc(), Notification.id.desc())
    ).all()
    if not notifications:
        return []
    notification_ids = [n.id for n in notifications]
    read_ids = set(
        db.scalars(
            select(NotificationReadModel.notification_id).where(
                NotificationReadModel.member_id == member.id,
                NotificationReadModel.notification_id.in_(notification_ids),
                NotificationReadModel.is_read.is_(True),
            )
        ).all()
    )
    results = []
    for notification in notifications:
        is_read = notification.id in read_ids
        if unread_only and is_read:
            continue
        result = NotificationRead.model_validate(notification)
        results.append(result.model_copy(update={"is_read": is_read}))
    return results


@app.patch("/api/notifications/{notification_id}", response_model=NotificationRead)
def update_notification(
    notification_id: int,
    payload: NotificationUpdate,
    member: CurrentMember,
    db: DbSession,
):
    notification = db.get(Notification, notification_id)
    if not notification or notification.recipient_id != member.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy thông báo.")
    read = db.scalar(
        select(NotificationReadModel).where(
            NotificationReadModel.notification_id == notification.id,
            NotificationReadModel.member_id == member.id,
        )
    )
    if not read:
        read = NotificationReadModel(
            notification_id=notification.id,
            member_id=member.id,
            is_read=payload.is_read,
            read_at=datetime.now() if payload.is_read else None,
        )
        db.add(read)
    else:
        read.is_read = payload.is_read
        read.read_at = datetime.now() if payload.is_read else None
    notification.is_read = payload.is_read
    db.commit()
    db.refresh(notification)
    return notification


@app.post("/api/notifications/read-all")
def mark_notifications_read(member: CurrentMember, db: DbSession):
    notifications = db.scalars(
        select(Notification).where(Notification.recipient_id == member.id)
    ).all()
    if notifications:
        notification_ids = [n.id for n in notifications]
        existing_reads = {
            read.notification_id: read
            for read in db.scalars(
                select(NotificationReadModel).where(
                    NotificationReadModel.member_id == member.id,
                    NotificationReadModel.notification_id.in_(notification_ids),
                )
            ).all()
        }
        now = datetime.now()
        for notification in notifications:
            read = existing_reads.get(notification.id)
            if not read:
                db.add(
                    NotificationReadModel(
                        notification_id=notification.id,
                        member_id=member.id,
                        is_read=True,
                        read_at=now,
                    )
                )
            elif not read.is_read:
                read.is_read = True
                read.read_at = now
            notification.is_read = True
        db.commit()
    return {"message": "Đã đánh dấu tất cả thông báo là đã đọc."}


@app.get("/api/notifications/unread-count")
def unread_notification_count(member: CurrentMember, db: DbSession):
    total = (
        db.scalar(
            select(func.count())
            .select_from(Notification)
            .where(Notification.recipient_id == member.id)
        )
        or 0
    )
    if total == 0:
        return {"unread": 0}
    read_count = (
        db.scalar(
            select(func.count())
            .select_from(NotificationReadModel)
            .join(Notification, Notification.id == NotificationReadModel.notification_id)
            .where(
                Notification.recipient_id == member.id,
                NotificationReadModel.member_id == member.id,
                NotificationReadModel.is_read.is_(True),
            )
        )
        or 0
    )
    return {"unread": max(0, total - read_count)}


@app.get("/", include_in_schema=False)
def serve_index():
    return RedirectResponse(url="/html/dang_nhap.html")
