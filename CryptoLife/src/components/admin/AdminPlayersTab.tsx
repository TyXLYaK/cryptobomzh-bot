import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Coins,
  Crown,
  Loader2,
  Palette,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Star,
  UserCheck,
  Wallet,
} from 'lucide-react';
import {
  ADMIN_ALL_CAR_IDS,
  ADMIN_ALL_CLOTHING_IDS,
  ADMIN_ALL_COSMETIC_IDS,
  ADMIN_ALL_HOUSING_IDS,
  ADMIN_ALL_MESSAGE_FRAME_IDS,
  ADMIN_ALL_NAME_STYLE_IDS,
  ADMIN_ALL_STICKER_PACK_IDS,
  ADMIN_ALL_UI_THEME_IDS,
  ADMIN_ALL_UPGRADE_IDS,
  ADMIN_PREMIUM_AVATAR_IDS,
  type AdminGrantPayload,
  type AdminPlayerRow,
} from '../../core/admin';
import { BOOST_VAULT_CAPS, BOOST_VAULT_TICKETS } from '../../core/boostVault';
import { NAME_STYLES } from '../../core/nameStyles';
import { AD_REWARD_CONFIG } from '../../core/promosAndAds';
import { STICKER_PACKS } from '../../core/stickers';
import { UI_THEMES } from '../../core/uiThemes';
import { CARS, CLOTHES, COSMETICS, HOUSING, INITIAL_COINS, MESSAGE_FRAMES } from '../../data/gameData';
import type { CoinId } from '../../types/game';
import { AvatarDisplay } from '../AvatarDisplay';

type PlayerSubTab = 'balance' | 'collections' | 'moderation';

interface AdminPlayersTabProps {
  isEn: boolean;
  selfUserId: number | null;
  players: AdminPlayerRow[];
  loadingPlayers: boolean;
  searchQuery: string;
  selectedId: number | null;
  busy: boolean;
  confirmResetId: number | null;
  onSetSearchQuery: (v: string) => void;
  onSelectPlayer: (id: number) => void;
  onLoadPlayers: (q: string) => Promise<void>;
  onRunGrant: (patch: Omit<AdminGrantPayload, 'targetUserId'>, label: string) => Promise<void>;
  onRunReconcileLeaderboard: () => Promise<void>;
  onSetConfirmResetId: (id: number | null) => void;
  onOpenTransferForPlayer: (id: number) => void;
}

