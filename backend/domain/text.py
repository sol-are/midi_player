"""
Text decoding utilities for MIDI meta messages.
"""

import chardet


def decode_text_with_fallback(text: str | bytes | None) -> str:
    """
    Normalize MIDI meta text to a proper Unicode string.

    mido decodes every meta text with latin-1, so a Shift_JIS or UTF-8 byte
    sequence arrives as a str whose code points are the raw bytes. Such a str is
    always UTF-8 *encodable*, so the raw bytes must be recovered before the real
    encoding can be detected.
    """

    if text is None:
        return ""
    if not text:
        return "" if isinstance(text, bytes) else text

    if isinstance(text, str):
        try:
            raw = text.encode("latin-1")
        except UnicodeEncodeError:
            # Code points above U+00FF cannot come from a latin-1 decode: this is
            # genuine Unicode already, nothing to recover.
            return text
    else:
        raw = bytes(text)

    if raw.isascii():
        return raw.decode("ascii")

    for encoding in ("utf-8", "cp932"):
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            continue

    detected = chardet.detect(raw)
    encoding = detected.get("encoding")
    if encoding and (detected.get("confidence") or 0) > 0.7:
        try:
            return raw.decode(encoding)
        except (UnicodeDecodeError, LookupError):
            pass

    return raw.decode("latin-1", errors="replace")
