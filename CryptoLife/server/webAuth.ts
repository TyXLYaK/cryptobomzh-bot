const encoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || !/^[a-f0-9]+$/i.test(hex) || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

const PBKDF2_ITERATIONS = 120_000;

export function normalizeWebEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase().slice(0, 120);
}

export function isValidWebEmail(email: string): boolean {
  return Boolean(email && email.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email));
}

export function isValidWebPassword(password: unknown): password is string {
  return typeof password === 'string' && password.length >= 8 && password.length <= 128;
}

export function sanitizeWebDisplayName(raw: unknown, emailFallback: string): string {
  const cleaned =
    typeof raw === 'string'
      ? raw
          .replace(/[\u0000-\u001F\u007F]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 32)
      : '';
  if (cleaned.length >= 2) return cleaned;
  const local = emailFallback.split('@')[0]?.replace(/[^a-zA-Z0-9а-яА-ЯёЁ _-]/g, '').trim().slice(0, 20) || '';
  return local.length >= 2 ? local : 'CryptoBum';
}

const RESERVED_NICKNAMES = new Set([
  'admin',
  'administrator',
  'moderator',
  'system',
  'support',
  'hidden trader',
  'админ',
  'администратор',
  'модератор',
  'система',
  'поддержка',
  'скрытый трейдер',
]);

export type NicknameValidationResult =
  | { ok: true; nickname: string }
  | {
      ok: false;
      error: 'nickname_too_short' | 'nickname_too_long' | 'nickname_invalid_chars' | 'nickname_reserved';
    };

export function validateAndNormalizeAccountNickname(raw: unknown): NicknameValidationResult {
  if (typeof raw !== 'string') return { ok: false, error: 'nickname_too_short' };
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 3) return { ok: false, error: 'nickname_too_short' };
  if (cleaned.length > 24) return { ok: false, error: 'nickname_too_long' };
  if (!/^[\p{L}\p{N} _.-]+$/u.test(cleaned)) {
    return { ok: false, error: 'nickname_invalid_chars' };
  }
  const alnumCount = (cleaned.match(/[\p{L}\p{N}]/gu) || []).length;
  if (alnumCount < 2) {
    return { ok: false, error: 'nickname_invalid_chars' };
  }
  if (RESERVED_NICKNAMES.has(cleaned.toLowerCase())) {
    return { ok: false, error: 'nickname_reserved' };
  }
  return { ok: true, nickname: cleaned };
}

export async function hashWebPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERATIONS },
    key,
    256
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

export async function verifyWebPassword(password: string, storedHash: string): Promise<boolean> {
  if (!password || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 1_000_000) return false;
  const salt = hexToBytes(parts[2]);
  const expected = hexToBytes(parts[3]);
  if (!salt || !expected || salt.length < 8 || expected.length !== 32) return false;
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as unknown as BufferSource, iterations },
    key,
    256
  );
  return constantTimeEqualBytes(new Uint8Array(bits), expected);
}

export const EMAIL_OTP_TTL_MS = 10 * 60_000;
export const EMAIL_OTP_COOLDOWN_MS = 60_000;
export const EMAIL_OTP_MAX_ATTEMPTS = 5;

export function normalizeLoginIdentifier(raw: unknown): { kind: 'email' | 'nickname'; value: string } | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim();
  if (!trimmed || trimmed.length > 120) return null;
  if (trimmed.includes('@')) {
    const email = normalizeWebEmail(trimmed);
    return isValidWebEmail(email) ? { kind: 'email', value: email } : null;
  }
  const nick = trimmed.replace(/\s+/g, ' ');
  if (nick.length < 3 || nick.length > 24) return null;
  return { kind: 'nickname', value: nick };
}

export function normalizeEmailOtpCode(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw).replace(/\D/g, '').slice(0, 6);
}

export function isValidEmailOtpCode(code: string): boolean {
  return /^\d{6}$/.test(code);
}

export function generateEmailOtpCode(): string {
  // Rejection sampling avoids modulo bias across 0..999999
  const maxUnbiased = 4_294_000_000;
  const buf = new Uint32Array(1);
  let val = 0;
  do {
    crypto.getRandomValues(buf);
    val = buf[0];
  } while (val >= maxUnbiased);
  return String(val % 1_000_000).padStart(6, '0');
}

export async function hashEmailOtpCode(email: string, code: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const saltHex = bytesToHex(salt);
  const payload = encoder.encode(`otp_v1:${normalizeWebEmail(email)}:${saltHex}:${code}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', payload));
  return `otp_sha256$${saltHex}$${bytesToHex(digest)}`;
}

export async function verifyEmailOtpCode(
  email: string,
  code: string,
  storedHash: string
): Promise<boolean> {
  if (!isValidEmailOtpCode(code) || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'otp_sha256') return false;
  const saltHex = parts[1];
  const expected = hexToBytes(parts[2]);
  if (!saltHex || saltHex.length < 16 || !expected || expected.length !== 32) return false;
  const payload = encoder.encode(`otp_v1:${normalizeWebEmail(email)}:${saltHex}:${code}`);
  const actual = new Uint8Array(await crypto.subtle.digest('SHA-256', payload));
  return constantTimeEqualBytes(actual, expected);
}
