from .auth import router as auth_router
from .demo import router as demo_router
from .graph import router as graph_router
from .health import router as health_router
from .syllabi import jobs_router
from .syllabi import router as syllabi_router
from .videos import router as videos_router

__all__ = [
    "auth_router",
    "demo_router",
    "graph_router",
    "health_router",
    "jobs_router",
    "syllabi_router",
    "videos_router",
]
