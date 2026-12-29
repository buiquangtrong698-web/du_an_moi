from .auth import router as auth_router
from .events import router as events_router
from .members import router as members_router
from .memories import router as memories_router
from .notifications import router as notifications_router
from .rules import router as rules_router

__all__ = [
    "auth_router",
    "members_router",
    "rules_router",
    "events_router",
    "notifications_router",
    "memories_router",
]
