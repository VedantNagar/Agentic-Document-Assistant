import io
import re
import uuid

from urllib.parse import quote

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.core.documents.processor import process_document
from app.core.documents.validation import validate_document
from app.core.storage.factory import get_storage
from app.core.vectorstore.store import get_vector_store
from app.database.connection import get_db
from app.database.models.document import Document
from app.database.models.workspace import Workspace
from app.database.models.user import User
from app.database.schemas.document import DocumentResponse


router = APIRouter(
    prefix="/workspaces/{workspace_id}/documents",
    tags=["Documents"]
)


def _display_name(name: str) -> str:
    """
    The file's own name without any folder part, as shown in the app.

    WHY: the name comes from the browser and anyone can send any text, e.g.
    "../7/notes.pdf". Both / and \\ count as separators.
    """
    return re.split(r"[\\/]", name)[-1].strip() or "document.pdf"


def _storage_name(name: str) -> str:
    """
    The same name made safe for a file on disk: only letters, digits, space,
    dot, dash and underscore; anything else becomes "_".

    WHY: the storage already refuses paths outside its folder, but a name
    with "../" could still put the file into another workspace's folder.
    This copy is never shown, so it can be strict; the name in the app keeps
    brackets and every language's letters.
    """
    safe = re.sub(r"[^\w. -]", "_", _display_name(name)).strip(" .")
    return safe[-150:] or "document.pdf"


# Upload a new document into a workspace
@router.post(
    "",
    response_model=DocumentResponse,
    status_code=status.HTTP_201_CREATED
)
async def upload_document(
    workspace_id: int,
    file: UploadFile = File(...),
    background_tasks: BackgroundTasks = BackgroundTasks(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    workspace = (
        db.query(Workspace)
        .filter(
            Workspace.id == workspace_id,
            Workspace.user_id == current_user.id
        )
        .first()
    )

    if not workspace:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found"
        )

    # Raises HTTP 400/413 if the file fails any check.
    # Leaves the file pointer at position 0 when it passes.
    await validate_document(file)

    # Read the entire content once so we can:
    #   a) measure the exact byte count for the DB record
    #   b) hand a fresh BytesIO to storage (avoids sync/async seek issues)
    content = await file.read()
    file_size = len(content)

    # uuid4 prefix prevents collisions if the same filename is uploaded twice
    filename = _display_name(file.filename)
    storage_key = f"workspaces/{workspace_id}/{uuid.uuid4()}_{_storage_name(file.filename)}"

    storage = get_storage()
    storage.save(io.BytesIO(content), storage_key)

    document = Document(
        workspace_id=workspace_id,
        filename=filename,
        mime_type=file.content_type,
        file_size=file_size,
        storage_key=storage_key,
        status="uploaded"
    )

    db.add(document)
    db.commit()
    db.refresh(document)

    # Fire and forget — returns 201 immediately while processing runs in background.
    # The client can poll GET /{document_id} and watch status: uploaded → processing → ready.
    background_tasks.add_task(process_document, document.id)

    return document


# Get all documents of user
@router.get(
    "",
    response_model=list[DocumentResponse]
)
def list_documents(
    workspace_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    workspace = (
        db.query(Workspace)
        .filter(
            Workspace.id == workspace_id,
            Workspace.user_id == current_user.id
        )
        .first()
    )

    if not workspace:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found"
        )

    documents = (
        db.query(Document)
        .filter(Document.workspace_id == workspace_id)
        # Newest first, so a just-uploaded document appears at the top.
        .order_by(Document.created_at.desc())
        .all()
    )

    return documents

# Get a single document
@router.get(
    "/{document_id}",
    response_model=DocumentResponse
)
def get_document(
    workspace_id: int,
    document_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    workspace = (
        db.query(Workspace)
        .filter(
            Workspace.id == workspace_id,
            Workspace.user_id == current_user.id
        )
        .first()
    )

    if not workspace:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found"
        )

    document = (
        db.query(Document)
        .filter(
            Document.id == document_id,
            Document.workspace_id == workspace_id
        )
        .first()
    )

    if not document:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found"
        )

    return document

# Download / view the original PDF
@router.get("/{document_id}/file")
def get_document_file(
    workspace_id: int,
    document_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Lets the user open the cited page and read it in context, instead of
    # trusting the answer. The same ownership checks as get_document: the
    # workspace must belong to the caller.
    document = get_document(workspace_id, document_id, db, current_user)

    try:
        file = get_storage().open(document.storage_key)
    except FileNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The file for this document is missing."
        )

    def chunks():
        with file:
            while chunk := file.read(1024 * 1024):
                yield chunk

    return StreamingResponse(
        chunks(),
        media_type="application/pdf",
        headers={
            # "inline": show in the browser's PDF viewer rather than download.
            # filename* (RFC 5987) keeps non-English filenames intact.
            "Content-Disposition": f"inline; filename*=UTF-8''{quote(document.filename)}",
            # Personal legal documents: never keep a copy in shared caches.
            "Cache-Control": "private, no-store",
        },
    )


# Delete document
@router.delete(
    "/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT
)
def delete_document(
    workspace_id: int,
    document_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    workspace = (
        db.query(Workspace)
        .filter(
            Workspace.id == workspace_id,
            Workspace.user_id == current_user.id
        )
        .first()
    )

    if not workspace:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found"
        )

    document = (
        db.query(Document)
        .filter(
            Document.id == document_id,
            Document.workspace_id == workspace_id
        )
        .first()
    )

    if not document:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found"
        )

    # Delete the physical file first; if storage deletion fails we
    # do not commit the DB row removal, keeping them in sync.
    storage = get_storage()
    storage.delete(document.storage_key)

    # Without this, the deleted document's chunks keep appearing in chat answers.
    get_vector_store().delete_document(document_id=document.id, workspace_id=workspace_id)

    db.delete(document)
    db.commit()