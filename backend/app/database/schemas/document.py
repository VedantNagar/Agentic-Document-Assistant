from datetime import datetime

from pydantic import BaseModel


class DocumentFailureResponse(BaseModel):
    reason: str
    can_retry: bool

    class Config:
        from_attributes = True


class DocumentResponse(BaseModel):
    id: int
    workspace_id: int
    filename: str
    mime_type: str
    file_size: int
    status: str
    # Only for a failed document; null for one that failed before reasons were saved.
    failure: DocumentFailureResponse | None = None
    created_at: datetime

    class Config:
        from_attributes = True