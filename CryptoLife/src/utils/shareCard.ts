import { formatUsd } from './gameEngine';

export interface ProfileShareCardParams {
  lang: 'ru' | 'en';
  playerName: string;
  clanTag?: string | null;
  avatar: string;
  careerTitle: string;
  leagueTitle: string;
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
  params: ProfileShareCardParams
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

  const isImgAvatar =
    params.avatar.startsWith('/') ||
    params.avatar.startsWith('http') ||
    params.avatar.startsWith('data:');
  let drewAvatarImg = false;
  if (isImgAvatar) {
    const img = await loadImage(params.avatar);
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
    const glyph = isImgAvatar ? '👑' : params.avatar || '🥷';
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
  const subLine = `${params.careerTitle}  |  ${params.leagueTitle}`;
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
  ctx.fillText(trimText(ctx, assetsLine, 640), 86, footY + 44);

  ctx.font = '800 18px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#34d399';
  ctx.textAlign = 'right';
  ctx.fillText('cryptohobo.ru', W - 86, footY + 44);
  ctx.textAlign = 'left';

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png', 0.95);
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
