import csv
import io
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, or_, select, update
from sqlalchemy.exc import IntegrityError

from ..dependencies import (
    AdminMember,
    CurrentMember,
    DbSession,
    OptionalMember,
    require_admin,
)
from ..model import Event, EventRegistration, Member
from ..schema import EventCreate, EventRead, EventUpdate
from ..services import (
    add_notification,
    ensure_event_capacity,
    local_datetime,
    reject_blank_fields,
    reject_null_fields,
)

router = APIRouter(prefix="/api/events", tags=["events"])


@router.get("", response_model=list[EventRead])
def list_events(
    db: DbSession,
    member: OptionalMember = None,
    q: str | None = Query(default=None, max_length=100),
    category: str | None = Query(default=None, max_length=50),
    status_filter: str = Query(
        default="all", alias="status", pattern="^(all|upcoming|past)$"
    ),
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
            or_(
                Event.title.ilike(search),
                Event.description.ilike(search),
                Event.location.ilike(search),
            )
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
        EventRead.model_validate(event).model_copy(
            update={"is_registered": event.id in registered_ids}
        )
        for event in events
    ]


@router.post("", response_model=EventRead, status_code=status.HTTP_201_CREATED)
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
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Sự kiện phải bắt đầu trong tương lai.",
        )
    if ends_at and ends_at <= starts_at:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Thời gian kết thúc phải sau thời gian bắt đầu.",
        )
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


@router.patch(
    "/{event_id}",
    response_model=EventRead,
    dependencies=[Depends(require_admin)],
)
def update_event(event_id: int, payload: EventUpdate, db: DbSession):
    reject_null_fields(
        payload,
        {"title", "description", "category", "starts_at", "location", "capacity"},
    )
    event = db.get(Event, event_id)
    if not event:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy sự kiện.",
        )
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
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Thời gian kết thúc phải sau thời gian bắt đầu.",
        )
    for field, value in values.items():
        setattr(event, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    db.refresh(event)
    return event


@router.delete(
    "/{event_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
def delete_event(event_id: int, db: DbSession):
    event = db.get(Event, event_id)
    if not event:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy sự kiện.",
        )
    db.delete(event)
    db.commit()


@router.post("/{event_id}/registrations", response_model=EventRead)
def register_for_event(event_id: int, member: CurrentMember, db: DbSession):
    event = db.get(Event, event_id)
    if not event:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy sự kiện.",
        )
    if event.starts_at < datetime.now():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Sự kiện đã kết thúc.",
        )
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
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Sự kiện đã đủ số lượng tham gia.",
            )
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bạn đã đăng ký sự kiện này.",
        ) from error
    db.refresh(event)
    return EventRead.model_validate(event).model_copy(update={"is_registered": True})


@router.delete("/{event_id}/registrations", response_model=EventRead)
def cancel_event_registration(event_id: int, member: CurrentMember, db: DbSession):
    event = db.get(Event, event_id)
    if not event:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy sự kiện.",
        )
    deleted = db.execute(
        delete(EventRegistration).where(
            EventRegistration.event_id == event_id,
            EventRegistration.member_id == member.id,
        )
    )
    if deleted.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Bạn chưa đăng ký sự kiện này.",
        )
    db.execute(
        update(Event)
        .where(Event.id == event_id, Event.attendee_count > 0)
        .values(attendee_count=Event.attendee_count - 1)
    )
    db.commit()
    db.refresh(event)
    return event


@router.get(
    "/{event_id}/registrations/export",
    dependencies=[Depends(require_admin)],
)
def export_event_registrations(
    event_id: int,
    db: DbSession,
):
    event = db.get(Event, event_id)
    if not event:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy sự kiện.",
        )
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
