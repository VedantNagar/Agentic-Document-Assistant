"""
Turns a technical error into a reason the user can act on.

"Failed" alone leaves people guessing, and "upload it again" is wrong advice
for a file with a password or a blank scan: the same file fails the same way.
So each reason says what to do, and whether trying again can help at all.
"""
from pdf2image.exceptions import PDFPageCountError, PDFSyntaxError as PopplerSyntaxError
from pdfminer.pdfdocument import PDFPasswordIncorrect
from pdfplumber.utils.exceptions import PdfminerException

PASSWORD = "This PDF is locked with a password. Save a copy without the password and upload that copy."
DAMAGED = "This PDF is damaged or incomplete. Check that it opens on your computer, or get a new copy, and upload that."
NO_TEXT = "No readable text was found. The pages may be blank, or the scan too faint. Upload a clearer scan."
MISSING = "The stored file is missing. Delete this entry and upload the file again."
SERVER = "Something went wrong on our side while reading this file. Your file is probably fine."
INTERRUPTED = "The server was restarted while this file was being read."


class UnreadableDocument(ValueError):
    """The file itself is the problem. The message is shown to the user."""


def explain(error: Exception) -> tuple[str, bool]:
    """The reason to show, and whether reading the same file again may work."""
    if isinstance(error, UnreadableDocument):
        return str(error), False
    if isinstance(error, FileNotFoundError):
        return MISSING, False
    if isinstance(error, PdfminerException):
        # pdfplumber puts the original error inside its own.
        cause = error.args[0] if error.args else None
        return (PASSWORD if isinstance(cause, PDFPasswordIncorrect) else DAMAGED), False
    if isinstance(error, (PDFPageCountError, PopplerSyntaxError)):
        return DAMAGED, False
    # Anything else (memory, a missing program, the database) is ours. The
    # error text stays in the log: it can contain paths and means nothing here.
    return SERVER, True
