from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from app.config import settings

# Create a single database engine.
# The engine manages the connection to PostgreSQL.
engine = create_engine(settings.DATABASE_URL)


# SessionLocal creates a new database session for each request.
# Every API request gets its own session, which is closed afterwards
SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)
# Base is the parent class that all SQLAlchemy models inherit from.

Base = declarative_base()


def get_db():
    db = SessionLocal()

    try:
        yield db

    finally:
        db.close()