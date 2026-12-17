from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.api.routes.documents import get_document
from app.auth.dependencies import get_current_user
from app.core.llm.client import uses_cloud
from app.core.timeline.worker import enqueue
from app.database.connection import get_db
from app.database.models.document import Document
from app.database.models.timeline import Correction, Fact, Timeline
from app.database.models.user import User
from app.database.models.workspace import Workspace
from app.database.schemas.timeline import FactResponse, FactUpdate, FactVersion, TimelineDocument, TimelineResponse

router = APIRouter(prefix="/workspaces/{workspace_id}", tags=["Timeline"])


@router.get("/timeline", response_model=TimelineResponse)
def get_timeline(workspace_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """The facts of all documents in a workspace, oldest first, and how far each document is."""
    owned = db.query(Workspace.id).filter(Workspace.id == workspace_id, Workspace.user_id == current_user.id).first()
    if not owned:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")

    documents = (
        db.query(Document)
        .filter(Document.workspace_id == workspace_id)
        .options(selectinload(Document.timeline).selectinload(Timeline.facts).selectinload(Fact.correction))
        .order_by(Document.created_at.desc())
        .all()
    )
    result = TimelineResponse(uses_cloud=uses_cloud(), documents=[], facts=[])
    for d in documents:
        row = TimelineDocument(document_id=d.id, filename=d.filename, status="none" if d.status == "ready" else "unavailable")
        if t := d.timeline:
            row.status, row.done_parts, row.total_parts, row.note = t.status, t.done_parts, t.total_parts, t.note
            result.facts += [
                FactResponse(
                    id=f.id, document_id=d.id, filename=d.filename, page_number=f.page_number, quote=f.quote,
                    date=(f.correction or f).date, text=(f.correction or f).text,
                    original=FactVersion(date=f.date, text=f.text) if f.correction else None,
                )
                for f in t.facts
            ]
        result.documents.append(row)
    # Facts without a date come last, in the order of the document.
    result.facts.sort(key=lambda f: (f.date is None, f.date or "", f.document_id, f.page_number, f.id))
    return result


@router.post("/documents/{document_id}/timeline", status_code=status.HTTP_202_ACCEPTED)
def start_timeline(
    workspace_id: int, document_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """
    Read a document for its facts, or go on after a pause. Only ever on request,
    never by itself at upload: it can send the whole text to an outside AI service.
    """
    document = get_document(workspace_id, document_id, db, current_user)
    if document.status != "ready":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This document is not ready yet.")

    timeline = document.timeline
    if timeline is None:
        timeline = Timeline(document_id=document_id)
        db.add(timeline)
        try:
            db.commit()
        except IntegrityError:  # a double click; the first one already started it
            db.rollback()
            return
    else:
        # Only a paused one may be queued; changing it in one statement means
        # that two clicks can't queue it twice.
        changed = (
            db.query(Timeline)
            .filter(Timeline.id == timeline.id, Timeline.status == "paused")
            .update({"status": "queued"})
        )
        db.commit()
        if not changed:
            return
    enqueue(timeline.id)


@router.delete("/documents/{document_id}/timeline", status_code=status.HTTP_204_NO_CONTENT)
def delete_timeline(
    workspace_id: int, document_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Remove a document's facts. Also stops a reading in progress, after its current part."""
    document = get_document(workspace_id, document_id, db, current_user)
    if document.timeline:
        db.delete(document.timeline)
        db.commit()


def _get_fact(workspace_id: int, document_id: int, fact_id: int, db: Session, user: User) -> Fact:
    document = get_document(workspace_id, document_id, db, user)  # 404 unless it is theirs
    fact = (
        db.query(Fact)
        .join(Timeline)
        .filter(Fact.id == fact_id, Timeline.document_id == document.id)
        .first()
    )
    if fact is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This fact is no longer in the timeline.")
    return fact


@router.put("/documents/{document_id}/facts/{fact_id}", status_code=status.HTTP_204_NO_CONTENT)
def correct_fact(
    workspace_id: int, document_id: int, fact_id: int, body: FactUpdate,
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user),
):
    """
    Correct a fact's sentence and date. Writing the AI's version again removes
    the correction. The quote and page can't be changed: they are the proof.
    """
    fact = _get_fact(workspace_id, document_id, fact_id, db, current_user)
    if (body.text, body.date) == (fact.text, fact.date):
        fact.correction = None
    elif fact.correction:
        fact.correction.text, fact.correction.date = body.text, body.date
    else:
        fact.correction = Correction(text=body.text, date=body.date)
    try:
        db.commit()
    except IntegrityError:  # changed or removed in another tab at the same moment
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This fact was just changed. Please try again.")


@router.delete("/documents/{document_id}/facts/{fact_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_fact(
    workspace_id: int, document_id: int, fact_id: int,
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user),
):
    """Remove one wrong fact. Only reading the document again can bring it back."""
    db.delete(_get_fact(workspace_id, document_id, fact_id, db, current_user))
    db.commit()
