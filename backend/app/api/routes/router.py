from fastapi import APIRouter

from app.api.routes import auth, workspaces, documents, chat, timeline

api_router = APIRouter(prefix="/api")

api_router.include_router(auth.router)
api_router.include_router(workspaces.router)
api_router.include_router(documents.router)
api_router.include_router(chat.router)
api_router.include_router(timeline.router)


# No login needed: lets the frontend (and later Docker healthchecks)
# confirm the API is reachable before anything else.
@api_router.get("/health", tags=["Health"])
def health():
    return {"status": "ok"}