import logging

from fastapi import FastAPI

# Uvicorn only configures its own loggers, so our logger.info() calls
# (e.g. which LLM answered) were silently dropped. This makes them visible.
logging.basicConfig(level=logging.INFO, format="%(levelname)s:     %(name)s - %(message)s")
# httpx logs every request URL at INFO; that is noise next to our own messages.
for noisy in ("httpx", "httpx2"):
    logging.getLogger(noisy).setLevel(logging.WARNING)

from app.database.connection import Base, engine
from app.database import models
from app.api.routes.router import api_router

app = FastAPI(
    title="ProjectAPI",
    description="Agentic Document Assistant",
    version="1.0"
)

# Create all tables that don't exist yet.
# Safe to call on every startup — skips tables that already exist.
Base.metadata.create_all(bind=engine)

# Register all API routes under /api
app.include_router(api_router)


@app.get("/")
def home():
    return {"message": "Backend is running..."}