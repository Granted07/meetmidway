export const CODE_LENGTH = 5;
// No 0/O or 1/I, so a code read aloud or typed from a screenshot isn't misread.
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function generateCode(): string {
  const bytes = new Uint8Array(CODE_LENGTH);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("");
}

export const cleanCode = (text: string): string =>
  text.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LENGTH);

export const isValidCode = (code: string): boolean => /^[A-Z0-9]{5}$/.test(code);

// Pulls the code out of a pasted invite link ("https://site/s/K7P2M") or a bare code.
export function extractCode(text: string): string {
  const link = /\/s\/([A-Za-z0-9]{5})(?:[/?#]|$)/.exec(text);
  return cleanCode(link ? link[1] : text);
}

export const sessionPath = (code: string, host = false): string =>
  `/s/${code}${host ? "?host=1" : ""}`;

export const inviteUrl = (code: string): string => `${window.location.origin}/s/${code}`;