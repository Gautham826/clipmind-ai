"""
Spoken-language choices for transcription, and transcript text clean-up.

Telling Whisper the language up front matters most for songs, music
backgrounds and the small "tiny"/"base" models: left to guess, they often
mistake Tamil for Telugu or Malayalam and write the words in English letters.
"""
import re
from typing import Optional

# Whisper language codes offered on the Upload page (Indian languages first).
LANGUAGES: dict[str, str] = {
    "ta": "Tamil",
    "en": "English",
    "hi": "Hindi",
    "te": "Telugu",
    "ml": "Malayalam",
    "kn": "Kannada",
    "mr": "Marathi",
    "bn": "Bengali",
    "gu": "Gujarati",
    "pa": "Punjabi",
    "ur": "Urdu",
    "ar": "Arabic",
    "fr": "French",
    "de": "German",
    "es": "Spanish",
    "ja": "Japanese",
    "ko": "Korean",
    "zh": "Chinese",
}


def normalize_language(value: Optional[str]) -> Optional[str]:
    """'ta' / 'TA' / '' / 'auto' -> 'ta' or None (auto-detect). Raises ValueError for unknown codes."""
    if value is None:
        return None
    code = value.strip().lower()
    if code in ("", "auto"):
        return None
    if code not in LANGUAGES:
        raise ValueError(f"Unsupported language '{value}'")
    return code


def language_name(code: Optional[str]) -> Optional[str]:
    if not code:
        return None
    return LANGUAGES.get(code.lower(), code)


# U+FFFD is what's left when Whisper emits half of a multi-byte character;
# the other ranges are invisible control characters (tabs/newlines are kept).
_JUNK = re.compile("[�\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]")
_SPACES = re.compile(r"[ \t]{2,}")


def clean_text(text: Optional[str]) -> str:
    if not text:
        return ""
    return _SPACES.sub(" ", _JUNK.sub("", text)).strip()
