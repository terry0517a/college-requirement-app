"""The cells of an .xlsx sheet, with the standard library only."""
import io
import re
import xml.etree.ElementTree as ET
import zipfile

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
MAX_PART_BYTES = 200 * 1024 * 1024


def _part(book: zipfile.ZipFile, name: str) -> ET.Element:
    if book.getinfo(name).file_size > MAX_PART_BYTES:
        raise ValueError(f"{name} is too large")
    return ET.fromstring(book.read(name))


def _text(node: ET.Element) -> str:
    # <rPh> holds phonetic hints, which are not part of the cell
    return "".join(t.text or "" for part in node if part.tag != NS + "rPh" for t in part.iter(NS + "t")) if node.tag == NS + "si" \
        else "".join(t.text or "" for t in node.iter(NS + "t"))


def read_sheet(data: bytes, sheet: int = 1) -> list[dict[str, str]]:
    """Rows as {header: value}, the first row being the header. Empty cells are ''."""
    with zipfile.ZipFile(io.BytesIO(data)) as book:
        shared = [_text(si) for si in _part(book, "xl/sharedStrings.xml").findall(NS + "si")] \
            if "xl/sharedStrings.xml" in book.namelist() else []
        rows = []
        for row in _part(book, f"xl/worksheets/sheet{sheet}.xml").iter(NS + "row"):
            cells = {}
            for c in row.findall(NS + "c"):
                value = c.find(NS + "v")
                column = re.match("[A-Z]+", c.get("r")).group()
                if c.get("t") == "inlineStr":
                    cells[column] = _text(c)
                elif value is not None and value.text is not None:
                    cells[column] = shared[int(value.text)] if c.get("t") == "s" else value.text
            rows.append(cells)
    if not rows:
        return []
    header = {col: re.sub(r"\s+", "", name) for col, name in rows[0].items()}   # headers wrap differently each year
    return [{name: (r.get(col) or "").strip() for col, name in header.items()} for r in rows[1:] if r]
