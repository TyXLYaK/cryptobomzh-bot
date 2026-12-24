import { handleBillingRoutes } from './routes/billingRoutes';
import { handleP2PRoutes } from './routes/p2pRoutes';
import {
  formatCompactPushText,
  formatCompactPushTitle,
  handleNotificationRoutes,
  normalizeNotifPrefs,
  notifyPlayerViaTelegramBot,
  resolveNotificationBucket,
  type NotificationPrefs,
} from './routes/fcmNotificationRoutes';
import {
  approveTelegramAuthLinkFromWebhook,
  handleAuthOAuthRoutes,
  resolveTelegramBotUsername,
} from './routes/authOAuthRoutes';
import {
  generateReferralCode,
  handleReferralRoutes,
  handleShareRoutes,
  normalizeReferralCode,
} from './routes/shareAndReferralRoutes';
import {
  handleTransferRoutes,
  resolvePeerServerBaseUrl,
  resolveServerRegionTag,
} from './routes/transferRoutes';
import { handleAccountLinkRoutes } from './routes/accountLinkRoutes';

export {
  approveTelegramAuthLinkFromWebhook,
  formatCompactPushText,
  formatCompactPushTitle,
  generateReferralCode,
  normalizeNotifPrefs,
  normalizeReferralCode,
  notifyPlayerViaTelegramBot,
  resolveNotificationBucket,
  resolvePeerServerBaseUrl,
  resolveServerRegionTag,
  resolveTelegramBotUsername,
  type NotificationPrefs,
};

export interface ExtraRoutesContext {
  req: Request;
  path: string;
  url: URL;
  origin: string | null;
  sendJson: (data: unknown, status?: number) => Response;
  readJson: (req: Request, maxBytes: number) => Promise<Record<string, unknown> | null>;
  authUserId: (req: Request) => number | null;
  isAdminUser: (uid: number | null) => boolean;
  botToken: string;
  webhookSecret?: string;
  allowedOrigins: string[];
  publicBaseUrl: string;
  googleClientId: string;
  googleClientSecret: string;
  marketSecret?: string;
  resendApiKey?: string;
  authEmailFrom?: string;
  isProduction?: boolean;
}

export async function handleExtraRoutes(ctx: ExtraRoutesContext): Promise<Response | null> {
  const {
    req,
    path,
    url,
    sendJson,
    readJson,
    authUserId,
    isAdminUser,
    botToken,
    webhookSecret = '',
    allowedOrigins,
    publicBaseUrl,
    googleClientId,
    googleClientSecret,
    marketSecret,
    resendApiKey,
    authEmailFrom,
    isProduction,
  } = ctx;

  // --- Rich Share Cards (Bot API 8.0) -------------------------------------
  const shareResponse = await handleShareRoutes({
    req,
    path,
    url,
    sendJson,
    readJson,
    authUserId,
    botToken,
    publicBaseUrl,
    resolveTelegramBotUsername,
  });
  if (shareResponse) return shareResponse;

  // --- APK / Mobile Notifications & Admin FCM Diagnostics -----------------
  const notifResponse = await handleNotificationRoutes({
    req,
    path,
    url,
    sendJson,
    readJson,
    authUserId,
    isAdminUser,
  });
  if (notifResponse) return notifResponse;

  // --- Auth providers, Account delete, Telegram deep-link, Google OAuth ---
  const authOAuthResponse = await handleAuthOAuthRoutes({
    req,
    path,
    url,
    sendJson,
    readJson,
    authUserId,
    isAdminUser,
    botToken,
    webhookSecret,
    allowedOrigins,
    publicBaseUrl,
    googleClientId,
    googleClientSecret,
  });
  if (authOAuthResponse) return authOAuthResponse;

  // --- Account Linking (Telegram <-> Google <-> Email on primary user_id) ---
  const accountLinkResponse = await handleAccountLinkRoutes({
    req,
    path,
    url,
    sendJson,
    readJson,
    authUserId,
    botToken,
    resolveTelegramBotUsername,
    publicBaseUrl,
    googleClientId,
    googleClientSecret,
    resendApiKey,
    authEmailFrom,
    isProduction,
  });
  if (accountLinkResponse) return accountLinkResponse;

  // --- Billing, Stars top-up, Robokassa, Promo codes, Ads -----------------
  const billingResponse = await handleBillingRoutes({
    req,
    path,
    sendJson,
    readJson,
    authUserId,
    isAdminUser,
    allowedOrigins,
    publicBaseUrl,
  });
  if (billingResponse) return billingResponse;

  // --- Cross-server transfer routes (admin-only + server-to-server secret) ---
  const transferResponse = await handleTransferRoutes({
    req,
    path,
    userId: authUserId(req),
    isAdminUser,
    publicBaseUrl,
    marketSecret,
    sendJson,
    readJson,
  });
  if (transferResponse) return transferResponse;

  // --- Authenticated referral and P2P routes ------------------------------
  const isAuthenticatedExtraRoute =
    path === '/api/referral/bind' ||
    path === '/api/referral/status' ||
    path.startsWith('/api/p2p/');
  if (!isAuthenticatedExtraRoute) return null;

  const userId = authUserId(req);
  if (!userId) return sendJson({ error: 'unauthorized' }, 401);

  const referralResponse = await handleReferralRoutes({
    req,
    path,
    userId,
    sendJson,
    readJson,
  });
  if (referralResponse) return referralResponse;

  return handleP2PRoutes({
    req,
    path,
    url,
    userId,
    sendJson,
    readJson,
    botToken,
    notifyPlayer: notifyPlayerViaTelegramBot,
    marketSecret,
  });
}
