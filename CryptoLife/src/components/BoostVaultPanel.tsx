import React from 'react';
import { Clock, Package, Sparkles, Zap } from 'lucide-react';
import {
  BOOST_VAULT_CAPS,
  BOOST_VAULT_TICKETS,
  normalizeBoostVault,
} from '../core/boostVault';
import { getBoostRemainingMs } from '../core/donate';
import type { BoostVaultTicketId, GameState } from '../types/game';
import { getMaxFocus, getMaxStress } from '../utils/gameEngine';
import { useClockMs } from '../utils/clockStore';
import { EnergyIcon, MentalIcon } from './HudIcons';

interface BoostVaultPanelProps {
  state: GameState;
  nowMs?: number;
  compact?: boolean;
  onUseEnergy: () => void;
  onUseAntistress: () => void;
  onUseTicket: (ticketId: BoostVaultTicketId) => void;
}

function formatRemainingShort(ms: number, en: boolean): string {
  const totalMin = Math.max(1, Math.ceil(ms / 60_000));
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) {
    return en ? `${days}d ${hours}h` : `${days}д ${hours}ч`;
  }
  if (hours > 0) {
    return en ? `${hours}h ${mins}m` : `${hours}ч ${mins}м`;
  }
  return en ? `${mins}m` : `${mins}м`;
}

const ACCENT_STYLES: Record<
  'amber' | 'sky' | 'emerald' | 'indigo' | 'purple',
  { card: string; badge: string; btn: string }
> = {
  amber: {
    card: 'border-amber-500/35 bg-amber-950/15',
    badge: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
    btn: 'bg-amber-400 hover:bg-amber-300 text-slate-950',
  },
  emerald: {
    card: 'border-emerald-500/35 bg-emerald-950/15',
    badge: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
    btn: 'bg-emerald-500 hover:bg-emerald-400 text-slate-950',
  },
  sky: {
    card: 'border-sky-500/35 bg-sky-950/15',
    badge: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
    btn: 'bg-sky-400 hover:bg-sky-300 text-slate-950',
  },
  purple: {
    card: 'border-purple-500/35 bg-purple-950/15',
    badge: 'bg-purple-500/20 text-purple-200 border-purple-400/40',
    btn: 'bg-purple-400 hover:bg-purple-300 text-slate-950',
  },
  indigo: {
    card: 'border-indigo-500/35 bg-indigo-950/15',
    badge: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40',
    btn: 'bg-indigo-400 hover:bg-indigo-300 text-slate-950',
  },
};

