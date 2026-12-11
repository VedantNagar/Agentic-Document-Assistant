from datetime import datetime

from pydantic import BaseModel


class ChatCreate(BaseModel):
    title: str = "New Chat"


class ChatResponse(BaseModel):
    id: int
    workspace_id: int
    title: str
    created_at: datetime

    class Config:
        from_attributes = True


class MessageRequest(BaseModel):
    content: str


class SourceCitation(BaseModel):
    document_id: int
    page_number: int
    chunk_index: int


class MessageResponse(BaseModel):
    id: int
    chat_id: int
    role: str
    content: str
    sources: list[SourceCitation] | None = None
    created_at: datetime

    class Config:
        from_attributes = True
