/**
 * Shared validation constants synchronized verbatim with firebase-blueprint.json and firestore.rules
 */
export const VALIDATION_LIMITS = {
  emailMax: 160,
  nameMax: 120,
  titleMax: 140,
  descriptionMax: 600,
  shortDescMax: 240,
  notesMax: 400,
  addressMax: 300,
  whatsappMax: 30,
  codeMax: 40,
  urlMax: 500,
  maxAmount: 1_000_000_000_000,
  maxDueAmount: 100_000_000_000,
  maxInitialBalance: 10_000_000_000_000,
} as const;

export const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const CODE_REGEX = /^[A-Za-z0-9-_]+$/;
export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim().toLowerCase();
  return (
    trimmed.length >= 5 &&
    trimmed.length <= VALIDATION_LIMITS.emailMax &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)
  );
}

export function isValidPositiveAmount(
  amount: number,
  max: number = VALIDATION_LIMITS.maxAmount
): boolean {
  return Number.isFinite(amount) && amount > 0 && amount <= max;
}

export function isValidSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.length > VALIDATION_LIMITS.urlMax) return false;
  return trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/');
}

export function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}
