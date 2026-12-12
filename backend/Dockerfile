# ── Base image ────────────────────────────────────────────────────────────────
# python:3.11-slim is a Debian Linux image with only Python pre-installed.
# "slim" strips dev tools and docs to keep the image small (~130MB vs ~1GB full).
FROM python:3.11-slim

# ── System packages ───────────────────────────────────────────────────────────
# These are Linux binaries our Python code calls out to:
#   tesseract-ocr  → OCR engine (pytesseract wraps this)
#   poppler-utils  → PDF-to-image converter (pdf2image wraps this)
#   libpq-dev      → PostgreSQL client library (psycopg2 needs this to compile)
#   gcc            → C compiler needed by some pip packages during install
#
# We clean up apt cache immediately in the same RUN command — if we did it in a
# separate RUN, Docker would still keep the cache in an earlier layer, wasting space.
RUN apt-get update && apt-get install -y \
    tesseract-ocr \
    poppler-utils \
    libpq-dev \
    gcc \
    && rm -rf /var/lib/apt/lists/*

# ── Working directory ─────────────────────────────────────────────────────────
# All subsequent commands run from /app inside the container.
WORKDIR /app

# ── Python dependencies (cached layer) ───────────────────────────────────────
# Copy ONLY requirements.txt first. This layer is only invalidated when
# requirements.txt changes — not when you edit your app code.
COPY requirements.txt .

# Install torch CPU-only first (separate step so the index URL is explicit).
# Without "+cpu", pip pulls the CUDA build (~2.5GB). CPU build is ~700MB.
# Then install everything else from requirements.txt.
RUN pip install --no-cache-dir \
        torch==2.14.1+cpu \
        --extra-index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir -r requirements.txt

# ── Application code ──────────────────────────────────────────────────────────
# This layer changes on every code edit — keep it last so the layers above stay cached.
COPY . .

# ── Runtime config ────────────────────────────────────────────────────────────
# Tell Python not to write .pyc files (unnecessary in containers)
# and not to buffer stdout/stderr (so logs appear immediately).
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

# On Linux, tesseract is at /usr/bin/tesseract and poppler is in PATH —
# no explicit paths needed. Setting TESSERACT_CMD to empty string lets
# pytesseract find it automatically.
ENV TESSERACT_CMD=""
ENV POPPLER_PATH=""

# Document the port this container listens on (informational, doesn't actually publish it).
EXPOSE 8000

# ── Start command ─────────────────────────────────────────────────────────────
# Use "0.0.0.0" so the server accepts connections from outside the container.
# Without this, it only listens on 127.0.0.1 (localhost inside the container),
# and Docker's port forwarding can't reach it.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
