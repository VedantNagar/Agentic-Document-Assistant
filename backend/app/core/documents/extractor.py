import logging

import pdfplumber
import pytesseract
from pdf2image import convert_from_path

from app.config import settings
from app.core.documents.failures import DAMAGED, UnreadableDocument

logger = logging.getLogger(__name__)


# Tell pytesseract where the binary is if it's not on PATH.
# On Linux/Mac this is usually unnecessary; on Windows it almost always is.
if settings.TESSERACT_CMD:
    pytesseract.pytesseract.tesseract_cmd = settings.TESSERACT_CMD


class ExtractionResult:
    """Holds the result for a single page."""

    def __init__(self, page_number: int, text: str, method: str):
        self.page_number = page_number  # 1-indexed
        self.text = text
        self.method = method            # "text_layer" or "ocr"


def extract_pages(pdf_path: str) -> list[ExtractionResult]:
    """
    Extract text from every page of a PDF.

    Strategy per page:
      1. Try pdfplumber (fast, lossless — reads the embedded text layer).
      2. If the page yields fewer than OCR_FALLBACK_THRESHOLD characters,
         it is probably a scanned image with no real text layer.
         Fall back to Tesseract OCR on a rasterised image of that page.

    Returns a list of ExtractionResult, one per page, in order.
    Raises an error if the file has no pages, is locked or is not a valid PDF;
    failures.explain() turns it into a reason for the user.
    """

    results: list[ExtractionResult] = []

    with pdfplumber.open(pdf_path) as pdf:
        total_pages = len(pdf.pages)

        if total_pages == 0:
            raise UnreadableDocument(DAMAGED)

        logger.info(f"Extracting {total_pages} pages from {pdf_path}")

        for page in pdf.pages:
            page_num = page.page_number  # pdfplumber uses 1-based numbering

            raw_text = page.extract_text() or ""
            # Strip whitespace to get the true character count —
            # a page of spaces/newlines is not "real" text.
            clean_text = raw_text.strip()

            if len(clean_text) >= settings.OCR_FALLBACK_THRESHOLD:
                results.append(ExtractionResult(
                    page_number=page_num,
                    text=raw_text,
                    method="text_layer"
                ))
                logger.debug(f"Page {page_num}: text layer ({len(clean_text)} chars)")

            else:
                # Text layer is empty or nearly empty — run OCR on this page.
                logger.debug(
                    f"Page {page_num}: text layer too short "
                    f"({len(clean_text)} chars), falling back to OCR"
                )
                ocr_text = _ocr_page(pdf_path, page_num)
                results.append(ExtractionResult(
                    page_number=page_num,
                    text=ocr_text,
                    method="ocr"
                ))

    return results


def _ocr_page(pdf_path: str, page_number: int) -> str:
    """
    Rasterise a single PDF page and run Tesseract OCR on it.

    We process one page at a time (first_page=last_page) to avoid loading
    the entire document as images — important for large PDFs on a laptop.
    """

    # pdf2image needs poppler_path on Windows; None is fine on Linux/Mac.
    poppler_path = settings.POPPLER_PATH or None

    images = convert_from_path(
        pdf_path,
        first_page=page_number,
        last_page=page_number,
        poppler_path=poppler_path,
        # 300 DPI gives Tesseract enough resolution without excessive memory use.
        dpi=300,
    )

    if not images:
        logger.warning(f"pdf2image returned no image for page {page_number}")
        return ""

    text = pytesseract.image_to_string(images[0], lang="eng")
    return text
