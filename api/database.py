import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator

from dotenv import load_dotenv
from sqlalchemy import create_engine, event, inspect, text, update
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

load_dotenv()


def resolve_raw_database_url() -> str | None:
    for env_name in ("DATABASE_URL", "POSTGRES_URL", "POSTGRES_URL_NON_POOLING"):
        candidate = os.getenv(env_name)
        if candidate and candidate.strip():
            return candidate
    return None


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
    env_name = (
        os.getenv("APP_ENV", os.getenv("VERCEL_ENV", "development"))
        if app_env is None
        else app_env
    ).strip().lower()
    sqlite_override = (
        os.getenv("ALLOW_SQLITE_ON_VERCEL", "").strip().lower() in {"1", "true", "yes"}
        if allow_sqlite_override is None
        else allow_sqlite_override
    )

    if not raw_url or not raw_url.strip():
        if _sqlite_disallowed(vercel_flag, env_name, sqlite_override):
            raise RuntimeError(
                "DATABASE_URL (PostgreSQL) bắt buộc phải được cấu hình trên Vercel/Production. "
                "Hệ thống từ chối tự động rơi về SQLite để tránh mất hoặc lệch dữ liệu."
            )
        local_db = Path(__file__).resolve().parent / "steamcam.db"
        return f"sqlite:///{local_db.as_posix()}"

    url = raw_url.strip().strip('"').strip("'")
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://") :]
    elif url.startswith("mysql://"):
        url = "mysql+pymysql://" + url[len("mysql://") :]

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


def initialize_database() -> None:
    from .model import Base, Member
    from .model.seed import seed_default_rules

    Base.metadata.create_all(bind=engine)
    member_columns = {column["name"] for column in inspect(engine).get_columns("members")}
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
        datetime_type = (
            "TIMESTAMP" if get_database_backend() == "postgresql" else "DATETIME"
        )
        with engine.begin() as connection:
            connection.execute(
                text(
                    f"ALTER TABLE members ADD COLUMN session_expires_at {datetime_type} NULL"
                )
            )
    with SessionLocal() as db:
        db.execute(
            update(Member)
            .where(Member.role.notin_(("user", "admin")))
            .values(role="user")
        )
        seed_default_rules(db)
        db.commit()


@asynccontextmanager
async def lifespan(_: object) -> AsyncIterator[None]:
    initialize_database()
    yield


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
