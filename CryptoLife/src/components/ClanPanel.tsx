import React, { useEffect, useState } from 'react';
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
  ChevronRight,
  Search,
} from 'lucide-react';
import { CLAN_UPGRADES, I18N } from '../data/gameData';
import { ConfirmDialog } from './ConfirmDialog';
import { AvatarDisplay } from './AvatarDisplay';
import type { Coin, CustomSyndicate, GameState, CoinId } from '../types/game';
import type { RemoteClan, RemoteClanMember } from '../utils/api';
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
  liveClans?: RemoteClan[] | null;
  liveRoster?: RemoteClanMember[] | null;
  creatingClan?: boolean;
  joiningTag?: string | null;
  onJoinSyndicate: (clan: CustomSyndicate) => void;
  onLeaveSyndicate: () => void;
  onCreateSyndicate: (tag: string, name: string, icon: string, motto?: string) => Promise<boolean> | boolean | void;
  onContributeClan: (amountUsd: number) => void;
  onBuyClanUpgrade: (upgradeId: string) => void;
  onOpenClanChat: () => void;
  onJumpToWhale: (coinId: CoinId) => void;
  onInspectPlayer?: (player: { id: string; nick: string; avatar: string; isPlayer: boolean }) => void;
}

const SYNDICATE_ICONS = ['🐺', '🚀', '🐋', '⚡', '🤝', '💎', '🔥', '👑'];
const DONATE_PRESETS = [25, 50, 100, 250];

