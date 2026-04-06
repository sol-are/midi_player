"""
Text decoding utilities for MIDI meta messages.
"""

import chardet


def decode_text_with_fallback(text: str | bytes) -> str:
    """
    Normalize MIDI meta text to UTF-8.
    """

    if not text:
        return "" if text is None else text  # type: ignore[return-value]

    try:
        if isinstance(text, str):
            text.encode("utf-8")
            return text
    except UnicodeEncodeError:
        pass

    if isinstance(text, str):
        text_bytes = text.encode("latin-1", errors="ignore")
    else:
        text_bytes = text

    detected = chardet.detect(text_bytes)
    encoding = detected.get("encoding")
    confidence = detected.get("confidence", 0)

    candidates = []
    if encoding and confidence > 0.7:
        candidates.append(encoding)
    candidates.extend(["shift_jis", "utf-8", "latin-1"])

    for candidate in candidates:
        try:
            return text_bytes.decode(candidate)
        except (UnicodeDecodeError, LookupError):
            continue

    return text_bytes.decode("latin-1", errors="replace")


