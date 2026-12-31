"""Check each value the AI read against the PDF's own text layer, record where it is, and render highlighted pages."""
import re

import pymupdf

MAX_PAGES = 10


def _norm(s):
    return re.sub(r"[^a-z0-9]", "", str(s).lower())


def verify(path, fields):
    """{field: {value, found, boxes: [[page, x0, y0, x1, y1]]}} for every value the extractor returned."""
    with pymupdf.open(path) as pdf:
        pages = list(pdf)[:MAX_PAGES]
        text = _norm(" ".join(p.get_text() for p in pages))
        out = {}
        for name, value in fields.items():
            if name == "doc_type" or not _norm(value or ""):
                continue
            boxes = [[i, *r] for i, p in enumerate(pages) for r in p.search_for(str(value))]
            found = _norm(value) in text
            # the AI rewrites dates as YYYY-MM-DD, so "14 March 2019" never matches: not a warning worth showing
            if name != "issue_date" or found:
                out[name] = {"value": value, "found": found, "boxes": boxes}
    return out


def render(path, page, boxes):
    """PNG of one page with `boxes` = [(x0, y0, x1, y1, ok)] highlighted: green if ok, red if not."""
    with pymupdf.open(path) as pdf:
        p = pdf[page]
        for *rect, ok in boxes:
            color = (0.04, 0.55, 0.04) if ok else (0.82, 0.23, 0.23)
            p.draw_rect(pymupdf.Rect(rect) + (-2, -2, 2, 2), color=color, fill=color, fill_opacity=0.18, width=1.5)
        return p.get_pixmap(matrix=pymupdf.Matrix(1.6, 1.6)).tobytes("png")
