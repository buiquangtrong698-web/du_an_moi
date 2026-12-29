import logging
import os
import tempfile
import threading
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from dotenv import load_dotenv
from sqlalchemy import create_engine, event, inspect, text, update
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

load_dotenv()
logger = logging.getLogger(__name__)

_UNSUPPORTED_PSYCOPG_QUERY_KEYS = {
    "pgbouncer",
    "supa",
    "schema",
    "connection_limit",
    "pool_timeout",
}


def resolve_raw_database_url() -> str | None:
    for env_name in ("DATABASE_URL", "POSTGRES_URL", "POSTGRES_URL_NON_POOLING"):
        candidate = os.getenv(env_name)
        if candidate and candidate.strip():
            return candidate
    return None


def _strip_unsupported_pg_params(url: str) -> str:
    parts = urlsplit(url)
    if not parts.query:
        return url
    filtered = [
        (k, v)
        for k, v in parse_qsl(parts.query, keep_blank_values=True)
        if k.lower() not in _UNSUPPORTED_PSYCOPG_QUERY_KEYS
    ]
    return urlunsplit(
        (parts.scheme, parts.netloc, parts.path, urlencode(filtered), parts.fragment)
    )


def _sqlite_disallowed(is_vercel: bool, app_env: str, allow_sqlite_override: bool) -> bool:
    if allow_sqlite_override:
        return False
    return is_vercel or app_env == "production"


def normalize_database_url(
    raw_url: str | None,
    *,
    is_vercel: bool | None = None,
    app_env: str | None = None,
    allow_sqlite_override: bool | None = None,
) -> str:
    vercel_flag = bool(os.getenv("VERCEL")) if is_vercel is None else is_vercel
    explicit_app_env = os.getenv("APP_ENV", "").strip().lower()
    env_name = (
        (explicit_app_env or os.getenv("VERCEL_ENV", "development"))
        if app_env is None
        else app_env
    ).strip().lower()

    if allow_sqlite_override is None:
        raw_override = os.getenv("ALLOW_SQLITE_ON_VERCEL", "").strip().lower()
        require_ext = os.getenv("REQUIRE_EXTERNAL_DB", "").strip().lower() in {
            "1",
            "true",
            "yes",
        }
        if raw_override in {"1", "true", "yes"}:
            sqlite_override = True
        elif raw_override in {"0", "false", "no"} or require_ext:
            sqlite_override = False
        elif vercel_flag and explicit_app_env != "production" and not (raw_url and raw_url.strip()):
            logger.warning(
                "DATABASE_URL chưa được cấu hình trên Vercel; tạm thời dùng SQLite tại /tmp/steamcam.db. "
                "Hãy cấu hình DATABASE_URL / POSTGRES_URL để dữ liệu được lưu bền vững."
            )
            sqlite_override = True
        else:
            sqlite_override = False
    else:
        sqlite_override = allow_sqlite_override

    if not raw_url or not raw_url.strip():
        if _sqlite_disallowed(vercel_flag, env_name, sqlite_override):
            raise RuntimeError(
                "DATABASE_URL (PostgreSQL) bắt buộc phải được cấu hình trên Vercel/Production. "
                "Hệ thống từ chối tự động rơi về SQLite để tránh mất hoặc lệch dữ liệu."
            )
        if vercel_flag:
            tmp_db = Path(tempfile.gettempdir()) / "steamcam.db"
            return f"sqlite:///{tmp_db.as_posix()}"
        local_db = Path(__file__).resolve().parent / "steamcam.db"
        return f"sqlite:///{local_db.as_posix()}"

    url = raw_url.strip().strip('"').strip("'")
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://") :]
    elif url.startswith("mysql://"):
        url = "mysql+pymysql://" + url[len("mysql://") :]

    if url.startswith("postgresql+psycopg://"):
        url = _strip_unsupported_pg_params(url)

    if url.startswith("mysql+pymysql://") and "charset=" not in url.lower():
        separator = "&" if "?" in url else "?"
        url = f"{url}{separator}charset=utf8mb4"

    if url.startswith("sqlite") and _sqlite_disallowed(vercel_flag, env_name, sqlite_override):
        raise RuntimeError(
            "Môi trường Vercel/Production yêu cầu kết nối PostgreSQL, không hỗ trợ SQLite."
        )
    return url