export const ClanPanel: React.FC<ClanPanelProps> = ({
  state,
  playerName,
  nowMs,
  liveClans,
  liveRoster,
  creatingClan = false,
  joiningTag = null,
  onJoinSyndicate,
  onLeaveSyndicate,
  onCreateSyndicate,
  onContributeClan,
  onBuyClanUpgrade,
  onOpenClanChat,
  onJumpToWhale,
  onInspectPlayer,
}) => {
  const t = I18N[state.lang];
  const isEn = state.lang === 'en';
  const inClan = hasClan(state);
  const cooldownLeftMs = Math.max(0, (state.clanCooldownUntilMs || 0) - nowMs);
  const isOnCooldown = !inClan && cooldownLeftMs > 0;
  const cooldownText = formatDurationHhMmSs(cooldownLeftMs, state.lang);

  const [customTag, setCustomTag] = useState('');
  const [customName, setCustomName] = useState('');
  const [customMotto, setCustomMotto] = useState('');
  const [customIcon, setCustomIcon] = useState('🐺');
  const [searchQuery, setSearchQuery] = useState('');
  const [clanView, setClanView] = useState<'hq' | 'roster' | 'war' | 'browse'>(() =>
    inClan ? 'hq' : 'browse'
  );
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);

  useEffect(() => {
    if (!inClan && (clanView === 'hq' || clanView === 'roster')) {
      setClanView('browse');
    }
  }, [inClan, clanView]);

  const mySyndicate = getPlayerSyndicateInfo(state);
  const clanLv = getClanLevelProgress(state.clanXp || 0);
  const clanRole = getPlayerClanRole(state);
  const localRoster = getClanRoster(state, playerName, nowMs);
  const clanRoster =
    liveRoster && liveRoster.length > 0
      ? liveRoster
      : localRoster.map((m) => ({
          ...m,
          isFounder: Boolean(state.customSyndicate?.isFounder),
          hidden: false,
        }));

  const localSyndicateRows = getSyndicateLeaderboard(state, nowMs);
  const directoryClans: RemoteClan[] =
    liveClans !== null && liveClans !== undefined
      ? liveClans
      : localSyndicateRows.map((c) => ({
          tag: c.tag,
          name: isEn ? c.enName : c.ruName,
          icon: c.icon,
          motto: state.customSyndicate?.motto || '',
          founderUserId: state.customSyndicate?.founderUserId || '',
          founderName: state.customSyndicate?.founderName || playerName,
          members: c.members,
          onlineCount: c.isPlayerSyndicate ? 1 : 0,
          teamPnl: c.teamPnl,
          totalPoints: 0,
          createdAt: new Date().toISOString(),
        }));

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredClans = normalizedSearch
    ? directoryClans.filter(
        (c) =>
          c.tag.toLowerCase().includes(normalizedSearch) ||
          c.name.toLowerCase().includes(normalizedSearch) ||
          c.founderName.toLowerCase().includes(normalizedSearch)
      )
    : directoryClans;

  const mySyndicateRank = inClan
    ? directoryClans.findIndex((r) => r.tag === state.customSyndicate?.tag) + 1
    : 0;
  const utcDaily = getUtcDayCountdown(nowMs);
  const whale = getWhaleWaveState(nowMs);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inClan || isOnCooldown || creatingClan) return;
    const ok = await onCreateSyndicate(customTag, customName, customIcon, customMotto);
    if (ok !== false) {
      setCustomTag('');
      setCustomName('');
      setCustomMotto('');
      setClanView('hq');
    }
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
                  {isEn ? mySyndicate.enName : mySyndicate.ruName}
                </span>
              </div>
              <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-400 flex-wrap">
                {inClan ? (
                  <>
                    <span className="text-sky-300 font-semibold">
                      {t.clanLevelLabel} {clanLv.current.level} ·{' '}
                      {isEn ? clanLv.current.enTitle : clanLv.current.ruTitle}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-300 font-medium">
                      {isEn ? clanRole.en : clanRole.ru}
                    </span>
                  </>
                ) : isOnCooldown ? (
                  <span className="text-amber-300 font-mono-num font-semibold">
                    {isEn
                      ? `Rejoin cooldown: ${cooldownText}`
                      : `Ожидание перед вступлением: ${cooldownText}`}
                  </span>
                ) : (
                  <span>
                    {isEn
                      ? 'Free agent · Join a player clan or found the next one'
                      : 'Свободный агент · Вступи в клан игроков или создай свой'}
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
                {isEn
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
            <span className="truncate">
              {inClan ? t.clanSubBrowse : isEn ? 'Clans' : 'Кланы'}
            </span>
          </button>
        </div>
      </div>

      {/* SUBVIEW 1: CLAN HQ */}
      {clanView === 'hq' && (
        inClan ? (
          <div className="space-y-3">
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
              <div className="text-xs text-slate-300 leading-relaxed">
                {isEn ? mySyndicate.enMotto : mySyndicate.ruMotto}
              </div>
              <div className="flex items-center gap-2 flex-wrap text-xs">
                <span className="text-emerald-300 font-semibold">
                  {isEn ? mySyndicate.bonusEn : mySyndicate.bonusRu}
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
                            {upg.icon} {isEn ? upg.enName : upg.ruName}
                          </span>
                          <span className="text-[10px] font-mono-num text-slate-400 shrink-0">
                            Lv.{upg.minLevel}+
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug">
                          {isEn ? upg.enDesc : upg.ruDesc}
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
                  {isEn ? 'Leave current clan' : 'Покинуть клан'}
                </div>
                <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                  {isEn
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
                <span>{isEn ? 'Leave' : 'Выйти'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-5 text-center space-y-3">
            <div className="text-2xl">🚶</div>
            <div className="space-y-1">
              <div className="text-sm font-bold text-white">
                {isEn ? 'You are not in a clan' : 'Ты не состоишь в клане'}
              </div>
              <p className="text-xs text-slate-400 leading-relaxed max-w-sm mx-auto">
                {isOnCooldown
                  ? isEn
                    ? `Wait ${cooldownText} after leaving your previous clan before joining or founding a new one.`
                    : `После выхода из прошлого клана нужно подождать ещё ${cooldownText}, прежде чем вступить в новый.`
                  : isEn
                    ? 'Join a player-created clan or found your own to unlock treasury buffs and daily clan tournaments.'
                    : 'Вступи в клан игроков или создай свой за $50, чтобы открыть казну, баффы и клановый чат.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setClanView('browse')}
              className="min-h-[40px] px-4 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-400/45 text-indigo-100 text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <Crown className="w-3.5 h-3.5" />
              <span>{isEn ? 'Find or Create Clan' : 'Найти или создать клан'}</span>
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
                {clanRoster.length} {isEn ? 'members' : 'уч.'}
              </span>
            </div>
            <div className="space-y-2">
              {clanRoster.map((m) => {
                const canInspect = Boolean(onInspectPlayer && (m.isPlayer || /^\d+$/.test(m.id)));
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!canInspect}
                    onClick={() =>
                      onInspectPlayer?.({
                        id: m.id,
                        nick: m.nick,
                        avatar: m.avatar,
                        isPlayer: m.isPlayer,
                      })
                    }
                    className={`w-full text-left flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 border transition ${
                      m.isPlayer
                        ? 'bg-emerald-500/10 border-emerald-500/45 hover:bg-emerald-500/15'
                        : 'bg-[#070a12] border-slate-800/80 hover:border-slate-600/80 active:scale-[0.99]'
                    } disabled:cursor-default`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="relative w-8 h-8 shrink-0">
                        <span className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 overflow-hidden flex items-center justify-center">
                          <AvatarDisplay
                            avatar={m.isPlayer && state.profileHidden ? '🕵️' : m.avatar}
                            emojiClassName="text-base"
                          />
                        </span>
                        {m.isOnline && !(m.isPlayer && state.profileHidden) && (
                          <span
                            title={isEn ? 'Online' : 'Онлайн'}
                            className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#070a12]"
                          />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="font-bold text-white truncate">
                            {m.isPlayer && state.profileHidden
                              ? isEn
                                ? 'Hidden Trader'
                                : 'Скрытый трейдер'
                              : m.nick}
                          </span>
                          {m.isPlayer && state.profileHidden && (
                            <EyeOff className="w-3 h-3 text-slate-400 shrink-0" />
                          )}
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span className="text-[11px] text-sky-300 font-medium shrink-0">
                            {isEn ? m.roleEn : m.roleRu}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono-num mt-0.5">
                          {isEn ? 'Treasury:' : 'Взнос:'} {formatUsd(m.contrib, 0)}
                          {m.isOnline && !(m.isPlayer && state.profileHidden) && (
                            <span className="text-emerald-400 ml-1.5">
                              · {isEn ? 'Online' : 'Онлайн'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="text-right font-mono-num">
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
                      {canInspect && <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-5 text-center space-y-2">
            <div className="text-sm font-bold text-white">
              {isEn ? 'No clan roster' : 'Нет состава клана'}
            </div>
            <p className="text-xs text-slate-400">
              {isEn
                ? 'Join a player clan or found your own to see teammates and their daily tournament PnL.'
                : 'Вступи в клан или создай свой, чтобы видеть соклановцев и их вклад в турнир дня.'}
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
                    ? isEn
                      ? 'Ends in'
                      : 'До конца'
                    : isEn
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
                {isEn ? `Trade ${whale.coinId} Now` : `Открыть ${whale.coinId} на рынке`}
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
                      {t.yourSyndicateLabel}:{' '}
                      <strong className="text-amber-300">
                        {mySyndicate.icon} [{mySyndicate.tag}]
                      </strong>{' '}
                      · {isEn ? 'Your PnL:' : 'Твой PnL:'}{' '}
                      <strong className={state.dailyTournamentPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {state.dailyTournamentPnl >= 0 ? '+' : ''}
                        {formatUsd(state.dailyTournamentPnl)}
                      </strong>
                    </>
                  ) : (
                    <span>
                      {isEn
                        ? 'Join or found a clan to earn daily tournament rewards'
                        : 'Вступи в клан или создай свой, чтобы участвовать в призах турнира дня'}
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

            {directoryClans.length === 0 ? (
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-4 text-center text-xs text-slate-400">
                {isEn
                  ? 'No player clans exist yet. Found the very first clan!'
                  : 'Кланов пока нет — первый клан ещё никто не создал!'}
              </div>
            ) : (
              <div className="space-y-2">
                {directoryClans.map((syn, idx) => {
                  const isMine = inClan && state.customSyndicate?.tag === syn.tag;
                  return (
                    <div
                      key={syn.tag}
                      className={`flex items-center justify-between rounded-xl px-3 py-2.5 border ${
                        isMine
                          ? 'bg-sky-500/10 border-sky-400/45'
                          : 'bg-[#070a12] border-slate-800/80'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-xs font-bold text-slate-400 w-5 font-mono-num">#{idx + 1}</span>
                        <span className="text-lg shrink-0">{syn.icon}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            [{syn.tag}] {syn.name}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono-num">
                            {syn.members} {isEn ? 'members' : 'уч.'}
                            {syn.onlineCount > 0 ? ` · ${syn.onlineCount} ${isEn ? 'online' : 'онлайн'}` : ''}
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
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBVIEW 4: BROWSE PLAYER CLANS / FOUND NEW CLAN */}
      {clanView === 'browse' && (
        <div className="space-y-3">
          {inClan && (
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0 text-slate-300">
                <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="leading-snug">
                  {isEn
                    ? 'To switch or create a new clan, leave your current clan first (24h cooldown).'
                    : 'Чтобы сменить или создать другой клан, сначала выйди из текущего (ожидание 24ч).'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setConfirmLeaveOpen(true)}
                className="min-h-[34px] px-2.5 rounded-lg bg-rose-950/40 hover:bg-rose-950/65 border border-rose-500/40 text-rose-200 text-[11px] font-bold shrink-0 whitespace-nowrap transition"
              >
                {isEn ? 'Leave' : 'Выйти'}
              </button>
            </div>
          )}

          {/* Create Clan Form (highlighted when clanless) */}
          {!inClan && (
            <form
              onSubmit={handleCreateSubmit}
              className="rounded-2xl bg-[#0c101b] border border-amber-500/35 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                  <Crown className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>{isEn ? 'Found a Clan ($50)' : 'Создать клан ($50)'}</span>
                </div>
                <span className="text-[11px] font-mono-num text-emerald-300">
                  {isEn ? '+$50 to treasury' : '+$50 в казну'}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SYNDICATE_ICONS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    disabled={isOnCooldown || creatingClan}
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
                  disabled={isOnCooldown || creatingClan}
                  value={customTag}
                  onChange={(e) => setCustomTag(e.target.value.toUpperCase())}
                  placeholder={t.customSyndicateTagPh}
                  className="col-span-4 h-10 rounded-xl bg-slate-900 border border-slate-700 px-2.5 text-xs font-mono-num font-bold text-white uppercase focus:outline-none focus:border-amber-400 disabled:opacity-45"
                />
                <input
                  type="text"
                  maxLength={20}
                  disabled={isOnCooldown || creatingClan}
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder={t.customSyndicateNamePh}
                  className="col-span-8 h-10 rounded-xl bg-slate-900 border border-slate-700 px-3 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-45"
                />
              </div>

              <input
                type="text"
                maxLength={60}
                disabled={isOnCooldown || creatingClan}
                value={customMotto}
                onChange={(e) => setCustomMotto(e.target.value)}
                placeholder={isEn ? 'Clan motto (optional)' : 'Девиз клана (необязательно)'}
                className="w-full h-9 rounded-xl bg-slate-900 border border-slate-800 px-3 text-xs text-slate-200 focus:outline-none focus:border-amber-400 disabled:opacity-45"
              />

              <button
                type="submit"
                disabled={
                  isOnCooldown ||
                  creatingClan ||
                  state.balance < 50 ||
                  customTag.trim().length < 2 ||
                  customName.trim().length < 2
                }
                className="w-full min-h-[40px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 text-xs font-bold transition disabled:opacity-45 font-mono-num"
              >
                {isOnCooldown
                  ? `⏳ ${cooldownText}`
                  : creatingClan
                    ? isEn
                      ? 'Creating...'
                      : 'Создаём...'
                    : state.balance < 50
                      ? isEn
                        ? 'Need $50 balance'
                        : 'Нужно $50 на балансе'
                      : t.createSyndicateBtn}
              </button>
            </form>
          )}

          {/* Player-Created Clans Directory */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-xs text-white flex items-center gap-1.5">
                <Users className="w-4 h-4 text-sky-400 shrink-0" />
                <span>{isEn ? 'Player Clans' : 'Кланы игроков'}</span>
              </div>
              <span className="text-[11px] font-mono-num text-slate-400">
                {directoryClans.length}
              </span>
            </div>

            {directoryClans.length > 3 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isEn ? 'Search by tag or name...' : 'Поиск по тегу или названию...'}
                  className="w-full h-9 rounded-xl bg-[#070a12] border border-slate-800 pl-8 pr-3 text-xs text-white focus:outline-none focus:border-sky-400"
                />
              </div>
            )}

            {filteredClans.length === 0 ? (
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-4 py-6 text-center space-y-1.5">
                <div className="text-2xl">🏴</div>
                <div className="text-xs font-bold text-slate-200">
                  {directoryClans.length === 0
                    ? isEn
                      ? 'No clans created yet'
                      : 'Кланов пока нет'
                    : isEn
                      ? 'Nothing found'
                      : 'Ничего не найдено'}
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed max-w-xs mx-auto">
                  {directoryClans.length === 0
                    ? isEn
                      ? 'All clans are created by players. Be the first to claim a legendary tag above!'
                      : 'Все кланы создают сами игроки — первый клан пока свободен. Займи лучший тег выше!'
                    : isEn
                      ? 'Try a different tag or clan name.'
                      : 'Попробуй другой тег или название.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredClans.map((syn) => {
                  const isJoined = inClan && state.customSyndicate?.tag === syn.tag;
                  const blocked = isJoined || inClan || isOnCooldown || joiningTag === syn.tag;
                  return (
                    <div
                      key={syn.tag}
                      className={`rounded-xl p-3 border flex flex-col justify-between gap-2.5 ${
                        isJoined
                          ? 'bg-emerald-950/20 border-emerald-500/45'
                          : 'bg-[#070a12] border-slate-800/80'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white truncate">
                            {syn.icon} [{syn.tag}] {syn.name}
                          </span>
                          <span className="text-[10px] font-mono-num text-slate-400 shrink-0">
                            {syn.members} {isEn ? 'm.' : 'уч.'}
                            {syn.onlineCount > 0 && (
                              <span className="text-emerald-400 ml-1">· {syn.onlineCount} ●</span>
                            )}
                          </span>
                        </div>
                        {syn.motto ? (
                          <p className="text-[11px] text-slate-400 leading-snug line-clamp-2">{syn.motto}</p>
                        ) : (
                          <p className="text-[11px] text-emerald-300/90 font-semibold">
                            {isEn ? '+12% tournament PnL on all trades' : '+12% к турнирному PnL по всем сделкам'}
                          </p>
                        )}
                        <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono-num">
                          <span className="truncate">
                            👑 {syn.founderName || 'CryptoBum'}
                          </span>
                          <span className={syn.teamPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                            {syn.teamPnl >= 0 ? '+' : ''}
                            {formatUsd(syn.teamPnl, 0)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={blocked}
                        onClick={() => {
                          onJoinSyndicate({
                            tag: syn.tag,
                            name: syn.name,
                            icon: syn.icon,
                            motto: syn.motto,
                            founderUserId: syn.founderUserId,
                            founderName: syn.founderName,
                            isFounder: false,
                          });
                          setClanView('hq');
                        }}
                        className={`min-h-[38px] rounded-xl text-xs font-bold transition ${
                          isJoined
                            ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 cursor-default'
                            : blocked
                              ? 'bg-slate-900 border border-slate-800 text-slate-500 cursor-not-allowed font-mono-num'
                              : 'bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-400/45 text-indigo-100'
                        }`}
                      >
                        {isJoined
                          ? t.joinedBadge
                          : joiningTag === syn.tag
                            ? isEn
                              ? 'Joining...'
                              : 'Вступаем...'
                            : inClan
                              ? isEn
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
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmLeaveOpen}
        title={isEn ? 'Leave current clan?' : 'Выйти из текущего клана?'}
        body={
          isEn
            ? 'You will lose active clan perks and treasury progress. You can join or create a new clan only after 24 hours.'
            : 'Ты потеряешь текущие клановые бонусы и прогресс казны. Вступить в новый клан или создать свой можно будет только через 24 часа.'
        }
        confirmLabel={isEn ? 'Leave clan' : 'Выйти из клана'}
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
