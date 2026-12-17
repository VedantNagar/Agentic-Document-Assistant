from sqlalchemy import Column, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from ..connection import Base


class Timeline(Base):
    """
    The reading of one document for its facts. A table of its own rather than
    columns on documents: create_all adds new tables to an existing database,
    but never new columns.
    """

    __tablename__ = "timelines"

    id = Column(Integer, primary_key=True, index=True)

    document_id = Column(Integer, ForeignKey("documents.id"), nullable=False, unique=True)

    # queued -> reading -> ready, or paused when the free limits are used up.
    status = Column(String, nullable=False, default="queued")

    # Saved after every part, so a paused reading goes on where it stopped.
    done_parts = Column(Integer, nullable=False, default=0)
    total_parts = Column(Integer, nullable=True)

    # Why it paused, or which pages could not be read. Shown to the user.
    note = Column(String, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    document = relationship("Document", back_populates="timeline")

    facts = relationship("Fact", back_populates="timeline", cascade="all, delete-orphan")


class Fact(Base):

    __tablename__ = "facts"

    id = Column(Integer, primary_key=True, index=True)

    timeline_id = Column(Integer, ForeignKey("timelines.id"), nullable=False, index=True)

    page_number = Column(Integer, nullable=False)

    # "2021-03-19", "2021-03" or "2021": documents often give only a month or a
    # year, which a real date column can't hold. This form still sorts correctly.
    date = Column(String(10), nullable=True)

    text = Column(String, nullable=False)

    # The words in the document that show it, checked against the page.
    quote = Column(String, nullable=False)

    timeline = relationship("Timeline", back_populates="facts")

    correction = relationship("Correction", back_populates="fact", uselist=False, cascade="all, delete-orphan")


class Correction(Base):
    """
    What the user wrote in place of a fact. Kept apart from it, so the AI's
    version can be restored and it stays clear who wrote what.
    """

    __tablename__ = "corrections"

    # The fact's own id: a fact has at most one correction.
    fact_id = Column(Integer, ForeignKey("facts.id"), primary_key=True, autoincrement=False)

    text = Column(String, nullable=False)

    # Same form as Fact.date
    date = Column(String(10), nullable=True)

    fact = relationship("Fact", back_populates="correction")
