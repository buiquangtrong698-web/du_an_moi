import uuid

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import select

from ..dependencies import AdminMember, DbSession
from ..model import ActivityLog, Memory
from ..services import get_upload_dir, validate_image_bytes

router = APIRouter(prefix="/api/memories", tags=["memories"])

MAX_MEMORY_IMAGE_BYTES = 5 * 1024 * 1024
MAX_MEMORY_VIDEO_BYTES = 50 * 1024 * 1024
_CHUNK = 1024 * 1024


def _detect_video(head: bytes) -> tuple[str, str] | None:
    if len(head) >= 12 and head[4:8] == b"ftyp":
        return "video/mp4", ".mp4"
    if head[:4] == b"\x1a\x45\xdf\xa3":
        return "video/webm", ".webm"
    return None


def _serialize(item: Memory) -> dict:
    return {
        "id": item.id,
        "media_type": item.media_type,
        "title": item.title,
        "description": item.description,
        "url": f"/uploads/{item.stored_name}",
        "created_at": item.created_at.isoformat() if item.created_at else None,
    }


@router.get("")
def list_memories(
    db: DbSession,
    media_type: str | None = Query(default=None, pattern="^(image|video)$"),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=60, ge=1, le=100),
):
    query = select(Memory).order_by(Memory.created_at.desc(), Memory.id.desc())
    if media_type:
        query = query.where(Memory.media_type == media_type)
    return [_serialize(m) for m in db.scalars(query.offset(skip).limit(limit)).all()]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_memory(
    admin: AdminMember,
    db: DbSession,
    title: str = Form(..., min_length=1, max_length=150),
    description: str | None = Form(default=None, max_length=2000),
    file: UploadFile = File(...),
):
    title = title.strip()
    if not title:
        raise HTTPException(status_code=422, detail="Vui lòng nhập tiêu đề.")

    head = file.file.read(32)
    video = _detect_video(head)
    upload_dir = get_upload_dir()

    if video:
        mime, ext = video
        stored_name = f"{uuid.uuid4().hex}{ext}"
        destination = upload_dir / stored_name
        total = len(head)
        try:
            with destination.open("wb") as out:
                out.write(head)
                while True:
                    chunk = file.file.read(_CHUNK)
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > MAX_MEMORY_VIDEO_BYTES:
                        raise HTTPException(
                            status_code=413, detail="Video tối đa 50MB."
                        )
                    out.write(chunk)
        except Exception:
            destination.unlink(missing_ok=True)
            raise
        media_type, size = "video", total
    else:
        content = head + file.file.read(MAX_MEMORY_IMAGE_BYTES + 1 - len(head))
        if len(content) > MAX_MEMORY_IMAGE_BYTES:
            raise HTTPException(status_code=413, detail="Ảnh tối đa 5MB.")
        mime, ext = validate_image_bytes(content)
        stored_name = f"{uuid.uuid4().hex}{ext}"
        (upload_dir / stored_name).write_bytes(content)
        media_type, size = "image", len(content)

    item = Memory(
        member_id=admin.id,
        media_type=media_type,
        title=title,
        description=(description or "").strip() or None,
        stored_name=stored_name,
        mime_type=mime,
        size_bytes=size,
    )
    db.add(item)
    db.flush()
    db.add(
        ActivityLog(
            member_id=admin.id,
            action="memory_created",
            entity_type="memory",
            entity_id=item.id,
        )
    )
    db.commit()
    db.refresh(item)
    return _serialize(item)


@router.delete("/{memory_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_memory(memory_id: int, admin: AdminMember, db: DbSession):
    item = db.get(Memory, memory_id)
    if not item:
        raise HTTPException(status_code=404, detail="Không tìm thấy kỉ niệm.")
    (get_upload_dir() / item.stored_name).unlink(missing_ok=True)
    db.add(
        ActivityLog(
            member_id=admin.id,
            action="memory_deleted",
            entity_type="memory",
            entity_id=item.id,
        )
    )
    db.delete(item)
    db.commit()
