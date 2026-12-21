from sqlalchemy import Boolean, Column, Integer, String, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from ..connection import Base


class Document(Base):

    __tablename__ = "documents"

    id = Column(Integer, primary_key=True, index=True)

    workspace_id = Column(
        Integer,
        ForeignKey("workspaces.id"),
        nullable=False
    )

    filename = Column(
        String,
        nullable=False
    )

    mime_type = Column(
        String,
        nullable=False
    )

    file_size = Column(
        Integer,
        nullable=False
    )

    storage_key = Column(
        String,
        nullable=False
    )

    status = Column(
        String,
        nullable=False,
        default="uploaded"
    )

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now()
    )

    workspace = relationship(
        "Workspace",
        back_populates="documents"
    )

    timeline = relationship(
        "Timeline",
        back_populates="document",
        uselist=False,
        cascade="all, delete-orphan"
    )

    failure = relationship(
        "DocumentFailure",
        uselist=False,
        cascade="all, delete-orphan"
    )


class DocumentFailure(Base):
    """
    Why a document could not be read. Only documents with status "failed" have
    one. A table of its own rather than columns on documents: create_all adds
    new tables to an existing database, but never new columns.
    """

    __tablename__ = "document_failures"

    # The document's own id: a document has at most one reason.
    document_id = Column(Integer, ForeignKey("documents.id"), primary_key=True, autoincrement=False)

    # Shown to the user (core/documents/failures.py)
    reason = Column(String, nullable=False)

    # False when the same file would only fail again, e.g. a password.
    can_retry = Column(Boolean, nullable=False)

