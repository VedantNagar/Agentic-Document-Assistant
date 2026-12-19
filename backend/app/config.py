from pydantic_settings import BaseSettings
class Settings(BaseSettings):

    # PostgreSQL connection string
    DATABASE_URL: str
    # Secret key used for signing JWT tokens
    SECRET_KEY: str
    # JWT algorithm
    ALGORITHM: str = "HS256"
    # Token expiry time in minutes
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 300

    # "production" switches on the safety checks in main.py and hides /docs.
    ENVIRONMENT: str = "development"

    # When set, registering requires this code, so only people you give it to
    # can create accounts. Empty = open registration (fine on your own machine,
    # not on a public server).
    REGISTRATION_CODE: str | None = None

    STORAGE_BACKEND: str = "local"
    STORAGE_PATH: str = "storage"

    S3_ENDPOINT_URL: str | None = None
    S3_ACCESS_KEY: str | None = None
    S3_SECRET_KEY: str | None = None
    S3_BUCKET_NAME: str | None = None
    S3_REGION: str | None = None

    MAX_DOCUMENT_SIZE_MB: int = 50

    # Path to Poppler's bin/ directory (needed by pdf2image on Windows).
    # Leave unset on Linux/Mac where Poppler is on the system PATH.
    POPPLER_PATH: str | None = None

    # Path to the Tesseract executable.
    # Leave unset if tesseract is on the system PATH.
    TESSERACT_CMD: str | None = None

    # Minimum characters extracted from a page via the text layer before
    # we consider it "real" text. Below this we fall back to OCR.
    OCR_FALLBACK_THRESHOLD: int = 50

    # Maximum characters per chunk. One vector has to describe the whole chunk,
    # so in a long one a single fact gets lost among its neighbours. In our
    # comparison 400 found clearly more than 1000.
    # After changing this, run app/reindex.py: existing documents keep their old chunks.
    CHUNK_SIZE: int = 400

    # How many characters of the previous chunk to repeat at the start
    # of the next one. Prevents context loss at chunk boundaries.
    CHUNK_OVERLAP: int = 80

    # HuggingFace model id for the embedding model.
    # bge-small is 384-dim, ~130MB, runs well on CPU.
    EMBEDDING_MODEL: str = "BAAI/bge-small-en-v1.5"

    # Number of chunks to encode in a single forward pass.
    # Larger = faster but more RAM. 32 is safe for 16GB.
    EMBEDDING_BATCH_SIZE: int = 32

    # Order in which providers are tried; the first one that answers wins.
    # A cloud provider without an API key is skipped, so with no keys set
    # the app behaves exactly as before (Ollama only).
    LLM_PROVIDERS: str = "groq,openrouter,ollama"

    # Groq free tier. Limits are per model, so listing several models
    # multiplies the daily free capacity. Llama models are no longer free there.
    # Several keys may be given, separated by commas: one per person's account,
    # never several accounts of one person, which Groq's rules forbid.
    GROQ_API_KEY: str | None = None
    GROQ_MODELS: str = "openai/gpt-oss-120b,qwen/qwen3.8-27b,openai/gpt-oss-20b"

    # OpenRouter: use only ":free" model ids. Empty means OpenRouter is skipped.
    OPENROUTER_API_KEY: str | None = None
    OPENROUTER_MODELS: str = ""

    # Cloud models answer in seconds; a slow one should not block the fallback.
    CLOUD_LLM_TIMEOUT: int = 60
    # How long to skip a model after a 429 when it sends no Retry-After header.
    LLM_COOLDOWN_SECONDS: int = 60

    # Ollama server URL and model to use for chat completions.
    OLLAMA_BASE_URL: str = "http://localhost:11434"
    OLLAMA_MODEL: str = "qwen2.5:1.5b"
    # CPU-only machines (and Docker on Windows) can generate as slowly as ~2 tokens/s.
    OLLAMA_TIMEOUT: int = 300

    # How many chunks to send to the LLM per question. 12 x 400 characters is
    # about as much text as 5 x 1000, so it costs no more of the free limits.
    RAG_TOP_K: int = 12

    # Lets the chat look again before it answers: in the Timeline, or with other
    # words. Simple questions still take one request, others up to three.
    AGENT_ENABLED: bool = False

    # How many past messages to include in the LLM conversation history.
    # Keeps the prompt from growing unbounded in long chats.
    CHAT_HISTORY_LIMIT: int = 10

    class Config:
        env_file = ".env"
        # Silently ignore env vars that don't map to a Settings field
        # (e.g. HF_HUB_DISABLE_SYMLINKS_WARNING, PATH, etc.)
        extra = "ignore"

settings = Settings()