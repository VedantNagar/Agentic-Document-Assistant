from datetime import datetime

from pydantic import BaseModel, Field, field_validator


class ChatCreate(BaseModel):
    title: str = Field(default="New Chat", min_length=1, max_length=100)


class ChatUpdate(BaseModel):
    title: str = Field(max_length=100)

    @field_validator("title")
    @classmethod
    def not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("The title cannot be empty.")
        return value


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


class SourceCorrection(BaseModel):
    quote: str
    text: str


class SourceCitation(BaseModel):
    document_id: int
    page_number: int
    chunk_index: int
    # Optional because messages saved before these fields existed lack them.
    filename: str | None = None
    # The passage the answer was based on, so the user can check it.
    excerpt: str | None = None
    # Facts on this page that the user had corrected when this was answered.
    corrections: list[SourceCorrection] | None = None


class MessageResponse(BaseModel):
    id: int
    chat_id: int
    role: str
    content: str
    sources: list[SourceCitation] | None = None
    created_at: datetime

    class Config:
        from_attributes = True
