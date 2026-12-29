import base64
import binascii
import io
import os
import re
import tempfile
from datetime import datetime, timedelta
from pathlib import Path

from fastapi import HTTPException, Request, status
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from .model import Event, LoginAttempt, Member, Notification

ROOT_DIR = Path(__file__).resolve().parents[1]


def get_upload_dir() -> Path:
    upload_dir_env = os.getenv("UPLOAD_DIR", "").strip()
    if upload_dir_env:
        upload_dir = Path(upload_dir_env)
    elif os.getenv("VERCEL"):
        upload_dir = Path(tempfile.gettempdir()) / "uploads"
    else:
        upload_dir = ROOT_DIR / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    return upload_dir

MAX_AVATAR_BYTES = 1_572_864
MAX_AVATAR_DIMENSION = 4096
MAX_AVATAR_PIXELS = 4096 * 4096

_FORMAT_TO_MEDIA: dict[str, tuple[str, str]] = {
    "JPEG": ("image/jpeg", ".jpg"),
    "PNG": ("image/png", ".png"),
    "WEBP": ("image/webp", ".webp"),
    "GIF": ("image/gif", ".gif"),
}

_SAFE_UPLOAD_PATH_RE = re.compile(r"^/uploads/[0-9a-f]{32}\.(jpg|png|webp|gif)$")
_SAFE_STATIC_IMG_RE = re.compile(
    r"^(?:\.\./|/)?img/[a-zA-Z0-9_.-]+\.(?:svg|png|jpg|jpeg|webp|gif)$"
)
_DATA_IMAGE_URI_RE = re.compile(
    r"^data:image/(?:jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=\s]+)$",
    re.IGNORECASE,
)


def _detect_magic_image_format(content: bytes) -> str | None:
    if content.startswith(b"\xff\xd8\xff"):
        return "JPEG"
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return "PNG"
    if content.startswith((b"GIF87a", b"GIF89a")):
        return "GIF"
    if len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        return "WEBP"
    return None


def validate_image_bytes(
    content: bytes,
    *,
    max_bytes: int = MAX_AVATAR_BYTES,
    max_size_detail: str = "Ảnh đại diện tối đa 1,5 MB.",
) -> tuple[str, str]:
    if not content:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Tệp ảnh trống hoặc không hợp lệ.",
        )
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=max_size_detail,
        )
    magic_format = _detect_magic_image_format(content)
    if not magic_format:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Nội dung tệp không phải ảnh JPEG, PNG, WebP hoặc GIF hợp lệ.",
        )
    try:
        with Image.open(io.BytesIO(content)) as img:
            detected_format = (img.format or "").upper()
            width, height = img.size
            if (
                detected_format != magic_format
                or detected_format not in _FORMAT_TO_MEDIA
                or width <= 0
                or height <= 0
            ):
                raise HTTPException(
                    status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                    detail="Định dạng nội dung ảnh không hợp lệ.",
                )
            if (
                width > MAX_AVATAR_DIMENSION
                or height > MAX_AVATAR_DIMENSION
                or width * height > MAX_AVATAR_PIXELS
            ):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Kích thước điểm ảnh quá lớn (tối đa 4096x4096).",
                )
            img.verify()

        with Image.open(io.BytesIO(content)) as decoded_img:
            decoded_img.load()
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Tệp ảnh bị lỗi hoặc giả mạo định dạng. Vui lòng chọn ảnh thật.",
        ) from exc

    return _FORMAT_TO_MEDIA[magic_format]


def validate_avatar_url(avatar_url: str | None) -> str | None:
    if avatar_url is None:
        return None
    cleaned = avatar_url.strip()
    if not cleaned:
        return None
    if _SAFE_UPLOAD_PATH_RE.match(cleaned) or _SAFE_STATIC_IMG_RE.match(cleaned):
        return cleaned
    match = _DATA_IMAGE_URI_RE.match(cleaned)
    if not match:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Ảnh đại diện không hợp lệ. Chỉ chấp nhận ảnh JPEG, PNG, WebP hoặc GIF.",
        )
    b64_payload = re.sub(r"\s+", "", match.group(1))
    try:
        raw_bytes = base64.b64decode(b64_payload, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Dữ liệu ảnh đại diện mã hóa không hợp lệ.",
        ) from exc
    mime_type, _ = validate_image_bytes(raw_bytes)
    canonical_b64 = base64.b64encode(raw_bytes).decode("ascii")
    return f"data:{mime_type};base64,{canonical_b64}"


