import { getPremiumAvatar } from '../core/donate';
import { formatUsd, formatUsdUnit } from './gameEngine';

export interface ProfileShareCardParams {
  lang: 'ru' | 'en';
  playerName: string;
  clanTag?: string | null;
  avatar: string;
  careerTitle: string;
  leagueTitle: string;
  prestigeTitle?: string | null;
  seasonNumber: number;
  seasonRank: number;
  netWorth: number;
  seasonRoiPct: number;
  bestTradeUsd: number;
  day: number;
  streak: number;
  housingName: string;
  carName: string;
}

export interface TradePnlCardParams {
  lang: 'ru' | 'en';
  playerName: string;
  clanTag?: string | null;
  prestigeTitle?: string | null;
  referralCode?: string | null;
  coinId: string;
  kind: 'spot' | 'futures' | 'limit';
  side: 'buy' | 'sell' | 'long' | 'short';
  leverage?: number;
  closePrice: number;
  qty: number;
  pnlUsd: number;
  roiPct?: number | null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function trimText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function renderProfileShareCardBlob(
  params: ProfileShareCardParams,
  mimeType: 'image/png' | 'image/jpeg' = 'image/png'
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const W = 1080;
  const H = 620;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const en = params.lang === 'en';

  // Deep terminal backdrop gradient
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#070b16');
  bg.addColorStop(0.55, '#0c1324');
  bg.addColorStop(1, '#08171c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Ambient emerald & amber glows
  const glow1 = ctx.createRadialGradient(180, 120, 20, 180, 120, 420);
  glow1.addColorStop(0, 'rgba(16, 185, 129, 0.22)');
  glow1.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(930, 520, 20, 930, 520, 400);
  glow2.addColorStop(0, 'rgba(245, 158, 11, 0.18)');
  glow2.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // Subtle terminal grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
  ctx.lineWidth = 1;
  for (let gx = 48; gx < W; gx += 72) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 48; gy < H; gy += 72) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // Decorative background bullish trend curve
  const trendPts = [
    [60, 490],
    [190, 468],
    [310, 480],
    [440, 428],
    [570, 444],
    [710, 365],
    [840, 382],
    [980, 278],
    [1040, 248],
  ];
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(trendPts[0][0], trendPts[0][1]);
  for (let i = 1; i < trendPts.length; i++) {
    ctx.lineTo(trendPts[i][0], trendPts[i][1]);
  }
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.28)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.lineTo(1040, H);
  ctx.lineTo(60, H);
  ctx.closePath();
  const areaGrad = ctx.createLinearGradient(0, 250, 0, H);
  areaGrad.addColorStop(0, 'rgba(16, 185, 129, 0.14)');
  areaGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = areaGrad;
  ctx.fill();
  ctx.restore();

  // Outer card border
  drawRoundedRect(ctx, 24, 24, W - 48, H - 48, 30);
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top Header: Brand + Season Rank Badge
  ctx.font = '900 28px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#34d399';
  ctx.fillText('CRYPTOHOBO', 60, 86);

