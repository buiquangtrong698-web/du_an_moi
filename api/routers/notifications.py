from datetime import datetime

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from ..dependencies import CurrentMember, DbSession
from ..model import Notification, NotificationRead as NotificationReadModel
from ..schema import NotificationRead, NotificationUpdate

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


@router.get("", response_model=list[NotificationRead])
def list_notifications(
    member: CurrentMember,
    db: DbSession,
    unread_only: bool = False,
):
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


@router.post("/read-all")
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


@router.get("/unread-count")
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


@router.patch("/{notification_id}", response_model=NotificationRead)
def update_notification(
    notification_id: int,
    payload: NotificationUpdate,
    member: CurrentMember,
    db: DbSession,
):
    notification = db.get(Notification, notification_id)
    if not notification or notification.recipient_id != member.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy thông báo.",
        )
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