def get_client_ip(request: Request) -> str:
    real_ip = request.headers.get("x-real-ip", "").strip()
    if real_ip:
        return real_ip[:64]
    forwarded_for = request.headers.get("x-forwarded-for", "").strip()
    if forwarded_for:
        first_ip = forwarded_for.split(",")[0].strip()
        if first_ip:
            return first_ip[:64]
    if request.client and request.client.host:
        return request.client.host[:64]
    return "unknown"


def get_login_rate_limits() -> tuple[int, int, int]:
    window_seconds = int(os.getenv("LOGIN_WINDOW_SECONDS", "900"))
    max_per_account = int(os.getenv("LOGIN_MAX_ATTEMPTS_ACCOUNT", "5"))
    max_per_ip = int(os.getenv("LOGIN_MAX_ATTEMPTS_IP", "15"))
    return window_seconds, max_per_account, max_per_ip


def enforce_login_rate_limit(db: Session, identifier: str, ip_address: str) -> None:
    window_seconds, max_per_account, max_per_ip = get_login_rate_limits()
    norm_id = identifier.strip().lower()
    cutoff = datetime.now() - timedelta(seconds=window_seconds)

    account_failures = (
        db.scalar(
            select(func.count())
            .select_from(LoginAttempt)
            .where(
                LoginAttempt.identifier == norm_id,
                LoginAttempt.attempted_at >= cutoff,
            )
        )
        or 0
    )
    ip_failures = (
        db.scalar(
            select(func.count())
            .select_from(LoginAttempt)
            .where(
                LoginAttempt.ip_address == ip_address,
                LoginAttempt.attempted_at >= cutoff,
            )
        )
        or 0
    )
    if account_failures >= max_per_account or ip_failures >= max_per_ip:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                "Quá nhiều lần đăng nhập sai liên tiếp. "
                "Vui lòng đợi ít phút trước khi thử lại."
            ),
            headers={"Retry-After": str(window_seconds)},
        )


def record_failed_login(db: Session, identifier: str, ip_address: str) -> None:
    window_seconds, _, _ = get_login_rate_limits()
    cutoff = datetime.now() - timedelta(seconds=window_seconds)
    norm_id = identifier.strip().lower()
    db.execute(delete(LoginAttempt).where(LoginAttempt.attempted_at < cutoff))
    db.add(
        LoginAttempt(
            identifier=norm_id,
            ip_address=ip_address,
            attempted_at=datetime.now(),
        )
    )
    db.commit()


def clear_failed_logins(db: Session, identifier: str) -> None:
    window_seconds, _, _ = get_login_rate_limits()
    cutoff = datetime.now() - timedelta(seconds=window_seconds)
    norm_id = identifier.strip().lower()
    db.execute(
        delete(LoginAttempt).where(
            (LoginAttempt.identifier == norm_id) | (LoginAttempt.attempted_at < cutoff)
        )
    )


def reject_null_fields(payload: BaseModel, fields: set[str]) -> None:
    null_fields = sorted(
        field
        for field in fields.intersection(payload.model_fields_set)
        if getattr(payload, field) is None
    )
    if null_fields:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Các trường sau không được để trống: {', '.join(null_fields)}.",
        )


def reject_blank_fields(values: dict[str, object]) -> None:
    if any(isinstance(value, str) and not value.strip() for value in values.values()):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Các trường văn bản không được để trống.",
        )


def local_datetime(value: datetime) -> datetime:
    return value.astimezone().replace(tzinfo=None) if value.tzinfo else value


def ensure_event_capacity(event: Event, capacity: int) -> None:
    if capacity < event.attendee_count:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Số chỗ không thể thấp hơn số người đã đăng ký.",
        )


def add_notification(db: Session, notification_type: str, title: str, message: str) -> None:
    recipients = db.scalars(select(Member.id).where(Member.is_active.is_(True))).all()
    db.add_all(
        [
            Notification(
                recipient_id=recipient_id,
                notification_type=notification_type,
                title=title,
                message=message,
            )
            for recipient_id in recipients
        ]
    )
