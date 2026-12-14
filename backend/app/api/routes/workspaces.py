from fastapi import APIRouter, Depends, status, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.core.storage.factory import get_storage
from app.core.vectorstore.store import get_vector_store
from app.database.connection import get_db
from app.database.models.chat import Chat
from app.database.models.document import Document
from app.database.models.user import User
from app.database.models.workspace import Workspace
from app.database.schemas.workspace import (
    WorkspaceCreate,
    WorkspaceUpdate,
    WorkspaceResponse
)


router = APIRouter(
    prefix="/workspaces",
    tags=["Workspaces"]
)


def purge_workspace_files(workspace: Workspace) -> None:
    """Remove a workspace's PDF files and vectors before its row is deleted.

    The database cascade removes document and chat rows, but not the PDF
    files or their vectors, which live outside Postgres. Without this, a
    deleted workspace's files would pile up on disk forever. Also used when
    a whole account is deleted.
    """
    storage = get_storage()
    for document in workspace.documents:
        storage.delete(document.storage_key)
    get_vector_store().delete_workspace(workspace_id=workspace.id)


def _attach_counts(db: Session, workspaces: list[Workspace]) -> None:
    """
    Add document_count and chat_count to each workspace for the list page.

    Two grouped queries for the whole list, instead of loading every
    workspace's documents and chats (or two queries per workspace).
    """
    ids = [w.id for w in workspaces]
    if not ids:
        return

    def counts(model) -> dict[int, int]:
        return dict(
            db.query(model.workspace_id, func.count(model.id))
            .filter(model.workspace_id.in_(ids))
            .group_by(model.workspace_id)
            .all()
        )

    doc_counts, chat_counts = counts(Document), counts(Chat)
    for w in workspaces:
        # Plain attributes on the ORM object; WorkspaceResponse reads them
        # (from_attributes) but they are never written to the database.
        w.document_count = doc_counts.get(w.id, 0)
        w.chat_count = chat_counts.get(w.id, 0)

# Creating a new workspace
@router.post(
    "",
    response_model=WorkspaceResponse,
    status_code=status.HTTP_201_CREATED
)
def create_workspace(
    workspace: WorkspaceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    new_workspace = Workspace(
        name=workspace.name,
        description=workspace.description,
        user_id=current_user.id
    )

    db.add(new_workspace)
    db.commit()
    db.refresh(new_workspace)

    return new_workspace

# Getting workspace(s)
@router.get(
    "",
    response_model=list[WorkspaceResponse]
)
def get_workspaces(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    workspaces = (
        db.query(Workspace)
        .filter(Workspace.user_id == current_user.id)
        # Newest first, so a just-created workspace appears at the top.
        .order_by(Workspace.created_at.desc())
        .all()
    )

    _attach_counts(db, workspaces)
    return workspaces

# Getting a single workspace of a user
@router.get(
    "/{workspace_id}",
    response_model=WorkspaceResponse
)
def get_workspace(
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

    if workspace is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found"
        )

    _attach_counts(db, [workspace])
    return workspace

# Update a workspace
@router.patch(
    "/{workspace_id}",
    response_model=WorkspaceResponse
)
def update_workspace(
    workspace_id: int,
    workspace_data: WorkspaceUpdate,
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

    if workspace is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found"
        )

    update_data = workspace_data.model_dump(exclude_unset=True) 
    # this helps in updating only those fields being updated, and not add null to other values

    for field, value in update_data.items():
        setattr(workspace, field, value)

    db.commit()
    db.refresh(workspace)

    return workspace

# Delete workspace
@router.delete(
    "/{workspace_id}",
    status_code=status.HTTP_204_NO_CONTENT
)
def delete_workspace(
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

    if workspace is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found"
        )

    purge_workspace_files(workspace)
    db.delete(workspace)
    db.commit()

    return None