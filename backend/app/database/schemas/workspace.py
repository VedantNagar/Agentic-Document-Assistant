from datetime import datetime

from pydantic import BaseModel, Field


class WorkspaceCreate(BaseModel):
    # min_length=1 stops nameless workspaces that can't be told apart in the list.
    name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)


class WorkspaceUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)


class WorkspaceResponse(BaseModel):
    id: int
    name: str
    description: str | None = None
    created_at: datetime
    # Filled in by the list and single-workspace endpoints; 0 after create/rename.
    document_count: int = 0
    chat_count: int = 0

    class Config:
        from_attributes = True

# Pydantic normally expects something like a dictionary
# from_attributes = True tells Pydantic:
# "You can build this response from the attributes of a SQLAlchemy object."