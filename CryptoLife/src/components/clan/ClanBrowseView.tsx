import React, { useState } from 'react';
import { Crown, Lock, Search, Shield, Users } from 'lucide-react';
import { CLAN_ICONS, getClanMaxMembers, I18N } from '../../data/gameData';
import type { ClanSubtab, CustomSyndicate, GameState } from '../../types/game';
import type { RemoteClan } from '../../utils/api/socialApi';
import { formatUsd } from '../../utils/gameEngine';
import { tr } from '../../utils/i18n';

interface ClanBrowseViewProps {
  state: GameState;
  inClan: boolean;
  isOnCooldown: boolean;
  cooldownText: string;
  creatingClan?: boolean;
  joiningTag?: string | null;
  directoryClans: RemoteClan[];
  onCreateSyndicate: (
    tag: string,
    name: string,
    icon: string,
    motto?: string
  ) => Promise<boolean> | boolean | void;
  onJoinSyndicate: (clan: CustomSyndicate) => void;
  onSetClanView: (view: ClanSubtab) => void;
  onOpenLeaveConfirm: () => void;
}

export const ClanBrowseView: React.FC<ClanBrowseViewProps> = ({
  state,
  inClan,
  isOnCooldown,
  cooldownText,
  creatingClan = false,
  joiningTag,
  directoryClans,
  onCreateSyndicate,
  onJoinSyndicate,
  onSetClanView,
  onOpenLeaveConfirm,
}) => {
  const t = I18N[state.lang];
  const [customTag, setCustomTag] = useState('');
  const [customName, setCustomName] = useState('');
  const [customMotto, setCustomMotto] = useState('');
  const [customIcon, setCustomIcon] = useState(CLAN_ICONS[0]);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredClans = normalizedSearch
    ? directoryClans.filter(
        (c) =>
          c.tag.toLowerCase().includes(normalizedSearch) ||
          c.name.toLowerCase().includes(normalizedSearch) ||
          c.founderName.toLowerCase().includes(normalizedSearch)
      )
    : directoryClans;

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inClan || isOnCooldown || creatingClan) return;
    const ok = await onCreateSyndicate(customTag, customName, customIcon, customMotto);
    if (ok !== false) {
      setCustomTag('');
      setCustomName('');
      setCustomMotto('');
      setIconPickerOpen(false);
      onSetClanView('hq');
    }
  };

  return (
    <div className="space-y-3.5 pt-0.5">
      {inClan && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0 text-slate-300">
            <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="leading-snug">
              {tr(
                state.lang,
                'Чтобы сменить или создать другой клан, сначала выйди из текущего (кд 24ч).',
                'Leave your current clan before joining or founding another (24h cooldown).'
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenLeaveConfirm}
            className="min-h-[36px] px-3 rounded-xl bg-rose-950/35 hover:bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs font-bold shrink-0 whitespace-nowrap transition"
          >
            {tr(state.lang, 'Выйти', 'Leave')}
          </button>
        </div>
      )}

      {/* Streamlined Create Clan Card */}
      {!inClan && (
        <form
          onSubmit={handleCreateSubmit}
          className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden"
        >
          <div className="px-3.5 py-2.5 bg-[linear-gradient(135deg,rgba(245,158,11,0.12)_0%,rgba(12,16,27,0.98)_68%)] border-b border-slate-800/90 flex items-center justify-between gap-2">
            <div className="text-[13px] font-bold text-amber-100 flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-[#070a12] border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
                <Crown className="w-3.5 h-3.5" />
              </span>
              <span>{tr(state.lang, 'Создать клан ($50)', 'Found a Clan ($50)')}</span>
            </div>
            <span className="text-[11px] font-mono-num text-emerald-300 font-semibold">
              {tr(state.lang, '+$50 в казну', '+$50 to treasury')}
            </span>
          </div>

          <div className="p-3.5 space-y-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isOnCooldown || creatingClan}
                onClick={() => setIconPickerOpen((v) => !v)}
                title={tr(state.lang, 'Выбрать эмблему', 'Choose emblem')}
                className={`w-11 h-11 rounded-xl border text-xl flex items-center justify-center shrink-0 transition ${
                  iconPickerOpen
                    ? 'bg-amber-500/20 border-amber-400'
                    : 'bg-[#070a12] border-slate-700 hover:border-amber-400/60'
                }`}
              >
                {customIcon}
              </button>
              <input
                type="text"
                maxLength={4}
                disabled={isOnCooldown || creatingClan}
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value.toUpperCase())}
                placeholder={t.customSyndicateTagPh}
                className="w-24 h-11 rounded-xl bg-[#070a12] border border-slate-700 px-2.5 text-xs font-mono-num font-bold text-white uppercase focus:outline-none focus:border-amber-400 disabled:opacity-45"
              />
              <input
                type="text"
                maxLength={20}
                disabled={isOnCooldown || creatingClan}
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={t.customSyndicateNamePh}
                className="flex-1 min-w-0 h-11 rounded-xl bg-[#070a12] border border-slate-700 px-3 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-45"
              />
            </div>

            {iconPickerOpen && (
              <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5 pt-0.5">
                {CLAN_ICONS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    disabled={isOnCooldown || creatingClan}
                    onClick={() => {
                      setCustomIcon(ic);
                      setIconPickerOpen(false);
                    }}
                    className={`h-9 rounded-lg border text-base flex items-center justify-center transition ${
                      customIcon === ic
                        ? 'bg-amber-500/25 border-amber-400'
                        : 'bg-[#070a12] border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    {ic}
                  </button>
                ))}
              </div>
            )}

            <input
              type="text"
              maxLength={120}
              disabled={isOnCooldown || creatingClan}
              value={customMotto}
              onChange={(e) => setCustomMotto(e.target.value)}
              placeholder={tr(
                state.lang,
                'Девиз клана (необязательно)',
                'Clan motto (optional, up to 120 chars)'
              )}
              className="w-full h-10 rounded-xl bg-[#070a12] border border-slate-800 px-3 text-xs text-slate-200 focus:outline-none focus:border-amber-400 disabled:opacity-45"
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
              className="w-full min-h-[44px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-100 text-xs font-bold transition disabled:opacity-45 font-mono-num"
            >
              {isOnCooldown
                ? `⏳ ${cooldownText}`
                : creatingClan
                  ? tr(state.lang, 'Создаём...', 'Creating...')
                  : state.balance < 50
                    ? tr(state.lang, 'Нужно $50 на балансе', 'Need $50 balance')
                    : t.createSyndicateBtn}
            </button>
          </div>
        </form>
      )}

      {/* Player Clans Directory */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[linear-gradient(135deg,rgba(16,185,129,0.1)_0%,rgba(12,16,27,0.98)_68%)] border-b border-slate-800/90 flex items-center justify-between gap-2">
          <div className="text-[13px] font-bold text-white flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-[#070a12] border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
              <Users className="w-3.5 h-3.5" />
            </span>
            <span>{tr(state.lang, 'Кланы игроков', 'Player Clans')}</span>
          </div>
          <span className="text-xs font-mono-num text-emerald-300/90 font-semibold">{directoryClans.length}</span>
        </div>

        {directoryClans.length > 3 && (
          <div className="px-3.5 py-2.5 border-b border-slate-800/70">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tr(
                  state.lang,
                  'Поиск по тегу или названию...',
                  'Search by tag or name...'
                )}
                className="w-full h-10 rounded-xl bg-[#070a12] border border-slate-800 pl-8 pr-3 text-xs text-white focus:outline-none focus:border-emerald-400"
              />
            </div>
          </div>
        )}

        <div className="divide-y divide-slate-800/70">
          {filteredClans.length === 0 ? (
            <div className="px-4 py-8 text-center space-y-1.5">
              <div className="w-10 h-10 mx-auto rounded-xl bg-slate-800/70 flex items-center justify-center text-slate-300">
                <Shield className="w-5 h-5" />
              </div>
              <div className="text-xs font-bold text-slate-200">
                {directoryClans.length === 0
                  ? tr(state.lang, 'Кланов пока нет', 'No clans created yet')
                  : tr(state.lang, 'Ничего не найдено', 'Nothing found')}
              </div>
              <p className="text-[11px] text-slate-400">
                {directoryClans.length === 0
                  ? tr(state.lang, 'Создай первый клан выше', 'Create the first clan above')
                  : tr(state.lang, 'Попробуй другой тег', 'Try another tag')}
              </p>
            </div>
          ) : (
            filteredClans.map((syn) => {
              const isJoined = inClan && state.customSyndicate?.tag === syn.tag;
              const clanLevel = syn.level || 1;
              const clanMax = syn.maxMembers || getClanMaxMembers(clanLevel);
              const isFull = !isJoined && syn.members >= clanMax;
              const blocked = isJoined || inClan || isOnCooldown || isFull || joiningTag === syn.tag;

              return (
                <div
                  key={syn.tag}
                  className={`px-3.5 py-3.5 flex items-center justify-between gap-3 ${
                    isJoined ? 'bg-emerald-500/[0.06]' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="w-9 h-9 rounded-xl bg-[#070a12] border border-slate-800/90 flex items-center justify-center text-lg shrink-0 select-none">
                      {syn.icon}
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-white truncate">
                          [{syn.tag}] {syn.name}
                        </span>
                      </div>
                    <div className="text-[11px] font-mono-num text-slate-400 flex flex-wrap items-center gap-x-1.5">
                      <span className="text-slate-200 font-semibold">Lv.{clanLevel}</span>
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span className={syn.members >= clanMax ? 'text-amber-400 font-semibold' : ''}>
                        {syn.members}/{clanMax} {tr(state.lang, 'уч.', 'm.')}
                      </span>
                      {syn.onlineCount > 0 && (
                        <>
                          <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                          <span className="text-emerald-400">
                            {syn.onlineCount} {tr(state.lang, 'онл.', 'on')}
                          </span>
                        </>
                      )}
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span className={syn.teamPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {syn.teamPnl >= 0 ? '+' : ''}
                        {formatUsd(syn.teamPnl, 0)}{' '}
                        <span className="text-slate-500 font-normal">24ч</span>
                      </span>
                    </div>
                    {syn.motto && (
                      <p className="text-[11px] text-slate-400 leading-snug line-clamp-1">{syn.motto}</p>
                    )}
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
                      onSetClanView('hq');
                    }}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold transition shrink-0 whitespace-nowrap ${
                      isJoined
                        ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 cursor-default'
                        : blocked
                          ? 'bg-slate-900 border border-slate-800 text-slate-500 cursor-not-allowed font-mono-num'
                          : 'bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-100 active:scale-95'
                    }`}
                  >
                    {isJoined
                      ? t.joinedBadge
                      : isFull
                        ? tr(state.lang, 'Мест нет', 'Full')
                        : joiningTag === syn.tag
                          ? tr(state.lang, 'Вступаем...', 'Joining...')
                          : inClan
                            ? tr(state.lang, 'В клане', 'In clan')
                            : isOnCooldown
                              ? `⏳ ${cooldownText}`
                              : t.joinBtn}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
