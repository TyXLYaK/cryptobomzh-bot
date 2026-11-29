import { createHmac } from 'node:crypto';
import { describe, expect, test } from 'bun:test';
import { validateInitData } from './auth';

const BOT_TOKEN = '123456:test-bot-token';

function signedInitData(authDate: number): string {
  const params = new URLSearchParams();
  params.set('auth_date', String(authDate));
  params.set('query_id', 'AAEAAAE');
  params.set(
    'user',
    JSON.stringify({ id: 12345, username: 'player', first_name: 'Test', last_name: 'Player' })
  );
  const dataCheckString = [...params.entries()]
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('\n');
  const secret = createHmac('sha256', BOT_TOKEN).update('WebAppData').digest();
  const hash = createHmac('sha256', secret).update(dataCheckString).digest('hex');
  params.set('hash', hash);
  return params.toString();
}

describe('Telegram initData validation', () => {
  test('accepts valid signed data and maps the Telegram user', () => {
    const now = Date.now();
    const result = validateInitData(signedInitData(Math.floor(now / 1000)), BOT_TOKEN, now);
    expect(result).toEqual({ id: 12345, username: 'player', displayName: 'Test Player' });
  });

  test('rejects tampered user data', () => {
    const now = Date.now();
    const data = signedInitData(Math.floor(now / 1000)).replace('first_name%22%3A%22Test', 'first_name%22%3A%22Fake');
    expect(validateInitData(data, BOT_TOKEN, now)).toBeNull();
  });

  test('rejects expired and future-dated initData', () => {
    const now = Date.now();
    expect(validateInitData(signedInitData(Math.floor(now / 1000) - 86_401), BOT_TOKEN, now)).toBeNull();
    expect(validateInitData(signedInitData(Math.floor(now / 1000) + 60), BOT_TOKEN, now)).toBeNull();
  });

  test('rejects signatures from an incorrect bot token', () => {
    const now = Date.now();
    expect(validateInitData(signedInitData(Math.floor(now / 1000)), 'wrong-token', now)).toBeNull();
  });
});
