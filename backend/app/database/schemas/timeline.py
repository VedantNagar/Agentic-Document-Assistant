from pydantic import BaseModel, Field, field_validator

from app.core.timeline.extract import is_date


class FactVersion(BaseModel):
    text: str
    date: str | None


class FactUpdate(BaseModel):
    text: str = Field(max_length=1000)
    date: str | None = None

    @field_validator("text")
    @classmethod
    def one_line(cls, value: str) -> str:
        # It becomes one line of the chat's prompt.
        value = " ".join(value.split())
        if not value:
            raise ValueError("The fact cannot be empty.")
        return value

    @field_validator("date")
    @classmethod
    def real_date(cls, value: str | None) -> str | None:
        if value is not None and not is_date(value):
            raise ValueError("This date does not exist.")
        return value


class FactResponse(BaseModel):
    id: int
    document_id: int
    filename: str
    page_number: int
    date: str | None
    text: str
    quote: str
    # What the AI wrote, if the user corrected this fact.
    original: FactVersion | None = None


class TimelineDocument(BaseModel):
    document_id: int
    filename: str
    # "none" = not asked for yet; "unavailable" = the document itself isn't ready
    status: str
    done_parts: int = 0
    total_parts: int | None = None
    note: str | None = None


class TimelineResponse(BaseModel):
    # Whether reading a document sends its text to an outside AI service.
    uses_cloud: bool
    documents: list[TimelineDocument]
    facts: list[FactResponse]
