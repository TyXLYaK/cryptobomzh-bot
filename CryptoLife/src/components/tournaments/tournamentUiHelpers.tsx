import React from 'react';
import { Crown, Flame, Sparkles } from 'lucide-react';
import { BOOST_ID_TO_TICKET_ID, BOOST_VAULT_TICKET_BY_ID } from '../../core/boostVault';
import type {
  TournamentRewardTierDef,
  TournamentSummaryDto,
  TournamentTier,
} from '../../core/tournaments';
import { EnergyIcon, MentalIcon } from '../HudIcons';

export function fmtUsd(val: number): string {
  const n = Math.max(0, Number(val) || 0);
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

export function fmtSignedUsd(val: number): string {
  const n = Number(val) || 0;
  const abs = Math.abs(n);
  const formatted =
    abs >= 1_000_000
      ? `$${(abs / 1_000_000).toFixed(2)}M`
      : `$${Math.round(abs).toLocaleString('en-US')}`;
  if (n > 0) return `+${formatted}`;
  if (n < 0) return `-${formatted}`;
  return '$0';
}

export function fmtBracketRange(
  minWorth: number,
  maxWorthExclusive: number | null,
  en: boolean
): string {
  if (maxWorthExclusive === null) return `${fmtUsd(minWorth)}+`;
  if (minWorth <= 0) return en ? `up to ${fmtUsd(maxWorthExclusive)}` : `до ${fmtUsd(maxWorthExclusive)}`;
  return `${fmtUsd(minWorth)} – ${fmtUsd(maxWorthExclusive)}`;
}

export function fmtCountdown(endsAtIso: string, nowMs: number, en: boolean): string {
  const endMs = Date.parse(endsAtIso) || 0;
  const diff = Math.max(0, endMs - nowMs);
  if (diff <= 0) return en ? 'Finished' : 'Завершён';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) return en ? `${days}d ${hrs}h` : `${days}д ${hrs}ч`;
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

export function tierBadgeLabel(tier: TournamentTier, en: boolean): string {
  if (tier === 'rookie') return en ? 'Rookie' : 'Новички';
  if (tier === 'mid') return en ? 'Mid Class' : 'Средний класс';
  return en ? 'Whales' : 'Киты';
}

export function tierVisuals(tier: TournamentTier) {
  if (tier === 'rookie') {
    return {
      cardBg: 'bg-[linear-gradient(135deg,rgba(16,185,129,0.14)_0%,rgba(12,16,27,0.98)_56%,#0b0f1a_100%)]',
      cardHover: 'hover:border-emerald-400/55',
      border: 'border-emerald-500/30',
      headerBg: 'bg-[linear-gradient(135deg,rgba(16,185,129,0.16)_0%,rgba(12,16,27,0.98)_70%)]',
      iconBox: 'bg-emerald-500/18 border-emerald-400/45 shadow-[0_0_16px_rgba(16,185,129,0.18)]',
      icon: <Sparkles className="w-5 h-5 text-emerald-300 shrink-0" />,
      smallIcon: <Sparkles className="w-4 h-4 text-emerald-300 shrink-0" />,
      badge: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200',
      accentText: 'text-emerald-300',
      ctaBtn: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200',
    };
  }
  if (tier === 'mid') {
    return {
      cardBg: 'bg-[linear-gradient(135deg,rgba(56,189,248,0.14)_0%,rgba(12,16,27,0.98)_56%,#0b0f1a_100%)]',
      cardHover: 'hover:border-sky-400/55',
      border: 'border-sky-500/30',
      headerBg: 'bg-[linear-gradient(135deg,rgba(56,189,248,0.16)_0%,rgba(12,16,27,0.98)_70%)]',
      iconBox: 'bg-sky-500/18 border-sky-400/45 shadow-[0_0_16px_rgba(56,189,248,0.2)]',
      icon: <Flame className="w-5 h-5 text-sky-300 shrink-0" />,
      smallIcon: <Flame className="w-4 h-4 text-sky-300 shrink-0" />,
      badge: 'bg-sky-500/15 border-sky-400/35 text-sky-200',
      accentText: 'text-sky-300',
      ctaBtn: 'bg-sky-500/20 border-sky-400/45 text-sky-200',
    };
  }
  return {
    cardBg: 'bg-[linear-gradient(135deg,rgba(251,191,36,0.18)_0%,rgba(28,20,10,0.85)_48%,#0b0f1a_100%)]',
    cardHover: 'hover:border-amber-300/60',
    border: 'border-amber-400/35',
    headerBg: 'bg-[linear-gradient(135deg,rgba(251,191,36,0.18)_0%,rgba(12,16,27,0.98)_70%)]',
    iconBox: 'bg-amber-500/20 border-amber-300/50 shadow-[0_0_18px_rgba(251,191,36,0.24)]',
    icon: <Crown className="w-5 h-5 text-amber-300 shrink-0" />,
    smallIcon: <Crown className="w-4 h-4 text-amber-300 shrink-0" />,
    badge: 'bg-amber-500/15 border-amber-300/40 text-amber-200',
    accentText: 'text-amber-300',
    ctaBtn: 'bg-amber-500/20 border-amber-300/45 text-amber-200',
  };
}

export function rewardTierStyle(minRank: number) {
  if (minRank === 1) {
    return {
      box: 'bg-[linear-gradient(135deg,rgba(251,191,36,0.14)_0%,rgba(12,16,27,0.96)_65%)] border-amber-400/40',
      title: 'text-amber-200',
    };
  }
  if (minRank <= 3) {
    return {
      box: 'bg-[linear-gradient(135deg,rgba(148,163,184,0.14)_0%,rgba(12,16,27,0.96)_65%)] border-slate-400/35',
      title: 'text-slate-100',
    };
  }
  return {
    box: 'bg-[linear-gradient(135deg,rgba(217,119,6,0.12)_0%,rgba(12,16,27,0.96)_65%)] border-amber-700/40',
    title: 'text-amber-100/90',
  };
}

function renderBoostIcon(rawIcon: string, className = 'w-3.5 h-3.5 shrink-0'): React.ReactNode {
  if (rawIcon === '🧠') return <MentalIcon className={className} />;
  if (rawIcon === '⚡') return <EnergyIcon className={className} />;
  return <span className="leading-none">{rawIcon}</span>;
}

export function rewardBoostInfo(
  r: TournamentRewardTierDef,
  en: boolean
): { icon: React.ReactNode; title: string } | null {
  if (!r.boostId) return null;
  const ticketId = BOOST_ID_TO_TICKET_ID[r.boostId];
  const def = BOOST_VAULT_TICKET_BY_ID[ticketId];
  if (!def) return null;
  return {
    icon: renderBoostIcon(def.icon),
    title: en ? def.enTitle : def.ruTitle,
  };
}

export function ineligibleMessage(item: TournamentSummaryDto, en: boolean): string {
  switch (item.ineligibleReason) {
    case 'worth_too_high':
      return en
        ? `Capital exceeds bracket (${fmtUsd(item.maxWorthExclusive || 0)} max)`
        : `Капитал выше лимита лиги (до ${fmtUsd(item.maxWorthExclusive || 0)})`;
    case 'worth_too_low':
      return en
        ? `Requires at least ${fmtUsd(item.minWorth)}`
        : `Нужен капитал от ${fmtUsd(item.minWorth)}`;
    case 'no_clan':
      return en ? 'Join a clan first' : 'Вступите в клан';
    case 'clan_role_required':
      return en
        ? 'Leader, Deputy, or Recruiter only'
        : 'Заявить клан может Глава, Зам или Вербовщик';
    case 'clan_min_members':
      return en
        ? 'Requires at least 2 verified clan members'
        : 'Нужно минимум 2 участника в клане';
    case 'unverified':
      return en ? 'Account restricted by anti-cheat' : 'Доступ ограничен проверкой аккаунта';
    default:
      return en ? 'Sign in to register' : 'Войдите в аккаунт для участия';
  }
}

export function registerErrorText(err: string | undefined, en: boolean): string {
  switch (err) {
    case 'unauthorized':
      return en ? 'Sign in first' : 'Сначала войдите в аккаунт';
    case 'already_registered':
      return en ? 'Already registered' : 'Вы уже зарегистрированы';
    case 'worth_too_low':
      return en ? 'Capital too low for this tier' : 'Недостаточно капитала для этой лиги';
    case 'worth_too_high':
      return en ? 'Capital exceeds this tier cap' : 'Капитал превышает лимит этой лиги';
    case 'no_clan':
      return en ? 'Join a clan first' : 'Сначала вступите в клан';
    case 'clan_role_required':
      return en ? 'Clan officer role required' : 'Нужна роль Главы, Зама или Вербовщика';
    case 'clan_min_members':
      return en
        ? 'Clan needs at least 2 verified members'
        : 'В клане должно быть минимум 2 участника';
    case 'score_unverified':
      return en ? 'Account verification required' : 'Доступ ограничен проверкой аккаунта';
    case 'tournament_ended':
      return en ? 'Tournament has already ended' : 'Турнир уже завершился';
    default:
      return en ? 'Could not register right now' : 'Не удалось зарегистрироваться';
  }
}
