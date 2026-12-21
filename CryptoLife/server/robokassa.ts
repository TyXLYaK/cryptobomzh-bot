import { createHash, timingSafeEqual } from 'node:crypto';

export interface RobokassaReceiptItem {
  name: string;
  quantity: number;
  sum: number;
  payment_method: 'full_payment';
  payment_object: 'service';
  tax: 'none' | 'vat0' | 'vat10' | 'vat20' | 'vat110' | 'vat120';
}

export interface RobokassaReceipt {
  sno?: 'osn' | 'usn_income' | 'usn_income_outcome' | 'envd' | 'esn' | 'patent';
  items: RobokassaReceiptItem[];
}

export interface BuildRobokassaUrlParams {
  merchantLogin: string;
  password1: string;
  invId: number;
  outSumRub: number;
  description: string;
  userId: number;
  skuId: string;
  /** When provided, signed as Shp_src ('app' or 'web') so one SuccessURL/FailURL serves both APK and website. */
  returnToApp?: boolean;
  isTest?: boolean;
  email?: string;
  receipt?: RobokassaReceipt;
  culture?: 'ru' | 'en';
}

function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

export function formatRobokassaOutSum(amountRub: number): string {
  const safe = Math.max(0, Number(amountRub) || 0);
  return safe.toFixed(2);
}

/**
 * Formats and sorts all Shp_* parameters ascending by key name as required by Robokassa.
 */
export function buildSortedShpSuffix(params: Record<string, string | undefined>): string {
  const entries = Object.entries(params)
    .filter(([k, v]) => k.startsWith('Shp_') && typeof v === 'string')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (entries.length === 0) return '';
  return ':' + entries.map(([k, v]) => `${k}=${v}`).join(':');
}

/**
 * Builds a SHA-256 signed Robokassa payment redirect URL.
 * Formula (with optional Receipt & sorted Shp_* params):
 * MerchantLogin:OutSum:InvId[:Receipt]:Password1[:Shp_a=1:Shp_b=2]
 */
export function buildRobokassaPaymentUrl(p: BuildRobokassaUrlParams): string {
  const outSum = formatRobokassaOutSum(p.outSumRub);
  const invId = Math.max(1, Math.trunc(p.invId));
  const shp: Record<string, string> = {
    Shp_sku: p.skuId,
    Shp_user: String(p.userId),
  };
  if (typeof p.returnToApp === 'boolean') {
    shp.Shp_src = p.returnToApp ? 'app' : 'web';
  }
  const shpSuffix = buildSortedShpSuffix(shp);
  const receiptJson = p.receipt ? JSON.stringify(p.receipt) : undefined;

  const baseParts = [p.merchantLogin.trim(), outSum, String(invId)];
  if (receiptJson) baseParts.push(receiptJson);
  baseParts.push(p.password1);
  const signature = sha256Hex(`${baseParts.join(':')}${shpSuffix}`);

  const url = new URL('https://auth.robokassa.ru/Merchant/Index.aspx');
  url.searchParams.set('MerchantLogin', p.merchantLogin.trim());
  url.searchParams.set('OutSum', outSum);
  url.searchParams.set('InvId', String(invId));
  url.searchParams.set('Description', p.description.slice(0, 100));
  url.searchParams.set('SignatureValue', signature);
  url.searchParams.set('Culture', p.culture === 'en' ? 'en' : 'ru');
  url.searchParams.set('Encoding', 'utf-8');
  if (p.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())) {
    url.searchParams.set('Email', p.email.trim());
  }
  if (receiptJson) {
    url.searchParams.set('Receipt', receiptJson);
  }
  if (p.isTest) {
    url.searchParams.set('IsTest', '1');
  }
  for (const [k, v] of Object.entries(shp).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    url.searchParams.set(k, v);
  }
  return url.toString();
}

export interface VerifyRobokassaResultInput {
  password2: string;
  outSum: unknown;
  invId: unknown;
  signatureValue: unknown;
  params: Record<string, string>;
}

/**
 * Verifies Robokassa ResultURL webhook signature using Password2 and SHA-256 in constant time.
 * Formula: OutSum:InvId:Password2[:Shp_a=1:Shp_b=2]
 */
export function verifyRobokassaResultSignature(input: VerifyRobokassaResultInput): boolean {
  const outSum = typeof input.outSum === 'string' ? input.outSum.trim() : '';
  const invId = typeof input.invId === 'string' ? input.invId.trim() : '';
  const sigRaw = typeof input.signatureValue === 'string' ? input.signatureValue.trim() : '';

  if (!outSum || !/^\d+(\.\d{1,4})?$/.test(outSum)) return false;
  if (!invId || !/^\d{1,12}$/.test(invId)) return false;
  if (!/^[0-9a-f]{64}$/i.test(sigRaw)) return false;

  const shpSuffix = buildSortedShpSuffix(input.params);
  const expectedHex = sha256Hex(`${outSum}:${invId}:${input.password2}${shpSuffix}`);

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = Buffer.from(sigRaw.toLowerCase(), 'hex');
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Parses a Robokassa order identifier ("rk_42" or "42") into a positive safe integer invId.
 */
export function parseRobokassaInvId(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw > 0 && raw <= 2_147_483_647) {
    return raw;
  }
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^rk_/i, '');
  if (!/^\d{1,10}$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isSafeInteger(n) || n <= 0 || n > 2_147_483_647) return null;
  return n;
}