  ctx.font = '600 18px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(
    en ? 'Crypto Trader Simulator' : 'Симулятор криптотрейдера',
    262,
    85
  );

  // Season badge pill on top right
  const seasonLabel = en
    ? `SEASON #${params.seasonNumber}  |  TOP #${params.seasonRank}`
    : `СЕЗОН #${params.seasonNumber}  |  МЕСТО #${params.seasonRank}`;
  ctx.font = '800 18px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const badgeW = ctx.measureText(seasonLabel).width + 36;
  drawRoundedRect(ctx, W - 60 - badgeW, 54, badgeW, 44, 14);
  ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#fde68a';
  ctx.fillText(seasonLabel, W - 60 - badgeW + 18, 82);

  // Player Identity Row
  const avX = 60;
  const avY = 132;
  const avSize = 112;
  drawRoundedRect(ctx, avX, avY, avSize, avSize, 26);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
  ctx.lineWidth = 3;
  ctx.stroke();

  const premiumAvatar = getPremiumAvatar(params.avatar);
  const avatarImgSrc =
    premiumAvatar?.imageUrl ||
    (params.avatar.startsWith('/') ||
    params.avatar.startsWith('http') ||
    params.avatar.startsWith('data:')
      ? params.avatar
      : '');
  let drewAvatarImg = false;
  if (avatarImgSrc) {
    const img = await loadImage(avatarImgSrc);
    if (img) {
      ctx.save();
      drawRoundedRect(ctx, avX + 3, avY + 3, avSize - 6, avSize - 6, 23);
      ctx.clip();
      ctx.drawImage(img, avX + 3, avY + 3, avSize - 6, avSize - 6);
      ctx.restore();
      drewAvatarImg = true;
    }
  }
  if (!drewAvatarImg) {
    ctx.font = '56px system-ui, Apple Color Emoji, Segoe UI Emoji, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const glyph = premiumAvatar
      ? premiumAvatar.emoji
      : avatarImgSrc
        ? '👑'
        : params.avatar || '🥷';
    ctx.fillText(glyph, avX + avSize / 2, avY + avSize / 2 + 4);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  // Name + Clan Tag + Career + League
  const nameX = 196;
  const fullName = params.clanTag
    ? `${params.playerName} [${params.clanTag}]`
    : params.playerName;
  ctx.font = '900 44px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(trimText(ctx, fullName, W - nameX - 70), nameX, 182);

  ctx.font = '700 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#fbbf24';
  const subLine = params.prestigeTitle
    ? `${params.careerTitle}  |  ${params.leagueTitle}  |  👑 ${params.prestigeTitle}`
    : `${params.careerTitle}  |  ${params.leagueTitle}`;
  ctx.fillText(trimText(ctx, subLine, W - nameX - 70), nameX, 224);

  // 3 KPI Boxes
  const kpiY = 286;
  const kpiH = 166;
  const gap = 22;
  const kpiW = (W - 120 - gap * 2) / 3;

  const roiSign = params.seasonRoiPct >= 0 ? '+' : '';
  const kpis = [
    {
      label: en ? 'NET WORTH' : 'КАПИТАЛ',
      value: formatUsd(params.netWorth),
      sub: en
        ? `Best trade: ${params.bestTradeUsd > 0 ? `+${formatUsd(params.bestTradeUsd)}` : '$0'}`
        : `Лучший профит: ${params.bestTradeUsd > 0 ? `+${formatUsd(params.bestTradeUsd)}` : '$0'}`,
      accent: '#34d399',
      border: 'rgba(52, 211, 153, 0.35)',
    },
    {
      label: en ? 'SEASON ROI' : 'ROI СЕЗОНА',
      value: `${roiSign}${params.seasonRoiPct.toFixed(1)}%`,
      sub: en ? `League: ${params.leagueTitle}` : `Лига: ${params.leagueTitle}`,
      accent: params.seasonRoiPct >= 0 ? '#38bdf8' : '#fb7185',
      border:
        params.seasonRoiPct >= 0
          ? 'rgba(56, 189, 248, 0.35)'
          : 'rgba(251, 113, 133, 0.35)',
    },
    {
      label: en ? 'PROGRESS & STREAK' : 'ДЕНЬ И СЕРИЯ',
      value: en ? `Day ${params.day}` : `День ${params.day}`,
      sub: en ? `Login streak: ${params.streak}d` : `Серия входов: ${params.streak} дн.`,
      accent: '#fbbf24',
      border: 'rgba(251, 191, 36, 0.35)',
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = 60 + idx * (kpiW + gap);
    drawRoundedRect(ctx, x, kpiY, kpiW, kpiH, 22);
    ctx.fillStyle = 'rgba(7, 10, 18, 0.86)';
    ctx.fill();
    ctx.strokeStyle = kpi.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = '800 15px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(kpi.label, x + 22, kpiY + 38);

    ctx.font = '900 36px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = kpi.accent;
    ctx.fillText(trimText(ctx, kpi.value, kpiW - 44), x + 22, kpiY + 98);

    ctx.font = '600 16px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(trimText(ctx, kpi.sub, kpiW - 44), x + 22, kpiY + 138);
  });

  // Footer Assets & Brand Watermark
  const footY = 486;
  drawRoundedRect(ctx, 60, footY, W - 120, 74, 18);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.font = '700 20px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#e2e8f0';
  const assetsLine = `${params.housingName}  |  ${params.carName}`;
  ctx.fillText(trimText(ctx, assetsLine, W - 172), 86, footY + 44);

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, mimeType === 'image/jpeg' ? 0.9 : 0.95);
  });
}

