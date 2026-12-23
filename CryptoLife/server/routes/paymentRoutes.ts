import {
  db,
  withTransaction,
} from '../db';
import { DEV_MODE } from '../auth';
import {
  approveTelegramAuthLinkFromWebhook,
  resolvePeerServerBaseUrl,
  resolveServerRegionTag,
} from '../extraRoutes';
import { secretMatches } from './shared';
import {
  DONATE_CATALOG,
  getDonateSku,
} from '../../src/core/donate';
import { getSkuTgStarsPrice } from '../../src/core/promosAndAds';
import {
  extractPaddleTransactionCredit,
  parsePaddlePriceMap,
  verifyPaddleWebhookSignature,
} from '../webAuthAndPaddle';
import { applyCommand } from '../../src/core/commands';
import {
  hydrateState,
  type SavedCoin,
} from '../../src/core/save';
import { type GameState } from '../../src/types/game';

export interface PaymentRouteContext {
  req: Request;
  path: string;
  sendJson: (data: unknown, status?: number) => Response;
  readJson: (req: Request, maxBytes: number) => Promise<Record<string, unknown> | null>;
  authUserId: (req: Request) => number | null;
  botToken: string;
  webhookSecret: string;
  paddleApiKey: string;
  paddleWebhookSecret: string;
  paddleEnv: 'sandbox' | 'production';
  paddleCheckoutUrl: string;
  paddlePriceMapRaw: string;
}

