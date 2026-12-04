// Spoken-language choices for transcription (Whisper codes). Keep in sync
// with backend/app/services/languages.py.
export const LANGUAGES = [
  ["ta", "Tamil"],
  ["en", "English"],
  ["hi", "Hindi"],
  ["te", "Telugu"],
  ["ml", "Malayalam"],
  ["kn", "Kannada"],
  ["mr", "Marathi"],
  ["bn", "Bengali"],
  ["gu", "Gujarati"],
  ["pa", "Punjabi"],
  ["ur", "Urdu"],
  ["ar", "Arabic"],
  ["fr", "French"],
  ["de", "German"],
  ["es", "Spanish"],
  ["ja", "Japanese"],
  ["ko", "Korean"],
  ["zh", "Chinese"],
];

const NAMES = Object.fromEntries(LANGUAGES);

export function languageName(code) {
  if (!code) return "";
  return NAMES[code.toLowerCase()] || code;
}