export async function shareOrDownloadProfileCard(
  params: ProfileShareCardParams
): Promise<'shared' | 'downloaded' | 'error'> {
  try {
    const blob = await renderProfileShareCardBlob(params);
    if (!blob) return 'error';
    const file = new File([blob], 'cryptohobo-profile.png', { type: 'image/png' });
    const en = params.lang === 'en';
    const caption = en
      ? `My CryptoHobo profile: ${formatUsd(params.netWorth)} | ${params.careerTitle} (Season #${params.seasonNumber}, #${params.seasonRank})`
      : `Мой профиль в CryptoHobo: ${formatUsd(params.netWorth)} | ${params.careerTitle} (Сезон #${params.seasonNumber}, место #${params.seasonRank})`;

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          files: [file],
          title: 'CryptoHobo',
          text: caption,
        });
        return 'shared';
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return 'shared';
        }
        // Fallback to download below
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cryptohobo-profile.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    return 'downloaded';
  } catch {
    return 'error';
  }
}

export async function renderTradePnlCardBlob(
  params: TradePnlCardParams,
  mimeType: 'image/png' | 'image/jpeg' = 'image/png'
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const W = 1080;
  const H = 620;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const en = params.lang === 'en';
  const isProfit = params.pnlUsd >= 0;
  const primaryHex = isProfit ? '#34d399' : '#fb7185';
  const primaryGlow = isProfit ? 'rgba(16, 185, 129, 0.28)' : 'rgba(244, 63, 94, 0.26)';
  const secondaryGlow = params.prestigeTitle
    ? 'rgba(245, 158, 11, 0.22)'
    : isProfit
      ? 'rgba(56, 189, 248, 0.16)'
      : 'rgba(245, 158, 11, 0.14)';

  // Deep exchange backdrop
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#060a14');
  bg.addColorStop(0.55, '#0b1222');
  bg.addColorStop(1, isProfit ? '#071a18' : '#190b13');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Ambient glows
  const g1 = ctx.createRadialGradient(240, 290, 20, 240, 290, 440);
  g1.addColorStop(0, primaryGlow);
  g1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(900, 140, 20, 900, 140, 380);
  g2.addColorStop(0, secondaryGlow);
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  // Subtle terminal grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.055)';
  ctx.lineWidth = 1;
  for (let gx = 48; gx < W; gx += 68) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 48; gy < H; gy += 68) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // Stylized decorative candlesticks on right side
  const candleBars = isProfit
    ? [
        [690, 400, 355, 420, 345, true],
        [734, 360, 378, 392, 348, false],
        [778, 372, 315, 386, 300, true],
        [822, 320, 275, 336, 260, true],
        [866, 282, 302, 318, 266, false],
        [910, 296, 224, 308, 205, true],
        [954, 228, 174, 242, 152, true],
      ]
    : [
        [690, 180, 225, 242, 166, false],
        [734, 220, 204, 236, 190, true],
        [778, 212, 278, 295, 198, false],
        [822, 274, 318, 334, 258, false],
        [866, 312, 296, 328, 280, true],
        [910, 302, 372, 392, 288, false],
        [954, 368, 424, 444, 356, false],
      ];
  ctx.save();
  ctx.globalAlpha = 0.24;
  for (const [cx, o, c, lo, hi, up] of candleBars as Array<[number, number, number, number, number, boolean]>) {
    const col = up ? '#34d399' : '#fb7185';
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, hi);
    ctx.lineTo(cx, lo);
    ctx.stroke();
    ctx.fillStyle = col;
    drawRoundedRect(ctx, cx - 12, Math.min(o, c), 24, Math.max(12, Math.abs(c - o)), 4);
    ctx.fill();
  }
  ctx.restore();

  // Outer terminal frame
  drawRoundedRect(ctx, 24, 24, W - 48, H - 48, 30);
  ctx.strokeStyle = isProfit ? 'rgba(52, 211, 153, 0.42)' : 'rgba(251, 113, 133, 0.42)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header brand + mode tag
  ctx.font = '900 28px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#34d399';
  ctx.fillText('CRYPTOHOBO', 60, 84);

  ctx.font = '700 17px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(en ? 'VERIFIED TRADE PNL' : 'КАРТОЧКА СДЕЛКИ', 266, 83);

  const sideText =
    params.kind === 'futures'
      ? `${params.side === 'long' ? 'LONG' : 'SHORT'} ${params.leverage ? `×${params.leverage}` : ''}`
      : params.kind === 'limit'
        ? en
          ? `LIMIT ${params.side.toUpperCase()}`
          : `ЛИМИТ ${params.side === 'buy' ? 'BUY' : 'SELL'}`
        : `SPOT ${params.side.toUpperCase()}`;

  ctx.font = '800 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  const tagText = `${params.coinId}/USDT  |  ${sideText.trim()}`;
  const tagW = ctx.measureText(tagText).width + 36;
  drawRoundedRect(ctx, W - 60 - tagW, 52, tagW, 44, 14);
  ctx.fillStyle = isProfit ? 'rgba(16, 185, 129, 0.16)' : 'rgba(244, 63, 94, 0.16)';
  ctx.fill();
  ctx.strokeStyle = isProfit ? 'rgba(52, 211, 153, 0.5)' : 'rgba(251, 113, 133, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = isProfit ? '#a7f3d0' : '#fecdd3';
  ctx.fillText(tagText, W - 60 - tagW + 18, 80);

  // Pair Headline
  ctx.font = '900 50px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${params.coinId} / USDT`, 60, 178);

  // Hero PnL & ROI Block
  const sign = isProfit ? '+' : '-';
  const pnlBig = `${sign}${formatUsd(Math.abs(params.pnlUsd), Math.abs(params.pnlUsd) < 100 ? 2 : 0)}`;
  ctx.font = '900 94px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = primaryHex;
  ctx.fillText(trimText(ctx, pnlBig, 640), 60, 292);

  if (params.roiPct !== null && params.roiPct !== undefined && Number.isFinite(params.roiPct)) {
    const roiSign = params.roiPct >= 0 ? '+' : '';
    const roiStr = `ROI ${roiSign}${Math.abs(params.roiPct) >= 100 ? Math.round(params.roiPct) : params.roiPct.toFixed(1)}%`;
    ctx.font = '800 32px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = isProfit ? '#6ee7b7' : '#fda4af';
    ctx.fillText(roiStr, 62, 348);
  }

  // Deal Metadata Strip
  const metaY = 390;
  drawRoundedRect(ctx, 60, metaY, 580, 78, 18);
  ctx.fillStyle = 'rgba(7, 10, 18, 0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.font = '700 14px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(en ? 'CLOSE PRICE' : 'ЦЕНА ЗАКРЫТИЯ', 84, metaY + 28);
  ctx.fillText(en ? 'TRADER' : 'ТРЕЙДЕР', 330, metaY + 28);

  ctx.font = '800 24px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(trimText(ctx, formatUsdUnit(params.closePrice), 220), 84, metaY + 58);

  const traderLabel = params.clanTag ? `${params.playerName} [${params.clanTag}]` : params.playerName;
  ctx.font = '800 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(trimText(ctx, traderLabel, 290), 330, metaY + 58);

  // Footer with Prestige Rank & Bot Link / Referral Code
  const footY = 496;
  drawRoundedRect(ctx, 60, footY, W - 120, 68, 18);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fill();
  ctx.strokeStyle = params.prestigeTitle ? 'rgba(251, 191, 36, 0.35)' : 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.font = '700 19px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = params.prestigeTitle ? '#fde68a' : '#cbd5e1';
  const leftFoot = params.prestigeTitle
    ? `👑 ${params.prestigeTitle}`
    : en
      ? 'Play CryptoHobo | Live 24/7 Crypto Market'
      : 'Играй в CryptoHobo | Живой рынок 24/7';
  ctx.fillText(trimText(ctx, leftFoot, params.referralCode ? 640 : W - 168), 84, footY + 41);

  if (params.referralCode) {
    ctx.font = '800 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#34d399';
    ctx.textAlign = 'right';
    ctx.fillText(`CODE: ${params.referralCode}`, W - 84, footY + 41);
    ctx.textAlign = 'left';
  }

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, mimeType === 'image/jpeg' ? 0.9 : 0.95);
  });
}