export async function handlePaymentRoutes(ctx: PaymentRouteContext): Promise<Response | null> {
  const {
    req,
    path,
    sendJson,
    readJson,
    authUserId,
    botToken: BOT_TOKEN,
    webhookSecret: WEBHOOK_SECRET,
    paddleApiKey: PADDLE_API_KEY,
    paddleWebhookSecret: PADDLE_WEBHOOK_SECRET,
    paddleEnv: PADDLE_ENV,
    paddleCheckoutUrl: PADDLE_CHECKOUT_URL,
    paddlePriceMapRaw: PADDLE_PRICE_MAP_RAW,
  } = ctx;
      // --- telegram stars & paddle usd catalog ------------------------------
      if (path === '/api/stars/catalog' && req.method === 'GET') {
        return sendJson({
          paymentsEnabled: Boolean(BOT_TOKEN && !DEV_MODE),
          paddleEnabled: Boolean(PADDLE_API_KEY && PADDLE_WEBHOOK_SECRET),
          paddleEnv: PADDLE_ENV,
          items: DONATE_CATALOG,
        });
      }

      // --- telegram stars invoice creation ----------------------------------
      if (path === '/api/stars/create-invoice' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const banRes = await db.query<{ is_banned: boolean }>(
          `select is_banned from players where user_id = $1`,
          [uid]
        );
        if (banRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);

        const body = await readJson(req, 4_000);
        const skuId = typeof body?.skuId === 'string' ? body.skuId.trim() : '';
        const sku = getDonateSku(skuId);
        if (!sku) return sendJson({ ok: false, error: 'invalid_sku' }, 400);

        if (!BOT_TOKEN) {
          return sendJson({ ok: false, error: 'stars_not_configured' }, 503);
        }

        const payload = JSON.stringify({ skuId: sku.id, userId: uid });
        const tgRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/createInvoiceLink`, {
          method: 'POST',
          signal: AbortSignal.timeout(7_000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: sku.ruTitle,
            description: sku.ruDesc,
            payload,
            currency: 'XTR',
            prices: [{ label: sku.ruTitle, amount: getSkuTgStarsPrice(sku.stars) }],
          }),
        });
        const tgData = (await tgRes.json().catch(() => null)) as { ok?: boolean; result?: string } | null;
        if (!tgRes.ok || !tgData?.ok || typeof tgData.result !== 'string') {
          return sendJson({ ok: false, error: 'telegram_invoice_failed' }, 502);
        }

        return sendJson({ ok: true, invoiceUrl: tgData.result });
      }

      // --- telegram bot webhook (pre_checkout_query & successful_payment) ---
      if (path === '/api/telegram/webhook' && req.method === 'POST') {
        const providedSecret = req.headers.get('x-telegram-bot-api-secret-token') || '';
        if (!BOT_TOKEN || !WEBHOOK_SECRET || !secretMatches(providedSecret, WEBHOOK_SECRET)) {
          return sendJson({ error: 'forbidden' }, 403);
        }

        const update = await readJson(req, 64_000);
        if (!update) return sendJson({ error: 'invalid_update' }, 400);

        const preCheckout = update.pre_checkout_query as Record<string, unknown> | undefined;
        if (preCheckout && typeof preCheckout.id === 'string') {
          let valid = false;
          let errorMessage = 'Invalid order item or amount.';
          try {
            const meta = JSON.parse(String(preCheckout.invoice_payload || '{}')) as {
              skuId?: string;
              userId?: number;
            };
            const payerId = Number((preCheckout.from as Record<string, unknown> | undefined)?.id);
            const sku = typeof meta.skuId === 'string' ? getDonateSku(meta.skuId) : null;
            const userId = Number(meta.userId);
            const baseValid =
              Boolean(sku) &&
              preCheckout.currency === 'XTR' &&
              Number(preCheckout.total_amount) === (sku ? getSkuTgStarsPrice(sku.stars) : -1) &&
              Number.isSafeInteger(userId) &&
              userId > 0 &&
              payerId === userId;
            if (baseValid && sku) {
              const saveRes = await db.query<{ state: Partial<GameState>; coins: SavedCoin[] }>(
                `select state, coins from saves where user_id = $1`,
                [userId]
              );
              const existing = saveRes.rows[0];
              const hydrated = hydrateState(
                existing ? { state: existing.state, coins: existing.coins } : null
              );
              const dryRun = applyCommand(
                hydrated.state,
                {
                  type: 'applyVerifiedStarPurchase',
                  skuId: sku.id,
                  chargeId: `precheck_${preCheckout.id}`,
                  nowMs: Date.now(),
                },
                { coins: hydrated.coins }
              );
              if (dryRun.ok) {
                valid = true;
              } else {
                valid = false;
                errorMessage = dryRun.msg?.ru || 'Item already owned or daily limit reached.';
              }
            }
          } catch {
            valid = false;
          }
          await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerPreCheckoutQuery`, {
            method: 'POST',
            signal: AbortSignal.timeout(7_000),
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(
              valid
                ? { pre_checkout_query_id: preCheckout.id, ok: true }
                : {
                    pre_checkout_query_id: preCheckout.id,
                    ok: false,
                    error_message: errorMessage,
                  }
            ),
          });
          return sendJson({ ok: true });
        }

        const message = update.message as Record<string, unknown> | undefined;
        const msgText = typeof message?.text === 'string' ? message.text.trim() : '';
        if (msgText.startsWith('/start auth_')) {
          const rawCode = msgText.slice('/start auth_'.length).split(/\s+/)[0] || '';
          const fromUser = message?.from as Record<string, unknown> | undefined;
          const tgUid = Number(fromUser?.id);
          if (Number.isSafeInteger(tgUid) && tgUid > 0) {
            const first = typeof fromUser?.first_name === 'string' ? fromUser.first_name : '';
            const last = typeof fromUser?.last_name === 'string' ? fromUser.last_name : '';
            const uname = typeof fromUser?.username === 'string' ? fromUser.username : '';
            const dName = [first, last].filter(Boolean).join(' ').trim() || uname || 'CryptoBum';
            const codeRegion = rawCode.startsWith('ru_')
              ? 'ru'
              : rawCode.startsWith('eu_')
                ? 'eu'
                : null;
            const selfRegion = resolveServerRegionTag(process.env.PUBLIC_API_URL || '');
            let approved: { ok: boolean; status: string } = { ok: false, status: 'expired' };
            if (codeRegion && codeRegion !== selfRegion && WEBHOOK_SECRET) {
              const peerBase = resolvePeerServerBaseUrl(codeRegion);
              try {
                const bridgeRes = await fetch(`${peerBase}/api/auth/telegram-link/bridge-approve`, {
                  method: 'POST',
                  signal: AbortSignal.timeout(6_000),
                  headers: {
                    'Content-Type': 'application/json',
                    'x-telegram-bot-api-secret-token': WEBHOOK_SECRET,
                  },
                  body: JSON.stringify({
                    rawCode,
                    tgUserId: tgUid,
                    username: uname,
                    displayName: dName,
                  }),
                });
                const bridgeJson = (await bridgeRes.json().catch(() => null)) as {
                  ok?: boolean;
                  status?: string;
                } | null;
                if (bridgeRes.ok && bridgeJson?.ok) {
                  approved = { ok: true, status: bridgeJson.status || 'approved' };
                } else {
                  approved = await approveTelegramAuthLinkFromWebhook({
                    rawCode,
                    tgUserId: tgUid,
                    username: uname,
                    displayName: dName,
                  });
                }
              } catch {
                approved = await approveTelegramAuthLinkFromWebhook({
                  rawCode,
                  tgUserId: tgUid,
                  username: uname,
                  displayName: dName,
                });
              }
            } else {
              approved = await approveTelegramAuthLinkFromWebhook({
                rawCode,
                tgUserId: tgUid,
                username: uname,
                displayName: dName,
              });
            }
            const replyText = approved.ok
              ? '✅ Вход подтверждён! Возвращайся в приложение CryptoHobo — оно уже вошло в аккаунт.'
              : '⏳ Ссылка для входа устарела или уже использована. Запроси новую в приложении.';
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
              method: 'POST',
              signal: AbortSignal.timeout(6_000),
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chat_id: tgUid, text: replyText }),
            }).catch(() => null);
          }
          return sendJson({ ok: true });
        }

        if (/^\/start\s+(race|mafia|bs|ref)_[a-zA-Z0-9_-]{1,40}\b/.test(msgText)) {
          const startParam = msgText.slice('/start '.length).trim().split(/\s+/)[0] || '';
          const chatId = Number((message?.chat as Record<string, unknown> | undefined)?.id);
          if (Number.isSafeInteger(chatId) && chatId > 0 && startParam) {
            const webAppUrl = (process.env.WEB_APP_URL || 'https://cryptohobo.ru').replace(/\/+$/, '');
            const isRace = startParam.startsWith('race');
            const isMafia = startParam.startsWith('mafia_');
            const isBs = startParam.startsWith('bs_');
            const label = isRace
              ? '🏎️ Открыть гонку'
              : isMafia
                ? '🎭 Войти в Мафию'
                : isBs
                  ? '⚓ Открыть Морской бой'
                  : '🎁 Забрать бонус и играть';
            const intro = isRace
              ? '🏎️ Тебя пригласили в заезд CryptoHobo! Нажми кнопку ниже, чтобы сразу зайти в комнату:'
              : isMafia
                ? '🎭 Тебя зовут за стол Крипто-Мафии! Нажми кнопку ниже:'
                : isBs
                  ? '⚓ Тебе бросили вызов в Морской бой 1×1! Нажми кнопку ниже:'
                  : '🎁 Добро пожаловать в CryptoHobo! Нажми кнопку ниже, чтобы начать игру:';
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
              method: 'POST',
              signal: AbortSignal.timeout(6_000),
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: chatId,
                text: intro,
                reply_markup: {
                  inline_keyboard: [
                    [
                      {
                        text: label,
                        web_app: { url: `${webAppUrl}/?startapp=${encodeURIComponent(startParam)}` },
                      },
                    ],
                  ],
                },
              }),
            }).catch(() => null);
          }
          return sendJson({ ok: true });
        }

        const payment = message?.successful_payment as Record<string, unknown> | undefined;
        if (payment && payment.currency === 'XTR') {
          const chargeId = String(payment.telegram_payment_charge_id || '').trim();
          let meta: { skuId?: string; userId?: number } = {};
          try {
            meta = JSON.parse(String(payment.invoice_payload || '{}')) as {
              skuId?: string;
              userId?: number;
            };
          } catch {
            return sendJson({ error: 'invalid_payload' }, 400);
          }
          const payerId = Number((message?.from as Record<string, unknown> | undefined)?.id);
          const sku = typeof meta.skuId === 'string' ? getDonateSku(meta.skuId) : null;
          const userId = Number(meta.userId);
          if (
            chargeId &&
            sku &&
            Number.isSafeInteger(userId) &&
            userId > 0 &&
            payerId === userId &&
            Number(payment.total_amount) === getSkuTgStarsPrice(sku.stars)
          ) {
            await withTransaction(async (tx) => {
              await tx.query(
                `insert into players (user_id) values ($1) on conflict (user_id) do nothing`,
                [userId]
              );
              const inserted = await tx.query<{ charge_id: string }>(
                `insert into star_purchases (charge_id, user_id, sku_id, stars_amount)
                 values ($1, $2, $3, $4)
                 on conflict (charge_id) do nothing
                 returning charge_id`,
                [chargeId, userId, sku.id, getSkuTgStarsPrice(sku.stars)]
              );
              if (inserted.rows.length === 0) return;
              const saveRes = await tx.query<{ state: Partial<GameState>; coins: SavedCoin[] }>(
                `select state, coins from saves where user_id = $1 for update`,
                [userId]
              );
              const existing = saveRes.rows[0];
              const hydrated = hydrateState(
                existing ? { state: existing.state, coins: existing.coins } : null
              );
              const applied = applyCommand(
                hydrated.state,
                {
                  type: 'applyVerifiedStarPurchase',
                  skuId: sku.id,
                  chargeId,
                  nowMs: Date.now(),
                },
                { coins: hydrated.coins }
              );
              if (!applied.ok) return;
              let syncedStarsBalance = Number(applied.state.donate?.starsBalance) || 0;
              if (sku.starsCredit && sku.starsCredit > 0) {
                const pUpd = await tx.query<{ stars_balance: number }>(
                  `update players
                   set stars_balance = coalesce(stars_balance, 0) + $2,
                       updated_at = now()
                   where user_id = $1
                   returning stars_balance`,
                  [userId, sku.starsCredit]
                );
                if (pUpd.rows[0]) {
                  syncedStarsBalance = Math.max(0, Math.floor(Number(pUpd.rows[0].stars_balance) || 0));
                }
              } else {
                const pCur = await tx.query<{ stars_balance: number }>(
                  `select stars_balance from players where user_id = $1`,
                  [userId]
                );
                if (pCur.rows[0]) {
                  syncedStarsBalance = Math.max(0, Math.floor(Number(pCur.rows[0].stars_balance) || 0));
                }
              }
              const nextAdminRev = Math.max(0, Math.floor(Number(applied.state.adminRevision) || 0)) + 1;
              const nextSaveSeq = Math.max(0, Math.floor(Number(applied.state.saveSeq) || 0)) + 1;
              const nextWebhookState = {
                ...applied.state,
                adminRevision: nextAdminRev,
                saveSeq: nextSaveSeq,
                donate: {
                  ...applied.state.donate,
                  starsBalance: syncedStarsBalance,
                },
              };
              const coinsSnapshot = hydrated.coins.map((c) => ({
                id: c.id,
                price: c.price,
                prevPrice: c.prevPrice,
                history: c.history,
              }));
              await tx.query(
                `insert into saves (user_id, state, coins, updated_at)
                 values ($1, $2::jsonb, $3::jsonb, now())
                 on conflict (user_id) do update set
                   state = excluded.state, coins = excluded.coins, updated_at = now()`,
                [userId, JSON.stringify(nextWebhookState), JSON.stringify(coinsSnapshot)]
              );
            });
          }
        }

        return sendJson({ ok: true });
      }

      // --- paddle billing checkout creation ---------------------------------
      if (path === '/api/paddle/create-checkout' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const banRes = await db.query<{ is_banned: boolean }>(
          `select is_banned from players where user_id = $1`,
          [uid]
        );
        if (banRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        if (!PADDLE_API_KEY || !PADDLE_WEBHOOK_SECRET) {
          return sendJson({ ok: false, error: 'paddle_not_configured' }, 503);
        }

        const body = await readJson(req, 4_000);
        const skuId = typeof body?.skuId === 'string' ? body.skuId.trim() : '';
        const sku = getDonateSku(skuId);
        if (!sku) return sendJson({ ok: false, error: 'invalid_sku' }, 400);

        const saveRes = await db.query<{ state: Partial<GameState>; coins: SavedCoin[] }>(
          `select state, coins from saves where user_id = $1`,
          [uid]
        );
        const existing = saveRes.rows[0];
        const hydrated = hydrateState(existing ? { state: existing.state, coins: existing.coins } : null);
        const dryRun = applyCommand(
          hydrated.state,
          {
            type: 'applyVerifiedStarPurchase',
            skuId: sku.id,
            chargeId: `paddle_check_${Date.now()}`,
            nowMs: Date.now(),
          },
          { coins: hydrated.coins }
        );
        if (!dryRun.ok) {
          return sendJson({ ok: false, error: dryRun.msg?.ru || 'sku_not_eligible' }, 400);
        }

        const apiBase =
          PADDLE_ENV === 'production' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com';
        const priceMap = parsePaddlePriceMap(PADDLE_PRICE_MAP_RAW);
        const mappedPriceId = priceMap[sku.id];
        const itemPayload = mappedPriceId
          ? { quantity: 1, price_id: mappedPriceId }
          : {
              quantity: 1,
              price: {
                description: sku.enDesc || sku.ruDesc,
                name: sku.enTitle || sku.ruTitle,
                unit_price: {
                  amount: String(sku.usdCents),
                  currency_code: 'USD',
                },
                tax_mode: 'account_setting',
                product: {
                  name: `CryptoHobo: ${sku.enTitle || sku.ruTitle}`,
                  tax_category: 'standard',
                  description: sku.enDesc || sku.ruDesc,
                  type: 'custom',
                },
              },
            };

        const txPayload: Record<string, unknown> = {
          items: [itemPayload],
          collection_mode: 'automatic',
          custom_data: {
            userId: String(uid),
            skuId: sku.id,
            source: 'paddle',
          },
          ...(PADDLE_CHECKOUT_URL ? { checkout: { url: PADDLE_CHECKOUT_URL } } : {}),
        };

        const paddleRes = await fetch(`${apiBase}/transactions`, {
          method: 'POST',
          signal: AbortSignal.timeout(10_000),
          headers: {
            Authorization: `Bearer ${PADDLE_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(txPayload),
        });
        const paddleData = (await paddleRes.json().catch(() => null)) as {
          data?: { id?: string; checkout?: { url?: string | null } | null };
        } | null;
        if (!paddleRes.ok || !paddleData?.data?.id) {
          return sendJson({ ok: false, error: 'paddle_checkout_failed' }, 502);
        }

        return sendJson({
          ok: true,
          transactionId: String(paddleData.data.id),
          checkoutUrl:
            typeof paddleData.data.checkout?.url === 'string' ? paddleData.data.checkout.url : '',
          env: PADDLE_ENV,
          amountUsdCents: sku.usdCents,
        });
      }

      // --- paddle billing webhook (HMAC-SHA256 verified) --------------------
      if (path === '/api/paddle/webhook' && req.method === 'POST') {
        if (!PADDLE_WEBHOOK_SECRET) {
          return sendJson({ ok: false, error: 'paddle_not_configured' }, 503);
        }
        const declaredSize = Number(req.headers.get('content-length') || 0);
        if (declaredSize > 128_000) return sendJson({ error: 'payload_too_large' }, 413);
        const rawBody = await req.text();
        if (new TextEncoder().encode(rawBody).byteLength > 128_000) {
          return sendJson({ error: 'payload_too_large' }, 413);
        }
        const sigOk = await verifyPaddleWebhookSignature(
          req.headers.get('paddle-signature'),
          rawBody,
          PADDLE_WEBHOOK_SECRET
        );
        if (!sigOk) {
          return sendJson({ ok: false, error: 'invalid_paddle_signature' }, 403);
        }

        let eventBody: Record<string, unknown> | null = null;
        try {
          const parsed = JSON.parse(rawBody);
          eventBody =
            parsed && typeof parsed === 'object' && !Array.isArray(parsed)
              ? (parsed as Record<string, unknown>)
              : null;
        } catch {
          return sendJson({ ok: false, error: 'invalid_json' }, 400);
        }
        if (!eventBody) return sendJson({ ok: false, error: 'invalid_json' }, 400);

        const extracted = extractPaddleTransactionCredit(eventBody);
        if (extracted.kind === 'ignore') return sendJson({ ok: true, ignored: true });

        const sku = getDonateSku(extracted.skuId);
        if (!sku) return sendJson({ ok: true, ignored: true, reason: 'unknown_sku' });
        if (
          extracted.currency === 'USD' &&
          extracted.paidMinorUnits !== null &&
          extracted.paidMinorUnits < sku.usdCents
        ) {
          return sendJson({ ok: false, error: 'underpaid_transaction' }, 400);
        }

        const chargeId = `paddle_${extracted.transactionId}`;
        await withTransaction(async (tx) => {
          await tx.query(`insert into players (user_id) values ($1) on conflict (user_id) do nothing`, [
            extracted.userId,
          ]);
          const inserted = await tx.query<{ charge_id: string }>(
            `insert into star_purchases (charge_id, user_id, sku_id, stars_amount, provider, currency, amount_cents)
             values ($1, $2, $3, $4, 'paddle', $5, $6)
             on conflict (charge_id) do nothing
             returning charge_id`,
            [chargeId, extracted.userId, sku.id, sku.stars, extracted.currency.slice(0, 8), sku.usdCents]
          );
          if (inserted.rows.length === 0) return;
          const saveRes = await tx.query<{ state: Partial<GameState>; coins: SavedCoin[] }>(
            `select state, coins from saves where user_id = $1 for update`,
            [extracted.userId]
          );
          const existing = saveRes.rows[0];
          const hydrated = hydrateState(existing ? { state: existing.state, coins: existing.coins } : null);
          const applied = applyCommand(
            hydrated.state,
            {
              type: 'applyVerifiedStarPurchase',
              skuId: sku.id,
              chargeId,
              nowMs: Date.now(),
            },
            { coins: hydrated.coins }
          );
          if (!applied.ok) return;
          let syncedStarsBalance = Number(applied.state.donate?.starsBalance) || 0;
          if (sku.starsCredit && sku.starsCredit > 0) {
            const pUpd = await tx.query<{ stars_balance: number }>(
              `update players
               set stars_balance = coalesce(stars_balance, 0) + $2,
                   updated_at = now()
               where user_id = $1
               returning stars_balance`,
              [extracted.userId, sku.starsCredit]
            );
            if (pUpd.rows[0]) {
              syncedStarsBalance = Math.max(0, Math.floor(Number(pUpd.rows[0].stars_balance) || 0));
            }
          } else {
            const pCur = await tx.query<{ stars_balance: number }>(
              `select stars_balance from players where user_id = $1`,
              [extracted.userId]
            );
            if (pCur.rows[0]) {
              syncedStarsBalance = Math.max(0, Math.floor(Number(pCur.rows[0].stars_balance) || 0));
            }
          }
          const nextAdminRev = Math.max(0, Math.floor(Number(applied.state.adminRevision) || 0)) + 1;
          const nextSaveSeq = Math.max(0, Math.floor(Number(applied.state.saveSeq) || 0)) + 1;
          const nextWebhookState = {
            ...applied.state,
            adminRevision: nextAdminRev,
            saveSeq: nextSaveSeq,
            donate: {
              ...applied.state.donate,
              starsBalance: syncedStarsBalance,
            },
          };
          const coinsSnapshot = hydrated.coins.map((c) => ({
            id: c.id,
            price: c.price,
            prevPrice: c.prevPrice,
            history: c.history,
          }));
          await tx.query(
            `insert into saves (user_id, state, coins, updated_at)
             values ($1, $2::jsonb, $3::jsonb, now())
             on conflict (user_id) do update set
               state = excluded.state, coins = excluded.coins, updated_at = now()`,
            [extracted.userId, JSON.stringify(nextWebhookState), JSON.stringify(coinsSnapshot)]
          );
        });
        return sendJson({ ok: true });
      }
  return null;
}
