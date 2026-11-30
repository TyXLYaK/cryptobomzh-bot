import React, { useState } from 'react';
import {
  Shield,
  Users,
  Crown,
  Coins,
  Sparkles,
  MessageSquare,
  Swords,
  Clock,
  ArrowRight,
  Check,
  LogOut,
  EyeOff,
  Lock,
} from 'lucide-react';
import { CLAN_UPGRADES, I18N, SYNDICATES } from '../data/gameData';
import { ConfirmDialog } from './ConfirmDialog';
import { AvatarDisplay } from './AvatarDisplay';
import type { Coin, GameState, CoinId } from '../types/game';
import {
  formatDurationHhMmSs,
  formatMmSs,
  formatUsd,
  getClanLevelProgress,
  getClanRoster,
  getPlayerClanRole,
  getPlayerSyndicateInfo,
  getSyndicateLeaderboard,
  getUtcDayCountdown,
  getWhaleWaveState,
  hasClan,
} from '../utils/gameEngine';

interface ClanPanelProps {
  state: GameState;
  coins: Coin[];
  playerName: string;
  nowMs: number;
  onJoinSyndicate: (syndicateId: string) => void;
  onLeaveSyndicate: () => void;
  onCreateSyndicate: (tag: string, name: string, icon: string) => void;
  onContributeClan: (amountUsd: number) => void;
  onBuyClanUpgrade: (upgradeId: string) => void;
  onOpenClanChat: () => void;
  onJumpToWhale: (coinId: CoinId) => void;
}

const SYNDICATE_ICONS = ['🚀', '🐋', '⚡', '🤝', '🐺', '💎'];
const DONATE_PRESETS = [25, 50, 100, 250];