function formatCompactMoney(v: number): string {
  const n = Math.max(0, Number(v) || 0);
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

export const AdminPlayersTab: React.FC<AdminPlayersTabProps> = ({
  isEn,
  selfUserId,
  players,
  loadingPlayers,
  searchQuery,
  selectedId,
  busy,
  confirmResetId,
  onSetSearchQuery,
  onSelectPlayer,
  onLoadPlayers,
  onRunGrant,
  onRunReconcileLeaderboard,
  onSetConfirmResetId,
  onOpenTransferForPlayer,
}) => {
  const [subTab, setSubTab] = useState<PlayerSubTab>('balance');
  const [cashInput, setCashInput] = useState('5000');
  const [starsInput, setStarsInput] = useState('100');
  const [coinId, setCoinId] = useState<CoinId>('BTC');
  const [coinQty, setCoinQty] = useState('1');
  const [selectedVaultTicket, setSelectedVaultTicket] = useState(BOOST_VAULT_TICKETS[0]?.id || 'ticket_vip_24h');
  const [selectedCosmetic, setSelectedCosmetic] = useState(COSMETICS[0]?.id || 'cos_default');
  const [selectedMessageFrame, setSelectedMessageFrame] = useState(MESSAGE_FRAMES[0]?.id || 'msg_default');
  const [selectedNameStyle, setSelectedNameStyle] = useState(NAME_STYLES[0]?.id || 'ns_default');
  const [selectedUiTheme, setSelectedUiTheme] = useState(UI_THEMES[0]?.id || 'theme_midnight');
  const [selectedStickerPack, setSelectedStickerPack] = useState(STICKER_PACKS[0]?.id || 'pack_crypto_starter');
  const [selectedHousing, setSelectedHousing] = useState(HOUSING[HOUSING.length - 1]?.id || 'home_box');
  const [selectedCar, setSelectedCar] = useState(CARS[CARS.length - 1]?.id || 'car_none');
  const [selectedClothing, setSelectedClothing] = useState(CLOTHES[CLOTHES.length - 1]?.id || 'cloth_rags');

  const activePlayer = players.find((p) => Number(p.id) === selectedId) || null;
  const effectiveTargetId = selectedId || selfUserId;
  const hasActivePro = Boolean(activePlayer?.proSeason && activePlayer.proSeason > 0);
  const disabledActions = busy || !effectiveTargetId;

  const grantQuickCash = (mode: 'add' | 'set') => {
    const val = Number(cashInput);
    if (!Number.isFinite(val) || val < 0) return;
    if (mode === 'add') {
      void onRunGrant({ addBalance: val }, isEn ? `+$${val} added` : `+$${val} начислено`);
    } else {
      void onRunGrant({ setBalance: val }, isEn ? `Balance = $${val}` : `Баланс = $${val}`);
    }
  };

  const grantQuickStars = (mode: 'add' | 'set') => {
    const val = Math.trunc(Number(starsInput));
    if (!Number.isFinite(val) || (mode === 'set' ? val < 0 : val === 0)) return;
    if (mode === 'add') {
      void onRunGrant(
        { addStars: val },
        isEn ? `${val > 0 ? '+' : ''}${val} ⭐` : `${val > 0 ? '+' : ''}${val} ⭐ начислено`
      );
    } else {
      void onRunGrant({ setStars: val }, isEn ? `Stars = ${val} ⭐` : `Звёзды = ${val} ⭐`);
    }
  };

  return (
    <div className="space-y-3">
      {/* Player Search & Compact Picker */}
      <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{isEn ? 'Find Player' : 'Выбор игрока'}</span>
          </span>
          {selfUserId && (
            <button
              type="button"
              onClick={() => {
                onSelectPlayer(selfUserId);
                onSetSearchQuery(String(selfUserId));
                void onLoadPlayers(String(selfUserId));
              }}
              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold transition"
            >
              {isEn ? `Me (${selfUserId})` : `Я (${selfUserId})`}
            </button>
          )}
        </div>

        <div className="flex gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSetSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void onLoadPlayers(searchQuery)}
              placeholder={
                isEn ? 'ID, email, @username or nick...' : 'ID, email, @username или ник...'
              }
              className="w-full h-9 pl-8 pr-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/60"
            />
          </div>
          <button
            type="button"
            disabled={loadingPlayers}
            onClick={() => void onLoadPlayers(searchQuery)}
            className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1 shrink-0"
          >
            {loadingPlayers ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {players.length > 0 ? (
          <div className="max-h-40 overflow-y-auto custom-scroll divide-y divide-slate-800/70 rounded-xl border border-slate-800/80 bg-[#0a0e19]">
            {players.map((p) => {
              const isSelected = Number(p.id) === effectiveTargetId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectPlayer(Number(p.id))}
                  className={`w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left transition ${
                    isSelected ? 'bg-amber-500/12' : 'hover:bg-slate-900/80'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AvatarDisplay avatar={p.avatar} sizeClass="w-8 h-8" emojiClassName="text-base" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                        <span className="truncate">{p.nick}</span>
                        {p.isOnline && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />}
                        {p.isBanned && <span className="text-[10px] font-bold text-rose-400 shrink-0">BAN</span>}
                        {(p.proSeason ?? 0) > 0 && (
                          <span className="text-[10px] font-bold text-amber-300 shrink-0">PRO</span>
                        )}
                      </div>
                      <div className="text-[10.5px] text-slate-400 font-mono-num truncate">
                        ID {p.id}
                        {p.username ? ` · @${p.username}` : p.email ? ` · ${p.email}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <div className="text-xs font-bold text-emerald-300">{formatCompactMoney(p.netWorth)}</div>
                    <div className="text-[10px] text-amber-300/90">
                      ⭐ {p.starsBalance ?? 0} · {isEn ? `D${p.day ?? 1}` : `Д${p.day ?? 1}`}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-3 text-[11px] text-slate-500">
            {loadingPlayers
              ? isEn
                ? 'Searching...'
                : 'Поиск...'
              : isEn
                ? 'No players found'
                : 'Игроки не найдены'}
          </div>
        )}
      </div>

      {/* Selected Player Summary + Unboxed Metadata */}
      {effectiveTargetId && (
        <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-white truncate">
                {activePlayer ? activePlayer.nick : `ID ${effectiveTargetId}`}
                {activePlayer?.tag ? ` [${activePlayer.tag}]` : ''}
              </div>
              <div className="text-[11px] text-slate-400 font-mono-num mt-0.5 leading-relaxed">
                ID {effectiveTargetId}
                {activePlayer?.email ? ` · ${activePlayer.email}` : ''}
                {activePlayer?.username ? ` · @${activePlayer.username}` : ''}
                {activePlayer ? (
                  <>
                    <br />
                    {isEn ? 'Day' : 'День'} {activePlayer.day ?? 1} · {formatCompactMoney(activePlayer.balance)} · ⭐{' '}
                    {activePlayer.starsBalance ?? 0} · {isEn ? 'Pts' : 'Очки'} {Math.round(activePlayer.seasonPoints)}
                  </>
                ) : null}
              </div>
              {activePlayer && (
                <div className="text-[10.5px] text-slate-500 font-mono-num mt-1">
                  {isEn ? 'Staking' : 'Стейк'} {activePlayer.stakingCount ?? 0} ·{' '}
                  {isEn ? 'Grid' : 'Боты'} {activePlayer.gridBotsCount ?? 0} ·{' '}
                  {isEn ? 'Vault' : 'Хран.'} {activePlayer.energyPool ?? 0}⚡/{activePlayer.antistressPool ?? 0}🧠/
                  {activePlayer.liquidationShields ?? 0}🛡
                  {activePlayer.migratedFromRegion
                    ? ` · ${isEn ? 'from' : 'из'} ${activePlayer.migratedFromRegion.toUpperCase()}`
                    : activePlayer.exportedToRegion
                      ? ` · ${isEn ? 'to' : 'на'} ${activePlayer.exportedToRegion.toUpperCase()}`
                      : ''}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onOpenTransferForPlayer(effectiveTargetId)}
              className="h-8 px-2.5 rounded-lg bg-sky-500/12 hover:bg-sky-500/22 border border-sky-500/35 text-sky-200 text-[11px] font-bold flex items-center gap-1 shrink-0 transition"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>{isEn ? 'Transfer' : 'Перенос'}</span>
            </button>
          </div>

          {/* 3-Tab Sub-Navigation */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-900/90 border border-slate-800/80">
            {(
              [
                { id: 'balance', ru: 'Баланс и PRO', en: 'Balance & PRO' },
                { id: 'collections', ru: 'Коллекции', en: 'Collections' },
                { id: 'moderation', ru: 'Модерация', en: 'Moderation' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`h-8 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                  subTab === tab.id
                    ? 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {isEn ? tab.en : tab.ru}
              </button>
            ))}
          </div>

          {/* SUB-TAB 1: BALANCE, STARS, PRO, VAULT */}
          {subTab === 'balance' && (
            <div className="space-y-3 pt-1">
              {/* Cash */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{isEn ? 'Cash ($)' : 'Наличные ($)'}</span>
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min={0}
                    max={1000000000}
                    value={cashInput}
                    onChange={(e) => setCashInput(e.target.value)}
                    className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono-num text-white"
                  />
                  <button
                    type="button"
                    disabled={disabledActions}
                    onClick={() => grantQuickCash('add')}
                    className="h-9 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-xs font-bold shrink-0 disabled:opacity-50"
                  >
                    +$
                  </button>
                  <button
                    type="button"
                    disabled={disabledActions}
                    onClick={() => grantQuickCash('set')}
                    className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold shrink-0 disabled:opacity-50"
                  >
                    =$
                  </button>
                </div>
              </div>

              {/* Stars */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                  <Star className="w-3.5 h-3.5 text-amber-300" />
                  <span>{isEn ? 'Stars Balance (⭐)' : 'Баланс звёзд (⭐)'}</span>
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    value={starsInput}
                    onChange={(e) => setStarsInput(e.target.value)}
                    className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono-num text-white"
                  />
                  <button
                    type="button"
                    disabled={disabledActions}
                    onClick={() => grantQuickStars('add')}
                    className="h-9 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-bold shrink-0 disabled:opacity-50"
                  >
                    +⭐
                  </button>
                  <button
                    type="button"
                    disabled={disabledActions}
                    onClick={() => grantQuickStars('set')}
                    className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold shrink-0 disabled:opacity-50"
                  >
                    =⭐
                  </button>
                </div>
              </div>

              {/* Crypto */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                  <Coins className="w-3.5 h-3.5 text-sky-400" />
                  <span>{isEn ? 'Add Crypto Coin' : 'Начислить монету'}</span>
                </div>
                <div className="flex gap-1.5">
                  <select
                    value={coinId}
                    onChange={(e) => setCoinId(e.target.value as CoinId)}
                    className="w-24 h-9 px-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono-num text-white shrink-0"
                  >
                    {INITIAL_COINS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.id}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0.0001}
                    step="any"
                    value={coinQty}
                    onChange={(e) => setCoinQty(e.target.value)}
                    className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono-num text-white"
                  />
                  <button
                    type="button"
                    disabled={disabledActions}
                    onClick={() => {
                      const q = Number(coinQty);
                      if (!Number.isFinite(q) || q <= 0) return;
                      void onRunGrant({ coinId, addCoinQty: q }, `+${q} ${coinId}`);
                    }}
                    className="h-9 px-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-xs font-bold shrink-0 disabled:opacity-50"
                  >
                    {isEn ? 'Add' : 'Выдать'}
                  </button>
                </div>
              </div>

              {/* Season Pass & Quick Fixes */}
              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-800/80">
                <button
                  type="button"
                  disabled={disabledActions}
                  onClick={() =>
                    void onRunGrant(
                      hasActivePro ? { revokeSeasonPro: true } : { grantSeasonPro: true },
                      hasActivePro
                        ? isEn
                          ? 'Season PRO revoked'
                          : 'Сезон PRO снят'
                        : isEn
                          ? 'Season PRO granted'
                          : 'Сезон PRO выдан'
                    )
                  }
                  className={`h-9 px-2.5 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 disabled:opacity-50 ${
                    hasActivePro
                      ? 'bg-rose-500/12 border-rose-500/35 text-rose-200'
                      : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                  }`}
                >
                  <Crown className="w-3.5 h-3.5 shrink-0" />
                  <span>{hasActivePro ? (isEn ? 'Revoke PRO' : 'Снять PRO') : isEn ? 'Grant PRO' : 'Выдать PRO'}</span>
                </button>
                <button
                  type="button"
                  disabled={disabledActions}
                  onClick={() =>
                    void onRunGrant(
                      { addSeasonBonusPoints: 500 },
                      isEn ? '+500 Season Pts' : '+500 очк. сезона'
                    )
                  }
                  className="h-9 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-bold disabled:opacity-50"
                >
                  +500 {isEn ? 'Season Pts' : 'очк. сезона'}
                </button>
                <button
                  type="button"
                  disabled={disabledActions}
                  onClick={() =>
                    void onRunGrant(
                      { resetDebtAndStress: true },
                      isEn ? 'Debt 0 / Full Energy' : 'Долг 0 / Фулл статы'
                    )
                  }
                  className="h-9 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-bold disabled:opacity-50"
                >
                  {isEn ? 'Debt 0 · 100% Stats' : 'Долг 0 · 100% статы'}
                </button>
                <button
                  type="button"
                  disabled={disabledActions}
                  onClick={() =>
                    void onRunGrant(
                      { resetAdsLimit: true },
                      isEn ? 'Ads limit reset' : 'Лимит рекламы сброшен'
                    )
                  }
                  className="h-9 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-bold disabled:opacity-50"
                >
                  {isEn
                    ? `Reset Ads (0/${AD_REWARD_CONFIG.maxPerUtcDay})`
                    : `Реклама (0/${AD_REWARD_CONFIG.maxPerUtcDay})`}
                </button>
              </div>

              {/* Boost Vault Controls */}
              <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
                <div className="text-[11px] font-bold text-slate-300 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-300" />
                    <span>{isEn ? 'Boost Vault' : 'Хранилище бустов'}</span>
                  </span>
                  <span className="text-[10px] font-mono-num text-slate-500">
                    {BOOST_VAULT_CAPS.energyPool}⚡ · {BOOST_VAULT_CAPS.antistressPool}🧠 ·{' '}
                    {BOOST_VAULT_CAPS.liquidationShields}🛡
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={disabledActions}
                    onClick={() =>
                      void onRunGrant(
                        { refillBoostVault: true },
                        isEn ? 'Vault refilled + tickets' : 'Хранилище заполнено'
                      )
                    }
                    className="h-9 px-2.5 rounded-xl bg-indigo-500/18 hover:bg-indigo-500/28 border border-indigo-400/40 text-indigo-200 text-[11px] font-bold disabled:opacity-50"
                  >
                    {isEn ? 'Refill All + Tickets' : 'Заполнить + билеты'}
                  </button>
                  <button
                    type="button"
                    disabled={disabledActions}
                    onClick={() =>
                      void onRunGrant(
                        { clearBoostVaultCooldowns: true },
                        isEn ? 'Vault limits cleared' : 'Лимиты хранилища 0'
                      )
                    }
                    className="h-9 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-bold disabled:opacity-50"
                  >
                    {isEn ? 'Reset Daily Cap' : 'Сброс сут. лимита'}
                  </button>
                </div>
                <div className="flex gap-1.5">
                  <select
                    value={selectedVaultTicket}
                    onChange={(e) => setSelectedVaultTicket(e.target.value as typeof selectedVaultTicket)}
                    className="flex-1 min-w-0 h-9 px-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
                  >
                    {BOOST_VAULT_TICKETS.map((tk) => (
                      <option key={tk.id} value={tk.id}>
                        {tk.icon} {isEn ? tk.enTitle : tk.ruTitle}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={disabledActions}
                    onClick={() =>
                      void onRunGrant(
                        { addVaultTicketId: selectedVaultTicket },
                        isEn ? '+1 Vault Ticket' : '+1 билет в хранилище'
                      )
                    }
                    className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold shrink-0 disabled:opacity-50"
                  >
                    +1
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* SUB-TAB 2: COLLECTIONS & ITEMS */}
          {subTab === 'collections' && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={disabledActions}
                  onClick={() =>
                    void onRunGrant(
                      { grantAllAvatars: true },
                      isEn
                        ? `All ${ADMIN_PREMIUM_AVATAR_IDS.length} avatars`
                        : `Все ${ADMIN_PREMIUM_AVATAR_IDS.length} аватаров`
                    )
                  }
                  className="h-9 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[11px] font-bold disabled:opacity-50"
                >
                  {isEn
                    ? `Avatars (${ADMIN_PREMIUM_AVATAR_IDS.length})`
                    : `Аватары (${ADMIN_PREMIUM_AVATAR_IDS.length})`}
                </button>
                <button
                  type="button"
                  disabled={disabledActions}
                  onClick={() =>
                    void onRunGrant(
                      { grantAllCosmetics: true },
                      isEn
                        ? `All ${ADMIN_ALL_COSMETIC_IDS.length} cosmetics`
                        : `Все ${ADMIN_ALL_COSMETIC_IDS.length} рамок`
                    )
                  }
                  className="h-9 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[11px] font-bold disabled:opacity-50"
                >
                  {isEn
                    ? `Profile Frames (${ADMIN_ALL_COSMETIC_IDS.length})`
                    : `Рамки (${ADMIN_ALL_COSMETIC_IDS.length})`}
                </button>
                <button
                  type="button"
                  disabled={disabledActions}
                  onClick={() =>
                    void onRunGrant(
                      { grantAllMessageFrames: true },
                      isEn
                        ? `All ${ADMIN_ALL_MESSAGE_FRAME_IDS.length} chat frames`
                        : `Все ${ADMIN_ALL_MESSAGE_FRAME_IDS.length} рамок чата`
                    )
                  }
                  className="h-9 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[11px] font-bold disabled:opacity-50"
                >
                  {isEn
                    ? `Chat Frames (${ADMIN_ALL_MESSAGE_FRAME_IDS.length})`
                    : `Чат-рамки (${ADMIN_ALL_MESSAGE_FRAME_IDS.length})`}
                </button>
                <button
                  type="button"
                  disabled={disabledActions}
                  onClick={() =>
                    void onRunGrant(
                      { grantAllNameStyles: true },
                      isEn
                        ? `All ${ADMIN_ALL_NAME_STYLE_IDS.length} name styles`
                        : `Все ${ADMIN_ALL_NAME_STYLE_IDS.length} стилей ника`
                    )
                  }
                  className="h-9 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[11px] font-bold disabled:opacity-50"
                >
                  {isEn
                    ? `Name Styles (${ADMIN_ALL_NAME_STYLE_IDS.length})`
                    : `Стили ника (${ADMIN_ALL_NAME_STYLE_IDS.length})`}
                </button>
                <button
                  type="button"
                  disabled={disabledActions}
                  onClick={() =>
                    void onRunGrant(
                      { grantAllUiThemes: true },
                      isEn
                        ? `All ${ADMIN_ALL_UI_THEME_IDS.length} themes`
                        : `Все ${ADMIN_ALL_UI_THEME_IDS.length} тем`
                    )
                  }
                  className="h-9 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[11px] font-bold disabled:opacity-50"
                >
                  {isEn
                    ? `UI Themes (${ADMIN_ALL_UI_THEME_IDS.length})`
                    : `Темы (${ADMIN_ALL_UI_THEME_IDS.length})`}
                </button>
                <button
                  type="button"
                  disabled={disabledActions}
                  onClick={() =>
                    void onRunGrant(
                      { grantAllStickerPacks: true },
                      isEn
                        ? `All ${ADMIN_ALL_STICKER_PACK_IDS.length} sticker packs`
                        : `Все ${ADMIN_ALL_STICKER_PACK_IDS.length} стикер-паков`
                    )
                  }
                  className="h-9 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[11px] font-bold disabled:opacity-50"
                >
                  {isEn
                    ? `Stickers (${ADMIN_ALL_STICKER_PACK_IDS.length})`
                    : `Стикеры (${ADMIN_ALL_STICKER_PACK_IDS.length})`}
                </button>
                <button
                  type="button"
                  disabled={disabledActions}
                  onClick={() =>
                    void onRunGrant(
                      { grantAllUpgrades: true },
                      isEn
                        ? `All ${ADMIN_ALL_UPGRADE_IDS.length} upgrades`
                        : `Все ${ADMIN_ALL_UPGRADE_IDS.length} апгрейдов`
                    )
                  }
                  className="h-9 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[11px] font-bold disabled:opacity-50"
                >
                  {isEn
                    ? `Upgrades (${ADMIN_ALL_UPGRADE_IDS.length})`
                    : `Апгрейды (${ADMIN_ALL_UPGRADE_IDS.length})`}
                </button>
                <button
                  type="button"
                  disabled={disabledActions}
                  onClick={() =>
                    void onRunGrant(
                      { grantAllBoostsDays: 30 },
                      isEn ? 'All Boosts 30d' : 'Все бусты 30 дн.'
                    )
                  }
                  className="h-9 px-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-[11px] font-bold disabled:opacity-50"
                >
                  {isEn ? 'All Boosts +30d' : 'Все бусты +30д'}
                </button>
              </div>

              <button
                type="button"
                disabled={disabledActions}
                onClick={() =>
                  void onRunGrant(
                    {
                      grantAllAvatars: true,
                      grantAllCosmetics: true,
                      grantAllMessageFrames: true,
                      grantAllNameStyles: true,
                      grantAllUiThemes: true,
                      grantAllStickerPacks: true,
                      grantAllUpgrades: true,
                      grantAllBoostsDays: 30,
                      housingId: ADMIN_ALL_HOUSING_IDS[ADMIN_ALL_HOUSING_IDS.length - 1],
                      carId: ADMIN_ALL_CAR_IDS[ADMIN_ALL_CAR_IDS.length - 1],
                      clothingId: ADMIN_ALL_CLOTHING_IDS[ADMIN_ALL_CLOTHING_IDS.length - 1],
                    },
                    isEn ? 'Full bundle granted' : 'Полный набор выдан'
                  )
                }
                className="w-full h-9 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-100 text-xs font-extrabold disabled:opacity-50"
              >
                {isEn ? 'Grant Everything (30d Boosts + Top Gear)' : 'Выдать всё (бусты 30д + топ вещи)'}
              </button>

              {/* Individual Equip / Grant Pickers */}
              <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
                <div className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-fuchsia-300" />
                  <span>{isEn ? 'Set Specific Item' : 'Выдать конкретный предмет'}</span>
                </div>

                {[
                  {
                    value: selectedUiTheme,
                    onChange: setSelectedUiTheme,
                    options: UI_THEMES.map((x) => ({ id: x.id, label: `${x.icon} ${isEn ? x.enTitle : x.ruTitle}` })),
                    onApply: () => void onRunGrant({ uiThemeId: selectedUiTheme }, isEn ? 'Theme set' : 'Тема выдана'),
                  },
                  {
                    value: selectedNameStyle,
                    onChange: setSelectedNameStyle,
                    options: NAME_STYLES.map((x) => ({ id: x.id, label: `${x.icon} ${isEn ? x.enTitle : x.ruTitle}` })),
                    onApply: () => void onRunGrant({ nameStyleId: selectedNameStyle }, isEn ? 'Name style set' : 'Стиль ника выдан'),
                  },
                  {
                    value: selectedStickerPack,
                    onChange: setSelectedStickerPack,
                    options: STICKER_PACKS.map((x) => ({ id: x.id, label: `${x.icon} ${isEn ? x.enTitle : x.ruTitle}` })),
                    onApply: () => void onRunGrant({ stickerPackId: selectedStickerPack }, isEn ? 'Stickers granted' : 'Стикер-пак выдан'),
                  },
                  {
                    value: selectedCosmetic,
                    onChange: setSelectedCosmetic,
                    options: COSMETICS.map((x) => ({ id: x.id, label: `${x.icon} ${isEn ? x.enTitle : x.ruTitle}` })),
                    onApply: () => void onRunGrant({ cosmeticId: selectedCosmetic }, isEn ? 'Frame set' : 'Рамка выдана'),
                  },
                  {
                    value: selectedMessageFrame,
                    onChange: setSelectedMessageFrame,
                    options: MESSAGE_FRAMES.map((x) => ({ id: x.id, label: `${x.icon} ${isEn ? x.enTitle : x.ruTitle}` })),
                    onApply: () => void onRunGrant({ messageFrameId: selectedMessageFrame }, isEn ? 'Chat frame set' : 'Рамка чата выдана'),
                  },
                  {
                    value: selectedHousing,
                    onChange: setSelectedHousing,
                    options: HOUSING.map((x) => ({ id: x.id, label: `${x.icon} ${isEn ? x.enName : x.ruName}` })),
                    onApply: () => void onRunGrant({ housingId: selectedHousing }, isEn ? 'Housing set' : 'Жильё выдано'),
                  },
                  {
                    value: selectedCar,
                    onChange: setSelectedCar,
                    options: CARS.map((x) => ({ id: x.id, label: `${x.icon} ${isEn ? x.enName : x.ruName}` })),
                    onApply: () => void onRunGrant({ carId: selectedCar }, isEn ? 'Car set' : 'Авто выдано'),
                  },
                  {
                    value: selectedClothing,
                    onChange: setSelectedClothing,
                    options: CLOTHES.map((x) => ({ id: x.id, label: `${x.icon} ${isEn ? x.enName : x.ruName}` })),
                    onApply: () => void onRunGrant({ clothingId: selectedClothing }, isEn ? 'Outfit set' : 'Одежда выдана'),
                  },
                ].map((row, i) => (
                  <div key={i} className="flex gap-1.5">
                    <select
                      value={row.value}
                      onChange={(e) => row.onChange(e.target.value)}
                      className="flex-1 min-w-0 h-8 px-2 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-white"
                    >
                      {row.options.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={disabledActions}
                      onClick={row.onApply}
                      className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-bold shrink-0 disabled:opacity-50"
                    >
                      {isEn ? 'Set' : 'Выдать'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SUB-TAB 3: MODERATION & SAFETY */}
          {subTab === 'moderation' && (
            <div className="space-y-2.5 pt-1">
              {activePlayer && (
                <div className="text-[11px] text-slate-400 font-mono-num">
                  {isEn ? 'Verified' : 'Проверен'}: {activePlayer.scoreVerified ? 'OK' : 'NO'} ·{' '}
                  {isEn ? 'Strikes' : 'Страйки'}: {activePlayer.cheatStrikes ?? 0} ·{' '}
                  {isEn ? 'Status' : 'Статус'}: {activePlayer.isBanned ? 'BANNED' : 'ACTIVE'}
                  {activePlayer.cheatReason ? ` · ${activePlayer.cheatReason}` : ''}
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={disabledActions}
                  onClick={() =>
                    void onRunGrant(
                      { clearStrikes: true, setBanned: false },
                      isEn ? 'Unbanned & strikes cleared' : 'Разбанен, страйки сняты'
                    )
                  }
                  className="h-9 px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-[11px] font-bold disabled:opacity-50"
                >
                  {isEn ? 'Unban & Clear' : 'Разбан + снять'}
                </button>
                <button
                  type="button"
                  disabled={disabledActions}
                  onClick={() =>
                    void onRunGrant(
                      { setBanned: true },
                      isEn ? 'Account banned' : 'Аккаунт забанен'
                    )
                  }
                  className="h-9 px-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 text-[11px] font-bold disabled:opacity-50"
                >
                  {isEn ? 'Ban Account' : 'Забанить'}
                </button>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void onRunReconcileLeaderboard()}
                className="w-full h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Shield className="w-3.5 h-3.5 text-sky-400" />
                <span>{isEn ? 'Recalculate Leaderboard from DB' : 'Пересчитать рейтинг из БД'}</span>
              </button>

              <div className="pt-2 border-t border-slate-800/80">
                {confirmResetId === effectiveTargetId ? (
                  <div className="rounded-xl bg-rose-950/40 border border-rose-500/45 p-2.5 space-y-2">
                    <div className="flex items-start gap-2 text-[11px] text-rose-100 leading-snug">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>
                        {isEn
                          ? `Reset player ID ${effectiveTargetId} to Day 1 ($100)? This cannot be undone.`
                          : `Сбросить аккаунт ID ${effectiveTargetId} на День 1 ($100)? Действие необратимо.`}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onSetConfirmResetId(null)}
                        className="h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold"
                      >
                        {isEn ? 'Cancel' : 'Отмена'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void onRunGrant(
                            { resetAccount: true },
                            isEn ? 'Account reset to Day 1' : 'Аккаунт сброшен на День 1'
                          )
                        }
                        className="h-8 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold"
                      >
                        {isEn ? 'Confirm Reset' : 'Подтвердить сброс'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={disabledActions}
                    onClick={() => onSetConfirmResetId(effectiveTargetId)}
                    className="w-full h-9 px-3 rounded-xl bg-rose-950/35 hover:bg-rose-950/55 border border-rose-500/35 text-rose-200 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-rose-400" />
                    <span>{isEn ? 'Reset Account to Day 1' : 'Сбросить аккаунт на День 1'}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
