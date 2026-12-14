from datetime import datetime

from pydantic import BaseModel, Field


class ChatCreate(BaseModel):
    title: str = Field(default="New Chat", min_length=1, max_length=100)


class ChatResponse(BaseModel):
    id: int
    workspace_id: int
    title: str
    created_at: datetime

    class Config:
        from_attributes = True


class MessageRequest(BaseModel):
    # An empty question wastes an LLM call; a huge one blows the free-tier token limit.
    content: str = Field(min_length=1, max_length=4000)


class SourceCitation(BaseModel):
    document_id: int
    page_number: int
    chunk_index: int
    # Optional because messages saved before these fields existed lack them.
    filename: str | None = None
    # The passage the answer was based on, so the user can check it.
    excerpt: str | None = None


class MessageResponse(BaseModel):
    id: int
    chat_id: int
    role: str
    content: str
    sources: list[SourceCitation] | None = None
    created_at: datetime

    class Config:
        from_attributes = True
