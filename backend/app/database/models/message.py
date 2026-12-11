from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, JSON
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from ..connection import Base


class Message(Base):

    __tablename__ = "messages"

    id = Column(Integer, primary_key=True, index=True)

    chat_id = Column(
        Integer,
        ForeignKey("chats.id"),
        nullable=False
    )

    # "user" or "assistant"
    role = Column(String, nullable=False)

    content = Column(String, nullable=False)

    # Stored only on assistant messages — list of dicts:
    # [{"document_id": 1, "page_number": 3, "chunk_index": 7}, ...]
    # Lets the frontend show "Source: page 3" citations.
    sources = Column(JSON, nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now()
    )

    chat = relationship("Chat", back_populates="messages")