export const ClanPanel: React.FC<ClanPanelProps> = ({
  state,
  playerName,
  nowMs,
  onJoinSyndicate,
  onLeaveSyndicate,
  onCreateSyndicate,
  onContributeClan,
  onBuyClanUpgrade,
  onOpenClanChat,
  onJumpToWhale,
}) => {
  const t = I18N[state.lang];
  const inClan = hasClan(state);
  const cooldownLeftMs = Math.max(0, (state.clanCooldownUntilMs || 0) - nowMs);
  const isOnCooldown = !inClan && cooldownLeftMs > 0;
  const cooldownText = formatDurationHhMmSs(cooldownLeftMs, state.lang);

  const [customTag, setCustomTag] = useState(state.customSyndicate?.tag || '');
  const [customName, setCustomName] = useState(state.customSyndicate?.name || '');
  const [customIcon, setCustomIcon] = useState(state.customSyndicate?.icon || '🐺');
  const [clanView, setClanView] = useState<'hq' | 'roster' | 'war' | 'browse'>(() =>
    inClan ? 'hq' : 'browse'
  );
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);

  const mySyndicate = getPlayerSyndicateInfo(state);
  const clanLv = getClanLevelProgress(state.clanXp || 0);
  const clanRole = getPlayerClanRole(state);
  const clanRoster = getClanRoster(state, playerName, nowMs);
  const syndicateRows = getSyndicateLeaderboard(state, nowMs);
  const mySyndicateRank = inClan ? syndicateRows.findIndex((r) => r.isPlayerSyndicate) + 1 : 0;
  const utcDaily = getUtcDayCountdown(nowMs);
  const whale = getWhaleWaveState(nowMs);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inClan || isOnCooldown) return;
    onCreateSyndicate(customTag, customName, customIcon);
    setClanView('hq');
  };

  return (
    <div className="screen-enter space-y-3">
      {/* Active Clan or Free-Agent Hero Card */}
      <div
        data-tour="social-join"
        className={`rounded-2xl bg-[#0c101b] border p-3.5 space-y-3 ${
          inClan ? 'border-sky-500/35' : 'border-slate-800/90'
        }`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl border flex items-center justify-center text-2xl shrink-0 ${
                inClan
                  ? 'bg-sky-500/15 border-sky-400/40'
                  : 'bg-slate-900 border-slate-700/80'
              }`}
            >
              {mySyndicate.icon}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                {inClan && mySyndicate.tag && (
                  <span className="text-xs font-extrabold text-amber-300 font-mono-num">
                    [{mySyndicate.tag}]
                  </span>
                )}
                <span className="text-sm font-extrabold text-white truncate">
                  {state.lang === 'en' ? mySyndicate.enName : mySyndicate.ruName}
                </span>
              </div>
              <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-400 flex-wrap">
                {inClan ? (
                  <>
                    <span className="text-sky-300 font-semibold">
                      {t.clanLevelLabel} {clanLv.current.level} ·{' '}
                      {state.lang === 'en' ? clanLv.current.enTitle : clanLv.current.ruTitle}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-300 font-medium">
                      {state.lang === 'en' ? clanRole.en : clanRole.ru}
                    </span>
                  </>
                ) : isOnCooldown ? (
                  <span className="text-amber-300 font-mono-num font-semibold">
                    {state.lang === 'en'
                      ? `Rejoin cooldown: ${cooldownText}`
                      : `Ожидание перед вступлением: ${cooldownText}`}
                  </span>
                ) : (
                  <span>
                    {state.lang === 'en'
                      ? 'Free agent · Ready to join or found a clan'
                      : 'Свободный агент · Можно вступить в клан или создать свой'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {inClan && (
            <button
              type="button"
              onClick={onOpenClanChat}
              className="relative h-9 px-3 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-400/45 text-indigo-100 text-xs font-bold flex items-center gap-1.5 shrink-0 transition whitespace-nowrap"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{t.openClanChatBtn}</span>
              {state.unreadClanChat && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              )}
            </button>
          )}
        </div>

        {/* Clan XP Bar & Key Stats (when in a clan) */}
        {inClan && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400">
              <span>
                XP: <strong className="text-sky-300">{state.clanXp}</strong>
                {clanLv.next ? ` / ${clanLv.next.minXp}` : ' (MAX)'}
              </span>
              <span>
                {t.clanTreasuryLabel}:{' '}
                <strong className="text-emerald-400">{formatUsd(state.clanTreasury, 0)}</strong>
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-400 via-indigo-400 to-emerald-400 transition-all"
                style={{ width: `${clanLv.progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* 24h Cooldown Banner when clanless */}
        {isOnCooldown && (
          <div className="rounded-xl bg-amber-950/30 border border-amber-500/35 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0 text-amber-100">
              <Clock className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="leading-snug">
                {state.lang === 'en'
                  ? 'You left your previous clan. Wait 24h before joining or creating a new one.'
                  : 'Ты вышел из клана. Вступить в новый или создать свой можно через сутки.'}
              </span>
            </div>
            <span className="font-mono-num font-extrabold text-amber-300 shrink-0 whitespace-nowrap">
              {cooldownText}
            </span>
          </div>
        )}

        {/* 4-Way Clan Sub-Navigation */}
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/80">
          <button
            type="button"
            onClick={() => setClanView('hq')}
            className={`min-h-[36px] px-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
              clanView === 'hq'
                ? 'bg-sky-500/20 border border-sky-400/45 text-sky-200'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Shield className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t.clanSubHq}</span>
          </button>
          <button
            type="button"
            onClick={() => setClanView('roster')}
            className={`min-h-[36px] px-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
              clanView === 'roster'
                ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-200'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t.clanSubRoster}</span>
          </button>
          <button
            type="button"
            onClick={() => setClanView('war')}
            className={`min-h-[36px] px-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
              clanView === 'war'
                ? 'bg-amber-500/20 border border-amber-400/45 text-amber-200'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Swords className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {mySyndicateRank > 0 ? `${t.clanSubWar} #${mySyndicateRank}` : t.clanSubWar}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setClanView('browse')}
            className={`min-h-[36px] px-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
              clanView === 'browse'
                ? 'bg-indigo-500/20 border border-indigo-400/45 text-indigo-200'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Crown className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t.clanSubBrowse}</span>
          </button>
        </div>
      </div>

      {/* SUBVIEW 1: CLAN HQ */}
      {clanView === 'hq' && (
        inClan ? (
          <div className="space-y-3">
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
              <div className="text-xs text-slate-300 leading-relaxed">
                {state.lang === 'en' ? mySyndicate.enMotto : mySyndicate.ruMotto}
              </div>
              <div className="flex items-center gap-2 flex-wrap text-xs">
                <span className="text-emerald-300 font-semibold">
                  {state.lang === 'en' ? mySyndicate.bonusEn : mySyndicate.bonusRu}
                </span>
                {clanLv.current.pnlMultBonus > 0 && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-sky-300 font-semibold font-mono-num">
                      +{Math.round(clanLv.current.pnlMultBonus * 100)}% PnL (Lv.{clanLv.current.level})
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Donate to Clan Treasury */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-xs text-white flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>{t.clanDonateTitle}</span>
                </div>
                <span className="text-[11px] font-mono-num text-slate-400">
                  {t.clanContribLabel}:{' '}
                  <strong className="text-amber-300">{formatUsd(state.clanContribTotal, 0)}</strong>
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {DONATE_PRESETS.map((amt) => {
                  const xpGain = Math.max(5, Math.round(amt * 0.6));
                  const canAfford = state.balance >= amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onContributeClan(amt)}
                      className={`min-h-[46px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-center transition ${
                        canAfford
                          ? 'bg-[#070a12] hover:bg-amber-500/15 border-slate-800 hover:border-amber-400/50 text-white active:scale-95'
                          : 'bg-[#070a12] border-slate-800/60 text-slate-500 opacity-55 cursor-not-allowed'
                      }`}
                    >
                      <span className="text-xs font-extrabold font-mono-num">${amt}</span>
                      <span className="text-[10px] font-mono-num text-sky-300">+{xpGain} XP</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Clan Upgrades */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-xs text-white flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{t.clanBuffsTitle}</span>
                </div>
                <span className="text-xs font-bold font-mono-num text-emerald-400">
                  {formatUsd(state.clanTreasury, 0)}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CLAN_UPGRADES.map((upg) => {
                  const bought = Boolean(state.clanUpgrades[upg.id]);
                  const levelMet = clanLv.current.level >= upg.minLevel;
                  const canBuy = !bought && levelMet && state.clanTreasury >= upg.costTreasury;
                  return (
                    <div
                      key={upg.id}
                      className={`rounded-xl p-3 border flex flex-col justify-between gap-2 ${
                        bought
                          ? 'bg-emerald-950/20 border-emerald-500/45'
                          : 'bg-[#070a12] border-slate-800/80'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white truncate">
                            {upg.icon} {state.lang === 'en' ? upg.enName : upg.ruName}
                          </span>
                          <span className="text-[10px] font-mono-num text-slate-400 shrink-0">
                            Lv.{upg.minLevel}+
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug">
                          {state.lang === 'en' ? upg.enDesc : upg.ruDesc}
                        </p>
                      </div>

                      {bought ? (
                        <div className="min-h-[34px] rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          <span>{t.ownedBadge}</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!canBuy}
                          onClick={() => onBuyClanUpgrade(upg.id)}
                          className={`min-h-[34px] rounded-lg text-xs font-bold font-mono-num transition ${
                            canBuy
                              ? 'bg-sky-600/25 hover:bg-sky-600/35 border border-sky-400/45 text-sky-100'
                              : 'bg-slate-900 border border-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {!levelMet
                            ? `${t.clanLevelLabel} ${upg.minLevel}`
                            : `$${upg.costTreasury}`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Leave Current Clan Action */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-200">
                  {state.lang === 'en' ? 'Leave current clan' : 'Покинуть клан'}
                </div>
                <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                  {state.lang === 'en'
                    ? 'After leaving, you must wait 24 hours before joining a new clan.'
                    : 'Чтобы сменить клан, сначала нужно выйти. Новый клан откроется через 24 часа.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmLeaveOpen(true)}
                className="min-h-[40px] px-3 rounded-xl bg-rose-950/40 hover:bg-rose-950/65 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-1.5 shrink-0 transition active:scale-95 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{state.lang === 'en' ? 'Leave' : 'Выйти'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-5 text-center space-y-3">
            <div className="text-2xl">🚶</div>
            <div className="space-y-1">
              <div className="text-sm font-bold text-white">
                {state.lang === 'en' ? 'You are not in a clan' : 'Ты не состоишь в клане'}
              </div>
              <p className="text-xs text-slate-400 leading-relaxed max-w-sm mx-auto">
                {isOnCooldown
                  ? state.lang === 'en'
                    ? `Wait ${cooldownText} after leaving your previous clan before joining or founding a new one.`
                    : `После выхода из прошлого клана нужно подождать ещё ${cooldownText}, прежде чем вступить в новый.`
                  : state.lang === 'en'
                    ? 'Join an existing clan or found your own to unlock treasury buffs and daily clan tournaments.'
                    : 'Вступи в существующий клан или создай свой, чтобы открыть баффы казны и турниры дня.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setClanView('browse')}
              className="min-h-[40px] px-4 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-400/45 text-indigo-100 text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <Crown className="w-3.5 h-3.5" />
              <span>{state.lang === 'en' ? 'Browse clans' : 'Смотреть кланы'}</span>
            </button>
          </div>
        )
      )}

      {/* SUBVIEW 2: CLAN ROSTER */}
      {clanView === 'roster' && (
        inClan ? (
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-sm text-white">{t.clanRosterTitle}</div>
              <span className="text-xs font-mono-num text-slate-400">
                {clanRoster.length} {state.lang === 'en' ? 'active' : 'в строю'}
              </span>
            </div>
            <div className="space-y-2">
              {clanRoster.map((m) => (
                <div
                  key={m.id}
                  className={`flex items-center justify-between rounded-xl px-3 py-2.5 border ${
                    m.isPlayer
                      ? 'bg-emerald-500/10 border-emerald-500/45'
                      : 'bg-[#070a12] border-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 overflow-hidden flex items-center justify-center shrink-0">
                      <AvatarDisplay
                        avatar={m.isPlayer && state.profileHidden ? '🕵️' : m.avatar}
                        emojiClassName="text-base"
                      />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-bold text-white truncate">
                          {m.isPlayer && state.profileHidden
                            ? state.lang === 'en'
                              ? 'Hidden Trader'
                              : 'Скрытый трейдер'
                            : m.nick}
                        </span>
                        {m.isPlayer && state.profileHidden && (
                          <EyeOff className="w-3 h-3 text-slate-400 shrink-0" />
                        )}
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="text-[11px] text-sky-300 font-medium shrink-0">
                          {state.lang === 'en' ? m.roleEn : m.roleRu}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-num mt-0.5">
                        {state.lang === 'en' ? 'Treasury:' : 'Взнос:'} {formatUsd(m.contrib, 0)}
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <div
                      className={`text-xs font-bold ${
                        m.dailyPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {m.dailyPnl >= 0 ? '+' : ''}
                      {formatUsd(m.dailyPnl, 0)}
                    </div>
                    <div className="text-[10px] text-slate-500">PnL</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-5 text-center space-y-2">
            <div className="text-sm font-bold text-white">
              {state.lang === 'en' ? 'No clan roster' : 'Нет состава клана'}
            </div>
            <p className="text-xs text-slate-400">
              {state.lang === 'en'
                ? 'Join a clan to see teammates and their daily tournament PnL.'
                : 'Вступи в клан, чтобы видеть соклановцев и их вклад в турнир дня.'}
            </p>
          </div>
        )
      )}

      {/* SUBVIEW 3: WAR & TOURNAMENT */}
      {clanView === 'war' && (
        <div className="space-y-3">
          <div
            className={`rounded-2xl p-3.5 border space-y-2.5 ${
              whale.isActive
                ? 'bg-sky-950/35 border-sky-400/50'
                : 'bg-[#0c101b] border-slate-800/90'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xl shrink-0">🐋</span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">{t.whalePanelTitle}</div>
                  <div className="text-[11px] font-mono-num text-sky-300">
                    {whale.coinId} · {whale.direction === 'pump' ? '▲ Pump' : '▼ Dump'} · ~{whale.magnitudePct}%
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[10px] text-slate-400">
                  {whale.isActive
                    ? state.lang === 'en'
                      ? 'Ends in'
                      : 'До конца'
                    : state.lang === 'en'
                      ? 'Starts in'
                      : 'Старт через'}
                </div>
                <div className="text-base font-extrabold text-amber-300 font-mono-num">
                  {formatMmSs(whale.secLeft)}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {whale.isActive ? t.whalePanelActiveDesc : t.whalePanelWaitDesc}
            </p>

            <button
              type="button"
              onClick={() => onJumpToWhale(whale.coinId)}
              className="w-full min-h-[38px] rounded-xl bg-sky-600/25 hover:bg-sky-600/35 border border-sky-400/45 text-sky-100 text-xs font-bold flex items-center justify-center gap-1.5 transition"
            >
              <span>
                {state.lang === 'en' ? `Trade ${whale.coinId} Now` : `Открыть ${whale.coinId} на рынке`}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">{t.dailyTournamentTitle}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {inClan ? (
                    <>
                      {t.yourClanLabel || 'Твой клан'}:{' '}
                      <strong className="text-amber-300">
                        {mySyndicate.icon} [{mySyndicate.tag}]
                      </strong>{' '}
                      · {state.lang === 'en' ? 'Your PnL:' : 'Твой PnL:'}{' '}
                      <strong className={state.dailyTournamentPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {state.dailyTournamentPnl >= 0 ? '+' : ''}
                        {formatUsd(state.dailyTournamentPnl)}
                      </strong>
                    </>
                  ) : (
                    <span>
                      {state.lang === 'en'
                        ? 'Join a clan to earn daily tournament rewards'
                        : 'Вступи в клан, чтобы участвовать в призах турнира дня'}
                    </span>
                  )}
                </div>
              </div>
              <div className="text-right shrink-0 font-mono-num">
                <div className="text-[10px] text-slate-400 flex items-center justify-end gap-1">
                  <Clock className="w-3 h-3" />
                  <span>{t.tournamentResetLabel}</span>
                </div>
                <div className="text-xs font-bold text-amber-300">{utcDaily.hhmmss}</div>
              </div>
            </div>

            <div className="space-y-2">
              {syndicateRows.map((syn, idx) => (
                <div
                  key={syn.id}
                  className={`flex items-center justify-between rounded-xl px-3 py-2.5 border ${
                    syn.isPlayerSyndicate
                      ? 'bg-sky-500/10 border-sky-400/45'
                      : 'bg-[#070a12] border-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xs font-bold text-slate-400 w-5 font-mono-num">#{idx + 1}</span>
                    <span className="text-lg shrink-0">{syn.icon}</span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        [{syn.tag}] {state.lang === 'en' ? syn.enName : syn.ruName}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-num">
                        {syn.members} {state.lang === 'en' ? 'members' : 'уч.'}
                        {idx < 3 ? ` · 🏆 $${idx === 0 ? 120 : idx === 1 ? 75 : 40}` : ''}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-bold font-mono-num shrink-0 ${
                      syn.teamPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {syn.teamPnl >= 0 ? '+' : ''}
                    {formatUsd(syn.teamPnl, 0)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUBVIEW 4: BROWSE / CREATE CLAN */}
      {clanView === 'browse' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-3">
          {inClan && (
            <div className="rounded-xl bg-[#070a12] border border-slate-800 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0 text-slate-300">
                <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="leading-snug">
                  {state.lang === 'en'
                    ? 'To switch clans, leave your current clan first (24h cooldown applies).'
                    : 'Чтобы сменить клан, сначала выйди из текущего. После выхода действует ожидание 24 часа.'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setConfirmLeaveOpen(true)}
                className="min-h-[34px] px-2.5 rounded-lg bg-rose-950/40 hover:bg-rose-950/65 border border-rose-500/40 text-rose-200 text-[11px] font-bold shrink-0 whitespace-nowrap transition"
              >
                {state.lang === 'en' ? 'Leave' : 'Выйти'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {SYNDICATES.map((syn) => {
              const isJoined = state.syndicateId === syn.id;
              const blocked = isJoined || inClan || isOnCooldown;
              return (
                <div
                  key={syn.id}
                  className={`rounded-xl p-3 border flex flex-col justify-between gap-2 ${
                    isJoined
                      ? 'bg-emerald-950/20 border-emerald-500/45'
                      : 'bg-[#070a12] border-slate-800/80'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white truncate">
                        {syn.icon} [{syn.tag}] {state.lang === 'en' ? syn.enName : syn.ruName}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      {state.lang === 'en' ? syn.enMotto : syn.ruMotto}
                    </p>
                    <div className="text-[11px] text-emerald-300 font-semibold">
                      {state.lang === 'en' ? syn.bonusEn : syn.bonusRu}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={blocked}
                    onClick={() => {
                      onJoinSyndicate(syn.id);
                      setClanView('hq');
                    }}
                    className={`min-h-[38px] rounded-xl text-xs font-bold transition ${
                      isJoined
                        ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 cursor-default'
                        : blocked
                          ? 'bg-slate-900 border border-slate-800 text-slate-500 cursor-not-allowed font-mono-num'
                          : 'bg-slate-800 hover:bg-slate-700 text-white'
                    }`}
                  >
                    {isJoined
                      ? t.joinedBadge
                      : inClan
                        ? state.lang === 'en'
                          ? 'Leave current clan first'
                          : 'Сначала выйди из клана'
                        : isOnCooldown
                          ? `⏳ ${cooldownText}`
                          : t.joinBtn}
                  </button>
                </div>
              );
            })}
          </div>

          <form
            onSubmit={handleCreateSubmit}
            className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-2.5 mt-2"
          >
            <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5" />
              <span>{t.createClanTitle || 'Создать свой клан ($50)'}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SYNDICATE_ICONS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  disabled={inClan || isOnCooldown}
                  onClick={() => setCustomIcon(ic)}
                  className={`w-9 h-9 rounded-lg border text-base flex items-center justify-center transition disabled:opacity-45 ${
                    customIcon === ic
                      ? 'bg-amber-500/25 border-amber-400'
                      : 'bg-slate-900 border-slate-800'
                  }`}
                >
                  {ic}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-12 gap-2">
              <input
                type="text"
                maxLength={4}
                disabled={inClan || isOnCooldown}
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value.toUpperCase())}
                placeholder={t.customSyndicateTagPh}
                className="col-span-4 h-10 rounded-xl bg-slate-900 border border-slate-700 px-2.5 text-xs font-mono-num font-bold text-white uppercase focus:outline-none focus:border-amber-400 disabled:opacity-45"
              />
              <input
                type="text"
                maxLength={20}
                disabled={inClan || isOnCooldown}
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={t.customSyndicateNamePh}
                className="col-span-8 h-10 rounded-xl bg-slate-900 border border-slate-700 px-3 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-45"
              />
            </div>
            <button
              type="submit"
              disabled={
                inClan ||
                isOnCooldown ||
                state.balance < 50 ||
                customTag.trim().length < 2 ||
                customName.trim().length < 2
              }
              className="w-full min-h-[40px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 text-xs font-bold transition disabled:opacity-45 font-mono-num"
            >
              {inClan
                ? state.lang === 'en'
                  ? 'Leave current clan first'
                  : 'Сначала выйди из текущего клана'
                : isOnCooldown
                  ? `⏳ ${cooldownText}`
                  : t.createSyndicateBtn}
            </button>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={confirmLeaveOpen}
        title={state.lang === 'en' ? 'Leave current clan?' : 'Выйти из текущего клана?'}
        body={
          state.lang === 'en'
            ? 'You will lose active clan perks and treasury progress. You can join or create a new clan only after 24 hours.'
            : 'Ты потеряешь текущие клановые бонусы и прогресс казны. Вступить в новый клан или создать свой можно будет только через 24 часа.'
        }
        confirmLabel={state.lang === 'en' ? 'Leave clan' : 'Выйти из клана'}
        cancelLabel={t.cancelBtn}
        onConfirm={() => {
          setConfirmLeaveOpen(false);
          onLeaveSyndicate();
          setClanView('browse');
        }}
        onCancel={() => setConfirmLeaveOpen(false)}
      />
    </div>
  );
};
