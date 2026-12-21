import logging

from fastapi import FastAPI

# Uvicorn only configures its own loggers, so our logger.info() calls
# (e.g. which LLM answered) were silently dropped. This makes them visible.
logging.basicConfig(level=logging.INFO, format="%(levelname)s:     %(name)s - %(message)s")
# httpx logs every request URL at INFO; that is noise next to our own messages.
for noisy in ("httpx", "httpx2"):
    logging.getLogger(noisy).setLevel(logging.WARNING)

from app.config import settings
from app.database.connection import Base, engine
from app.database import models
from app.api.routes.router import api_router
from app.core.documents.processor import fail_interrupted
from app.core.timeline.worker import resume_unfinished

IS_PRODUCTION = settings.ENVIRONMENT == "production"

# Anyone who knows SECRET_KEY can sign a token for any user id and log in as
# them. The development default is public on GitHub, so a production server
# must not start with it (or with anything short enough to guess).
KNOWN_WEAK_KEYS = {"change-this-in-production", "secret", "changeme"}
if IS_PRODUCTION and (settings.SECRET_KEY in KNOWN_WEAK_KEYS or len(settings.SECRET_KEY) < 32):
    raise RuntimeError(
        "SECRET_KEY is missing or too weak for production. Generate one with: "
        "python -c \"import secrets; print(secrets.token_hex(32))\" and put it in .env"
    )

if IS_PRODUCTION and not settings.REGISTRATION_CODE:
    logging.getLogger(__name__).warning(
        "REGISTRATION_CODE is not set: anyone who finds this server can create an account."
    )

app = FastAPI(
    title="ProjectAPI",
    description="Agentic Document Assistant",
    version="1.0",
    # Swagger lists every endpoint and its inputs: handy locally, but on a
    # public server it is a map for attackers. The app itself doesn't use it.
    docs_url=None if IS_PRODUCTION else "/docs",
    redoc_url=None if IS_PRODUCTION else "/redoc",
    openapi_url=None if IS_PRODUCTION else "/openapi.json",
)

# Create all tables that don't exist yet.
# Safe to call on every startup — skips tables that already exist.
Base.metadata.create_all(bind=engine)

fail_interrupted()
resume_unfinished()

# Register all API routes under /api
app.include_router(api_router)


@app.get("/")
def home():
    return {"message": "Backend is running..."}
