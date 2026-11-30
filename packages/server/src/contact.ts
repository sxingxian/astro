/** Common endings of web addresses. A short list, so ordinary sentences with a missing space still pass. */
const TLD = "com|net|org|io|co|sg|my|me|app|dev|info|biz|xyz|ai|us|uk|ly|gg|tv|link|site|online|store|shop|page|bio|to";
const LINK = new RegExp(`https?://|www\\.|\\b[a-z0-9-]+\\.(?:${TLD})(?![a-z])`, "i");
const PHONE = /(\d[\s().+-]*){7,}/;

/**
 * True when free text holds no way to reach someone: no email address, no phone-like run of 7+ digits, no link.
 * Readers and the people they read for only talk through Astro.
 */
export function noContact(text: string): boolean {
  return !text.includes("@") && !PHONE.test(text) && !LINK.test(text);
}