DATABASE_URL = normalize_database_url(resolve_raw_database_url())
connect_args = (
    {"check_same_thread": False, "timeout": 30}
    if DATABASE_URL.startswith("sqlite")
    else {}
)
engine_kwargs: dict[str, object] = {"connect_args": connect_args, "pool_pre_ping": True}
if DATABASE_URL.startswith("mysql"):
    engine_kwargs["pool_recycle"] = 280
engine = create_engine(DATABASE_URL, **engine_kwargs)

if DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def configure_sqlite_connection(connection, _):
        cursor = connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA busy_timeout=30000")
        cursor.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_database_backend() -> str:
    try:
        return make_url(str(engine.url)).get_backend_name()
    except Exception:
        return "unknown"


_db_init_lock = threading.Lock()
_db_initialized = False


def initialize_database() -> None:
    from .model import Base, Member
    from .model.seed import seed_default_rules

    Base.metadata.create_all(bind=engine)
    inspector = inspect(engine)
    cols_info = {column["name"]: column for column in inspector.get_columns("members")}
    member_columns = set(cols_info.keys())
    backend = get_database_backend()

    if "is_featured" not in member_columns:
        with engine.begin() as connection:
            connection.execute(
                text(
                    "ALTER TABLE members ADD COLUMN is_featured "
                    "BOOLEAN NOT NULL DEFAULT false"
                )
            )
    if "position" not in member_columns:
        with engine.begin() as connection:
            connection.execute(
                text(
                    "ALTER TABLE members ADD COLUMN position "
                    "VARCHAR(30) NOT NULL DEFAULT 'Thành viên'"
                )
            )
    if "token_version" not in member_columns:
        with engine.begin() as connection:
            connection.execute(
                text(
                    "ALTER TABLE members ADD COLUMN token_version "
                    "INTEGER NOT NULL DEFAULT 0"
                )
            )
    if "is_logged_in" not in member_columns:
        with engine.begin() as connection:
            connection.execute(
                text(
                    "ALTER TABLE members ADD COLUMN is_logged_in "
                    "BOOLEAN NOT NULL DEFAULT false"
                )
            )
    if "session_expires_at" not in member_columns:
        datetime_type = "TIMESTAMP" if backend == "postgresql" else "DATETIME"
        with engine.begin() as connection:
            connection.execute(
                text(
                    f"ALTER TABLE members ADD COLUMN session_expires_at {datetime_type}"
                )
            )
    if "avatar_url" in cols_info and "CHAR" in str(cols_info["avatar_url"].get("type", "")).upper():
        if backend == "postgresql":
            with engine.begin() as connection:
                connection.execute(
                    text("ALTER TABLE members ALTER COLUMN avatar_url TYPE TEXT")
                )
        elif backend == "mysql":
            with engine.begin() as connection:
                connection.execute(
                    text("ALTER TABLE members MODIFY COLUMN avatar_url LONGTEXT NULL")
                )

    with SessionLocal() as db:
        db.execute(
            update(Member)
            .where(Member.role.notin_(("user", "admin")))
            .values(role="user")
        )
        seed_default_rules(db)
        db.commit()


def ensure_database_initialized() -> None:
    global _db_initialized
    if _db_initialized:
        return
    with _db_init_lock:
        if _db_initialized:
            return
        initialize_database()
        _db_initialized = True


@asynccontextmanager
async def lifespan(_: object) -> AsyncIterator[None]:
    ensure_database_initialized()
    yield


def get_db():
    ensure_database_initialized()
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