export async function shareOrDownloadTradePnlCard(
  params: TradePnlCardParams
): Promise<'shared' | 'downloaded' | 'error'> {
  try {
    const blob = await renderTradePnlCardBlob(params);
    if (!blob) return 'error';
    const safeCoin = params.coinId.toLowerCase();
    const fileName = `cryptohobo-pnl-${safeCoin}.png`;
    const file = new File([blob], fileName, { type: 'image/png' });
    const sign = params.pnlUsd >= 0 ? '+' : '-';
    const caption =
      params.lang === 'en'
        ? `CryptoHobo PnL: ${sign}${formatUsd(Math.abs(params.pnlUsd))} on ${params.coinId}`
        : `CryptoHobo PnL: ${sign}${formatUsd(Math.abs(params.pnlUsd))} по ${params.coinId}`;

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          files: [file],
          title: 'CryptoHobo Trade PnL',
          text: caption,
        });
        return 'shared';
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return 'shared';
        }
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    return 'downloaded';
  } catch {
    return 'error';
  }
}

export type InviteShareCardKind = 'race' | 'race_lap' | 'mafia' | 'battleship' | 'referral';

export interface InviteShareCardParams {
  kind: InviteShareCardKind;
  lang: 'ru' | 'en';
  title: string;
  subtitle?: string;
  code?: string;
  heroValue?: string;
  badges?: string[];
  footerLeft?: string;
  footerRight?: string;
  fileName?: string;
  startParam?: string;
  buttonText?: string;
}

