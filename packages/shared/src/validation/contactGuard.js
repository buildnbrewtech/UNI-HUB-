const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+\s*(?:@|\[at\]|\(at\))\s*[A-Z0-9.-]+\s*(?:\.|\[dot\]|\(dot\))\s*[A-Z]{2,}\b/i;
const URL_PATTERN = /\b(?:https?:\/\/|www\.|[a-z0-9-]+\.(?:com|in|org|net|co|io|me|ly)\b)/i;
const INDIAN_PHONE_PATTERN = /(?:\+?91[\s.\-/]*)?[6-9](?:[\s.\-/]*\d){9}\b/;
const INTL_OR_LANDLINE_PATTERN = /(?:\+\d{1,3}[\s.\-/]*\d(?:[\s.\-/]*\d){6,12}|\b0\d{2,4}[\s.\-/]+\d{6,8}\b)/;
const SOCIAL_HANDLE_PATTERN = /\b(?:whatsapp|whats\s*app|telegram|instagram|insta\s*id|call\s+me|contact\s+me\s+on|dm\s+me)\b/i;
const NUMBER_WORDS_PATTERN = /\b(?:(?:zero|one|two|three|four|five|six|seven|eight|nine|double|triple)[\s,-]+){5,}(?:zero|one|two|three|four|five|six|seven|eight|nine)\b/i;

/**
 * Checks whether free-form text contains phone numbers, emails, URLs, or messaging handles.
 */
export function detectContactDetails(value) {
  if (!value) return null;
  const text = String(value);

  if (EMAIL_PATTERN.test(text)) return 'Email addresses are not allowed in text';
  if (INDIAN_PHONE_PATTERN.test(text) || INTL_OR_LANDLINE_PATTERN.test(text) || NUMBER_WORDS_PATTERN.test(text)) {
    return 'Phone numbers are not allowed in text';
  }
  if (URL_PATTERN.test(text)) return 'External links and URLs are not allowed in text';
  if (SOCIAL_HANDLE_PATTERN.test(text)) return 'Direct contact or messaging handles are not allowed in text';

  return null;
}
