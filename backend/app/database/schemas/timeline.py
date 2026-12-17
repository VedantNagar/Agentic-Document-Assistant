from pydantic import BaseModel


class FactResponse(BaseModel):
    id: int
    document_id: int
    filename: str
    page_number: int
    date: str | None
    text: str
    quote: str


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