export function stripUrlsForCardCaption(text: string): string {
  return text
    .replace(/\n?\s*https:\/\/(?:t\.me|cryptohobo\.ru)\/[^\s]+/gi, '')
    .replace(/\n*[^\n]*:\s*$/g, (m) => (m.includes('━') ? m : ''))
    .replace(/\n*━+\s*$/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const INVITE_THEMES: Record<
  InviteShareCardKind,
  {
    bgEnd: string;
    primary: string;
    glowA: string;
    glowB: string;
    border: string;
    badgeBg: string;
    badgeText: string;
    icon: string;
    ruLabel: string;
    enLabel: string;
  }
> = {
  race: {
    bgEnd: '#0b1824',
    primary: '#f59e0b',
    glowA: 'rgba(245, 158, 11, 0.28)',
    glowB: 'rgba(20, 184, 166, 0.20)',
    border: 'rgba(251, 191, 36, 0.45)',
    badgeBg: 'rgba(245, 158, 11, 0.16)',
    badgeText: '#fde68a',
    icon: '🏎️',
    ruLabel: 'ГРАН-ПРИ · ПРИГЛАШЕНИЕ',
    enLabel: 'GRAND PRIX · INVITE',
  },
  race_lap: {
    bgEnd: '#1a1408',
    primary: '#fbbf24',
    glowA: 'rgba(251, 191, 36, 0.30)',
    glowB: 'rgba(16, 185, 129, 0.20)',
    border: 'rgba(251, 191, 36, 0.50)',
    badgeBg: 'rgba(251, 191, 36, 0.18)',
    badgeText: '#fef3c7',
    icon: '🏁',
    ruLabel: 'ГРАН-ПРИ · ЛУЧШИЙ КРУГ',
    enLabel: 'GRAND PRIX · LAP RECORD',
  },
  mafia: {
    bgEnd: '#1d0b14',
    primary: '#fb7185',
    glowA: 'rgba(244, 63, 94, 0.28)',
    glowB: 'rgba(139, 92, 246, 0.22)',
    border: 'rgba(251, 113, 133, 0.45)',
    badgeBg: 'rgba(244, 63, 94, 0.16)',
    badgeText: '#fecdd3',
    icon: '🎭',
    ruLabel: 'КРИПТО-МАФИЯ · СТОЛ',
    enLabel: 'CRYPTO MAFIA · TABLE',
  },
  battleship: {
    bgEnd: '#071b29',
    primary: '#38bdf8',
    glowA: 'rgba(56, 189, 248, 0.28)',
    glowB: 'rgba(14, 165, 233, 0.18)',
    border: 'rgba(56, 189, 248, 0.45)',
    badgeBg: 'rgba(14, 165, 233, 0.16)',
    badgeText: '#bae6fd',
    icon: '⚓',
    ruLabel: 'МОРСКОЙ БОЙ · ДУЭЛЬ 1×1',
    enLabel: 'BATTLESHIP · 1V1 DUEL',
  },
  referral: {
    bgEnd: '#071e19',
    primary: '#34d399',
    glowA: 'rgba(16, 185, 129, 0.28)',
    glowB: 'rgba(251, 191, 36, 0.20)',
    border: 'rgba(52, 211, 153, 0.45)',
    badgeBg: 'rgba(16, 185, 129, 0.16)',
    badgeText: '#a7f3d0',
    icon: '🎁',
    ruLabel: 'ПРИГЛАШЕНИЕ В ИГРУ',
    enLabel: 'FRIEND INVITE BONUS',
  },
};

export async function trySharePngCardFile(
  blob: Blob | null,
  fileName: string,
  title: string,
  text: string
): Promise<'shared' | 'aborted' | 'unsupported'> {
  if (!blob) return 'unsupported';
  try {
    const file = new File([blob], fileName, { type: 'image/png' });
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({ files: [file], title, text });
      return 'shared';
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'aborted';
    }
  }
  return 'unsupported';
}

export async function renderInviteShareCardBlob(
  params: InviteShareCardParams,
  mimeType: 'image/png' | 'image/jpeg' = 'image/png'
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const W = 1080;
  const H = 620;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const en = params.lang === 'en';
  const theme = INVITE_THEMES[params.kind];

  // Backdrop gradient
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#060a14');
  bg.addColorStop(0.55, '#0b1120');
  bg.addColorStop(1, theme.bgEnd);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Ambient glows
  const g1 = ctx.createRadialGradient(220, 160, 20, 220, 160, 440);
  g1.addColorStop(0, theme.glowA);
  g1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(900, 470, 20, 900, 470, 400);
  g2.addColorStop(0, theme.glowB);
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  // Theme-specific subtle decorative motif on right
  ctx.save();
  ctx.globalAlpha = 0.14;
  if (params.kind === 'race' || params.kind === 'race_lap') {
    // Checkered flag pattern
    const startX = 760;
    const startY = 110;
    const cell = 38;
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 7; c++) {
        if ((r + c) % 2 === 0) {
          ctx.fillStyle = theme.primary;
          ctx.fillRect(startX + c * cell, startY + r * cell, cell - 2, cell - 2);
        }
      }
    }
  } else if (params.kind === 'battleship') {
    // Radar rings + crosshair
    ctx.strokeStyle = theme.primary;
    ctx.lineWidth = 3;
    for (const rad of [65, 125, 185]) {
      ctx.beginPath();
      ctx.arc(865, 290, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(670, 290);
    ctx.lineTo(1040, 290);
    ctx.moveTo(865, 95);
    ctx.lineTo(865, 485);
    ctx.stroke();
  } else if (params.kind === 'mafia') {
    // Noir diamond deck silhouette
    ctx.strokeStyle = theme.primary;
    ctx.lineWidth = 4;
    drawRoundedRect(ctx, 760, 128, 175, 260, 22);
    ctx.stroke();
    drawRoundedRect(ctx, 815, 170, 175, 260, 22);
    ctx.stroke();
  } else {
    // Referral rising chart bars
    const heights = [90, 145, 120, 195, 250, 310];
    ctx.fillStyle = theme.primary;
    heights.forEach((h, i) => {
      drawRoundedRect(ctx, 735 + i * 48, 430 - h, 32, h, 8);
      ctx.fill();
    });
  }
  ctx.restore();

  // Outer card frame
  drawRoundedRect(ctx, 24, 24, W - 48, H - 48, 30);
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header brand + kind tag
  ctx.font = '900 28px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#34d399';
  ctx.fillText('CRYPTOHOBO', 60, 84);

  const label = en ? theme.enLabel : theme.ruLabel;
  ctx.font = '800 17px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const badgeW = ctx.measureText(label).width + 38;
  drawRoundedRect(ctx, W - 60 - badgeW, 52, badgeW, 44, 14);
  ctx.fillStyle = theme.badgeBg;
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = theme.badgeText;
  ctx.fillText(label, W - 60 - badgeW + 19, 80);

  // Icon badge
  drawRoundedRect(ctx, 60, 134, 92, 92, 24);
  ctx.fillStyle = 'rgba(7, 10, 18, 0.82)';
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = '48px system-ui, Apple Color Emoji, Segoe UI Emoji, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(theme.icon, 106, 184);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Main Title & Subtitle
  ctx.font = '900 44px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(trimText(ctx, params.title, 760), 174, 178);

  if (params.subtitle) {
    ctx.font = '700 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(trimText(ctx, params.subtitle, 760), 174, 218);
  }

  // Hero Value (Lap time, Code, Bonus)
  if (params.heroValue) {
    drawRoundedRect(ctx, 60, 266, 620, 128, 22);
    ctx.fillStyle = 'rgba(7, 10, 18, 0.86)';
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.font = '800 15px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillStyle = '#94a3b8';
    const heroCaption =
      params.kind === 'race_lap'
        ? en
          ? 'BEST LAP TIME'
          : 'ЛУЧШИЙ КРУГ'
        : params.kind === 'referral'
          ? en
            ? 'STARTER BONUS'
            : 'БОНУС ЗА ВХОД'
          : en
            ? 'ROOM CODE'
            : 'КОД КОМНАТЫ';
    ctx.fillText(heroCaption, 88, 304);

    ctx.font = '900 62px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = theme.primary;
    ctx.fillText(trimText(ctx, params.heroValue, 560), 88, 368);
  }

  // Info Pills Row
  if (Array.isArray(params.badges) && params.badges.length > 0) {
    let bx = 60;
    const by = params.heroValue ? 418 : 284;
    ctx.font = '700 18px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    for (const rawBadge of params.badges.slice(0, 4)) {
      const txt = trimText(ctx, rawBadge, 320);
      const bw = ctx.measureText(txt).width + 32;
      if (bx + bw > W - 60) break;
      drawRoundedRect(ctx, bx, by, bw, 46, 14);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#f1f5f9';
      ctx.fillText(txt, bx + 16, by + 29);
      bx += bw + 14;
    }
  }

  // Footer strip
  const footY = 496;
  drawRoundedRect(ctx, 60, footY, W - 120, 68, 18);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.80)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.font = '700 19px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#e2e8f0';
  const showCodeInFooter = Boolean(params.code) && params.code !== params.heroValue;
  const leftText =
    params.footerLeft ||
    (showCodeInFooter
      ? `${en ? 'Code' : 'Код'}: ${params.code}`
      : en
        ? 'Tap the button below to join'
        : 'Нажми кнопку ниже, чтобы зайти');
  ctx.fillText(trimText(ctx, leftText, params.footerRight ? 620 : W - 172), 86, footY + 41);

  if (params.footerRight) {
    ctx.font = '800 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = theme.primary;
    ctx.textAlign = 'right';
    ctx.fillText(params.footerRight, W - 86, footY + 41);
    ctx.textAlign = 'left';
  }

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, mimeType === 'image/jpeg' ? 0.9 : 0.95);
  });
}