export const BoostVaultPanel: React.FC<BoostVaultPanelProps> = ({
  state,
  nowMs: propNowMs,
  compact = false,
  onUseEnergy,
  onUseAntistress,
  onUseTicket,
}) => {
  const clockNowMs = useClockMs(15_000, propNowMs === undefined);
  const nowMs = propNowMs ?? clockNowMs;
  const en = state.lang === 'en';
  const vault = normalizeBoostVault(state.boostVault, nowMs);
  const maxFocus = getMaxFocus(state);
  const maxStress = getMaxStress(state);
  const missingFocus = Math.max(0, Math.round(maxFocus - state.focus));
  const missingStress = Math.max(0, Math.round(maxStress - state.stress));

  const dailyEnergyLeft = Math.max(0, BOOST_VAULT_CAPS.dailyEnergyLimit - vault.dailyEnergyUsed);
  const dailyStressLeft = Math.max(0, BOOST_VAULT_CAPS.dailyStressLimit - vault.dailyStressUsed);

  const nextEnergyStep = Math.min(
    BOOST_VAULT_CAPS.energyUseStep,
    missingFocus,
    vault.energyPool,
    dailyEnergyLeft
  );
  const nextStressStep = Math.min(
    BOOST_VAULT_CAPS.antistressUseStep,
    missingStress,
    vault.antistressPool,
    dailyStressLeft
  );

  const energyPct = Math.min(100, Math.round((vault.energyPool / BOOST_VAULT_CAPS.energyPool) * 100));
  const stressPct = Math.min(
    100,
    Math.round((vault.antistressPool / BOOST_VAULT_CAPS.antistressPool) * 100)
  );

  const activeBoostRows = BOOST_VAULT_TICKETS.map((def) => ({
    def,
    remMs: getBoostRemainingMs(state.donate, def.boostId, nowMs),
  })).filter((row) => row.remMs > 0);

  const ownedTickets = BOOST_VAULT_TICKETS.map((def) => ({
    def,
    count: vault.tickets[def.id] ?? 0,
    remMs: getBoostRemainingMs(state.donate, def.boostId, nowMs),
  })).filter((row) => row.count > 0);

  const energyDisabledReason =
    vault.energyPool <= 0
      ? en
        ? 'Empty'
        : 'Пусто'
      : missingFocus <= 0
        ? en
          ? 'Full'
          : 'Полная'
        : dailyEnergyLeft <= 0
          ? en
            ? 'Daily cap'
            : 'Лимит дня'
          : null;

  const stressDisabledReason =
    vault.antistressPool <= 0
      ? en
        ? 'Empty'
        : 'Пусто'
      : missingStress <= 0
        ? en
          ? 'Full'
          : 'Полная'
        : dailyStressLeft <= 0
          ? en
            ? 'Daily cap'
            : 'Лимит дня'
          : null;

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3'}>
      {/* Active Timed Boosts Banner */}
      {activeBoostRows.length > 0 && (
        <div className="rounded-xl bg-emerald-950/20 border border-emerald-500/30 p-2.5 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>{en ? 'Active right now' : 'Сейчас активно'}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {activeBoostRows.map(({ def, remMs }) => (
              <span
                key={def.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#070a12] border border-slate-700/80 text-[11px] font-mono-num text-slate-200"
              >
                <span>{def.icon}</span>
                <span className="font-semibold">
                  {en ? def.enTitle.replace(' (24h)', '') : def.ruTitle.replace(' (24ч)', '')}
                </span>
                <span className="text-emerald-300 font-bold">
                  {formatRemainingShort(remMs, en)}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Instant Reserves: Energy & Anti-Stress */}
      <div className="grid grid-cols-1 gap-2">
        {/* Energy Reserve */}
        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                <EnergyIcon className="w-4 h-4 shrink-0" />
                <span className="truncate">{en ? 'Energy Reserve' : 'Запас энергии'}</span>
              </div>
              <div className="text-[10px] text-slate-400 font-mono-num mt-0.5 inline-flex items-center gap-1">
                <span>
                  {en
                    ? `Today used: ${vault.dailyEnergyUsed}/${BOOST_VAULT_CAPS.dailyEnergyLimit}`
                    : `Лимит дня: ${vault.dailyEnergyUsed}/${BOOST_VAULT_CAPS.dailyEnergyLimit}`}
                </span>
                <EnergyIcon className="w-3 h-3 shrink-0" />
              </div>
            </div>
            <div className="text-right font-mono-num shrink-0 inline-flex items-center gap-0.5">
              <span className="text-sm font-extrabold text-white">{vault.energyPool}</span>
              <span className="text-[11px] text-slate-500">/{BOOST_VAULT_CAPS.energyPool}</span>
              <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
            </div>
          </div>

          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-[width] duration-300"
              style={{ width: `${energyPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-slate-400 leading-tight inline-flex items-center gap-1 flex-wrap">
              {nextEnergyStep > 0 ? (
                <>
                  <span>{en ? `Exact fill up to ${maxFocus}` : `Ровно до ${maxFocus}`}</span>
                  <EnergyIcon className="w-3 h-3 shrink-0" />
                  {!en && <span>, без потерь</span>}
                </>
              ) : missingFocus <= 0 ? (
                en ? 'Energy bar is full' : 'Шкала уже полная'
              ) : en ? (
                'Earn from Quests & Pass'
              ) : (
                'Копится из заданий и пропуска'
              )}
            </span>
            <button
              type="button"
              onClick={onUseEnergy}
              disabled={nextEnergyStep <= 0}
              className="min-h-[34px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-extrabold font-mono-num transition active:scale-[0.97] shrink-0 whitespace-nowrap inline-flex items-center gap-1"
            >
              {nextEnergyStep > 0 ? (
                <>
                  <span>+{nextEnergyStep}</span>
                  <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                </>
              ) : (
                energyDisabledReason
              )}
            </button>
          </div>
        </div>

        {/* Mental Calm Reserve */}
        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-sky-300">
                <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{en ? 'Calm Reserve' : 'Запас спокойствия'}</span>
              </div>
              <div className="text-[10px] text-slate-400 font-mono-num mt-0.5 inline-flex items-center gap-1">
                <span>
                  {en
                    ? `Today used: ${vault.dailyStressUsed}/${BOOST_VAULT_CAPS.dailyStressLimit}`
                    : `Лимит дня: ${vault.dailyStressUsed}/${BOOST_VAULT_CAPS.dailyStressLimit}`}
                </span>
                <MentalIcon className="w-3 h-3 shrink-0" />
              </div>
            </div>
            <div className="text-right font-mono-num shrink-0 inline-flex items-center gap-0.5">
              <span className="text-sm font-extrabold text-white">{vault.antistressPool}</span>
              <span className="text-[11px] text-slate-500">/{BOOST_VAULT_CAPS.antistressPool}</span>
              <MentalIcon className="w-3 h-3 shrink-0" />
            </div>
          </div>

          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-300 transition-[width] duration-300"
              style={{ width: `${stressPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-slate-400 leading-tight inline-flex items-center gap-1 flex-wrap">
              {nextStressStep > 0 ? (
                <>
                  <span>{en ? `Exact fill up to ${maxStress}` : `Ровно до ${maxStress}`}</span>
                  <MentalIcon className="w-3 h-3 shrink-0" />
                  {!en && <span>, без потерь</span>}
                </>
              ) : missingStress <= 0 ? (
                en ? 'Calm bar is full' : 'Шкала уже полная'
              ) : en ? (
                'Earn from Quests & Pass'
              ) : (
                'Копится из заданий и пропуска'
              )}
            </span>
            <button
              type="button"
              onClick={onUseAntistress}
              disabled={nextStressStep <= 0}
              className="min-h-[34px] px-3 rounded-lg bg-sky-400 hover:bg-sky-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-extrabold font-mono-num transition active:scale-[0.97] shrink-0 whitespace-nowrap inline-flex items-center gap-1"
            >
              {nextStressStep > 0 ? (
                <>
                  <span>+{nextStressStep}</span>
                  <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                </>
              ) : (
                stressDisabledReason
              )}
            </button>
          </div>
        </div>

        {/* Liquidation Shield Reserve */}
        <div className="rounded-xl bg-[#070a12] border border-cyan-500/30 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-300">
                <span>🛡️</span>
                <span className="truncate">
                  {en ? 'Liquidation Shield' : 'Щит ликвидации'}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 leading-snug mt-0.5">
                {en
                  ? 'Auto-triggers on futures liquidation: saves 50% margin & softens stress. Earned in Pass & 15m Sprint.'
                  : 'Срабатывает сам при ликвидации фьючерса: спасает 50% маржи и смягчает стресс. Даётся в Пропуске и Спринте 15м.'}
              </div>
            </div>
            <div className="text-right font-mono-num shrink-0">
              <span className="text-sm font-extrabold text-cyan-200">
                {vault.liquidationShields ?? 0}
              </span>
              <span className="text-[11px] text-slate-500">
                /{BOOST_VAULT_CAPS.liquidationShields}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Timed Boost & VIP Tickets */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>{en ? '24h Boost & VIP Tickets' : 'Билеты VIP и бустов (24ч)'}</span>
          </span>
          <span className="text-[10px] text-slate-500 font-mono-num">
            {ownedTickets.reduce((acc, r) => acc + r.count, 0)} {en ? 'pcs' : 'шт.'}
          </span>
        </div>

        {ownedTickets.length > 0 ? (
          <div className="space-y-1.5">
            {ownedTickets.map(({ def, count, remMs }) => {
              const st = ACCENT_STYLES[def.accent];
              const isRunning = remMs > 0;
              return (
                <div
                  key={def.id}
                  className={`rounded-xl border p-2.5 flex items-center justify-between gap-2.5 ${st.card}`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm leading-none">{def.icon}</span>
                      <span className="text-xs font-bold text-white truncate">
                        {en ? def.enTitle : def.ruTitle}
                      </span>
                      <span
                        className={`px-1.5 py-[1px] rounded-md border text-[10px] font-extrabold font-mono-num ${st.badge}`}
                      >
                        ×{count}/{def.maxStack}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-300/90 leading-snug">
                      {en ? def.enEffect : def.ruEffect}
                    </div>
                    {isRunning && (
                      <div className="text-[10px] text-emerald-300 font-mono-num font-bold">
                        {en
                          ? `Active: ${formatRemainingShort(remMs, en)} left`
                          : `Активен: ещё ${formatRemainingShort(remMs, en)}`}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onUseTicket(def.id)}
                    className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-extrabold transition active:scale-[0.97] shrink-0 whitespace-nowrap flex items-center gap-1 ${st.btn}`}
                  >
                    <Zap className="w-3 h-3 shrink-0" />
                    <span>
                      {isRunning
                        ? en
                          ? '+24h'
                          : '+24ч'
                        : en
                          ? 'Activate'
                          : 'Включить'}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl bg-[#070a12] border border-dashed border-slate-700/70 px-3 py-3 text-center space-y-1">
            <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-slate-300">
              <Package className="w-3.5 h-3.5 text-amber-300" />
              <span>{en ? 'No boost tickets yet' : 'Билетов пока нет'}</span>
            </div>
            <div className="text-[11px] text-slate-400 leading-snug">
              {en
                ? 'VIP days and 24h boosts from the Season Pass are stored here so timers only start when you activate them.'
                : 'Дни VIP и суточные бусты из Сезонного пропуска копятся здесь — таймер пойдёт только когда ты сам нажмёшь «Включить».'}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