export interface WeeklyPnlCardParams {
  lang: 'ru' | 'en';
  playerName: string;
  clanTag?: string | null;
  totalPnlUsd: number;
  greenDays: number;
  redDays: number;
  days: Array<{ label: string; pnlUsd: number }>;
  bestDayUsd?: number;
  dateRangeLabel?: string;
}

export async function renderWeeklyPnlCardBlob(
  params: WeeklyPnlCardParams,
  mimeType: 'image/png' | 'image/jpeg' = 'image/png'
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const W = 1080;
  const H = 620;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const en = params.lang === 'en';
  const isProfit = params.totalPnlUsd >= 0;
  const accent = isProfit ? '#34d399' : '#fb7185';
  const accentGlow = isProfit ? 'rgba(16, 185, 129, 0.24)' : 'rgba(244, 63, 94, 0.22)';

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#060a14');
  bg.addColorStop(0.55, '#0b1222');
  bg.addColorStop(1, isProfit ? '#071b18' : '#1b0b12');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(240, 210, 20, 240, 210, 460);
  glow.addColorStop(0, accentGlow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.055)';
  ctx.lineWidth = 1;
  for (let gx = 48; gx < W; gx += 68) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 48; gy < H; gy += 68) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // Frame
  drawRoundedRect(ctx, 24, 24, W - 48, H - 48, 30);
  ctx.strokeStyle = isProfit ? 'rgba(52, 211, 153, 0.4)' : 'rgba(251, 113, 133, 0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header
  ctx.font = '900 28px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#34d399';
  ctx.fillText('CRYPTOHOBO', 60, 84);

  const badgeText = en ? 'WEEKLY PNL RECAP' : 'ИТОГ НЕДЕЛИ · PNL';
  ctx.font = '800 17px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const bw = ctx.measureText(badgeText).width + 36;
  drawRoundedRect(ctx, W - 60 - bw, 52, bw, 44, 14);
  ctx.fillStyle = isProfit ? 'rgba(16, 185, 129, 0.16)' : 'rgba(244, 63, 94, 0.16)';
  ctx.fill();
  ctx.strokeStyle = isProfit ? 'rgba(52, 211, 153, 0.45)' : 'rgba(251, 113, 133, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = isProfit ? '#a7f3d0' : '#fecdd3';
  ctx.fillText(badgeText, W - 60 - bw + 18, 80);

  // Total PnL Hero
  const sign = isProfit ? '+' : '-';
  ctx.font = '700 18px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(
    params.dateRangeLabel || (en ? 'LAST 7 DAYS' : 'ПОСЛЕДНИЕ 7 ДНЕЙ'),
    60,
    144
  );

  ctx.font = '900 78px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = accent;
  ctx.fillText(
    trimText(ctx, `${sign}${formatUsd(Math.abs(params.totalPnlUsd), Math.abs(params.totalPnlUsd) < 100 ? 2 : 0)}`, 560),
    60,
    226
  );

  // Summary chips on top right
  const statsSummary = en
    ? `Green: ${params.greenDays}d  |  Red: ${params.redDays}d`
    : `В плюсе: ${params.greenDays} дн.  |  В минусе: ${params.redDays} дн.`;
  ctx.font = '700 20px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(statsSummary, 60, 268);

  if (typeof params.bestDayUsd === 'number' && params.bestDayUsd > 0) {
    ctx.font = '700 17px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillStyle = '#fbbf24';
    ctx.textAlign = 'right';
    ctx.fillText(
      en
        ? `Best day: +${formatUsd(params.bestDayUsd)}`
        : `Лучший день: +${formatUsd(params.bestDayUsd)}`,
      W - 60,
      268
    );
    ctx.textAlign = 'left';
  }

  // 7-day bar chart
  const chartX = 60;
  const chartY = 296;
  const chartW = W - 120;
  const chartH = 180;
  drawRoundedRect(ctx, chartX, chartY, chartW, chartH, 20);
  ctx.fillStyle = 'rgba(7, 10, 18, 0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const days = params.days.slice(-7);
  const maxAbs = Math.max(1, ...days.map((d) => Math.abs(d.pnlUsd)));
  const zeroY = chartY + chartH * 0.5;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(chartX + 24, zeroY);
  ctx.lineTo(chartX + chartW - 24, zeroY);
  ctx.stroke();

  const slotW = (chartW - 48) / Math.max(1, days.length);
  const barW = Math.min(72, slotW * 0.58);
  days.forEach((day, idx) => {
    const cx = chartX + 24 + idx * slotW + slotW / 2;
    const rawH = (Math.abs(day.pnlUsd) / maxAbs) * 56;
    const h = day.pnlUsd === 0 ? 4 : Math.max(10, rawH);
    const up = day.pnlUsd > 0;
    const neg = day.pnlUsd < 0;
    ctx.fillStyle = up ? '#34d399' : neg ? '#fb7185' : 'rgba(148,163,184,0.35)';
    const y = up ? zeroY - h : neg ? zeroY : zeroY - 2;
    drawRoundedRect(ctx, cx - barW / 2, y, barW, h, 8);
    ctx.fill();

    // Value label
    if (day.pnlUsd !== 0) {
      ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = up ? '#6ee7b7' : '#fda4af';
      ctx.textAlign = 'center';
      const valStr = `${up ? '+' : '-'}${Math.abs(day.pnlUsd) >= 1000 ? `${(Math.abs(day.pnlUsd) / 1000).toFixed(1)}k` : Math.round(Math.abs(day.pnlUsd))}`;
      ctx.fillText(valStr, cx, up ? y - 8 : y + h + 16);
    }

    // Day label
    ctx.font = '700 14px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'center';
    ctx.fillText(day.label, cx, chartY + chartH - 12);
    ctx.textAlign = 'left';
  });

  // Footer
  const footY = 496;
  drawRoundedRect(ctx, 60, footY, W - 120, 68, 18);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const traderLabel = params.clanTag ? `${params.playerName} [${params.clanTag}]` : params.playerName;
  ctx.font = '700 20px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(trimText(ctx, traderLabel, 560), 86, footY + 41);

  ctx.font = '700 17px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'right';
  ctx.fillText(en ? 'Crypto Trader Simulator' : 'Симулятор криптотрейдера', W - 86, footY + 41);
  ctx.textAlign = 'left';

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, mimeType === 'image/jpeg' ? 0.9 : 0.95);
  });
}
