import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Ban,
  Bell,
  BellOff,
  CheckCircle2,
  ChevronRight,
  Globe2,
  Languages,
  Lock,
  LogIn,
  LogOut,
  Pencil,
  RefreshCw,
  Server,
  Trash2,
} from 'lucide-react';
import type { GameState, NotificationPrefs } from '../../types/game';
import { getServerRegionLabel, type ServerRegion } from '../../utils/api/transport';
import { isNativeApp } from '../../utils/appUpdate';
import type { BlockedPlayerEntry } from '../../utils/moderation';

export interface CrossServerTransferInfo {
  canTransferNow: boolean;
  sourceRegion: ServerRegion;
  targetRegion: ServerRegion;
  alreadyUsedReason: 'imported' | 'exported' | 'peer_used' | null;
  usedFromRegion?: ServerRegion | null;
  usedToRegion?: ServerRegion | null;
  needsPeerAuth: boolean;
  needsTargetSwitch: boolean;
  peerEmpty: boolean;
  sourceSummary?: {
    nick?: string;
    day?: number;
    netWorth?: number;
    starsBalance?: number;
  } | null;
}

interface SettingsRegionAccountPanelProps {
  activePanel: 'region' | 'account';
  state: GameState;
  en: boolean;
  tgActive: boolean;
  hasOnlineSession?: boolean;
  nicknameChangesLeft: number;
  serverRegion?: ServerRegion;
  bothServersAvailable: boolean;
  showLegacyTgTransfer: boolean;
  transferInfo?: CrossServerTransferInfo | null;
  transferLoading?: boolean;
  confirmTransfer: boolean;
  transferBusy: boolean;
  transferError: string | null;
  blockedPlayers: BlockedPlayerEntry[];
  confirmDeleteStep: boolean;
  deleteBusy: boolean;
  deleteError: string | null;
  onToggleLang: () => void;
  onSwitchServerRegion?: (region: ServerRegion) => void;
  onSetConfirmTransfer: (v: boolean) => void;
  onSetTransferError: (err: string | null) => void;
  onRunLegacyTransfer: (sourceRegion?: ServerRegion) => Promise<void>;
  onLoginPeerForTransfer?: (
    peerRegion: ServerRegion,
    identifier: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onOpenChangeNickname?: () => void;
  onOpenWebAuth?: () => void;
  onSignOutWeb?: () => void;
  onToggleTgNotifications?: () => void;
  onToggleNotifPref?: (key: keyof NotificationPrefs) => void;
  onUnblockPlayer?: (playerId: string) => void;
  onSetConfirmDeleteStep: (v: boolean) => void;
  onSetDeleteBusy: (v: boolean) => void;
  onSetDeleteError: (err: string | null) => void;
  onDeleteAccount?: () => Promise<{ ok: boolean; error?: string }>;
}

function formatCompactUsd(v: number | undefined): string {
  const n = Math.max(0, Number(v) || 0);
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${Math.round(n).toLocaleString('en-US')}`;
  return `$${Math.round(n)}`;
}

export const SettingsRegionAccountPanel: React.FC<SettingsRegionAccountPanelProps> = ({
  activePanel,
  state,
  en,
  tgActive,
  hasOnlineSession,
  nicknameChangesLeft,
  serverRegion,
  bothServersAvailable,
  showLegacyTgTransfer,
  transferInfo,
  transferLoading = false,
  confirmTransfer,
  transferBusy,
  transferError,
  blockedPlayers,
  confirmDeleteStep,
  deleteBusy,
  deleteError,
  onToggleLang,
  onSwitchServerRegion,
  onSetConfirmTransfer,
  onSetTransferError,
  onRunLegacyTransfer,
  onLoginPeerForTransfer,
  onOpenChangeNickname,
  onOpenWebAuth,
  onSignOutWeb,
  onToggleTgNotifications,
  onToggleNotifPref,
  onUnblockPlayer,
  onSetConfirmDeleteStep,
  onSetDeleteBusy,
  onSetDeleteError,
  onDeleteAccount,
}) => {
  const [peerLoginOpen, setPeerLoginOpen] = useState(false);
  const [peerIdent, setPeerIdent] = useState('');
  const [peerPassword, setPeerPassword] = useState('');
  const [peerAuthBusy, setPeerAuthBusy] = useState(false);
  const [peerAuthError, setPeerAuthError] = useState<string | null>(null);

  if (activePanel === 'region') {
    const srcRegion: ServerRegion = transferInfo?.sourceRegion || 'eu';
    const dstRegion: ServerRegion = transferInfo?.targetRegion || 'ru';
    const srcLabel = getServerRegionLabel(srcRegion, state.lang);
    const dstLabel = getServerRegionLabel(dstRegion, state.lang);

    const handlePeerLoginSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!onLoginPeerForTransfer || peerAuthBusy) return;
      setPeerAuthError(null);
      setPeerAuthBusy(true);
      try {
        const res = await onLoginPeerForTransfer(srcRegion, peerIdent, peerPassword);
        if (res.ok) {
          setPeerPassword('');
          setPeerLoginOpen(false);
        } else {
          setPeerAuthError(
            res.error === 'invalid_credentials'
              ? en
                ? 'Invalid email/nickname or password on source server.'
                : 'Неверный email/ник или пароль на исходном сервере.'
              : res.error === 'too_many_attempts'
                ? en
                  ? 'Too many attempts. Wait a minute.'
                  : 'Слишком много попыток. Подожди минуту.'
                : en
                  ? 'Could not sign in to source server.'
                  : 'Не удалось войти на исходный сервер.'
          );
        }
      } finally {
        setPeerAuthBusy(false);
      }
    };

    return (
      <>
        <div className="rounded-xl bg-[#080b14] border border-slate-800/90 p-2.5 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-xs font-bold text-slate-100">
            <Languages className="w-4 h-4 text-sky-400" />
            <span>{en ? 'Interface Language' : 'Язык интерфейса'}</span>
          </span>
          <button
            type="button"
            onClick={onToggleLang}
            className="px-3 h-8 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/45 text-xs font-extrabold text-sky-200 transition"
          >
            {state.lang === 'ru' ? 'Русский' : 'English'}
          </button>
        </div>

        {serverRegion && (
          <div className="rounded-xl bg-[#080b14] border border-slate-800/90 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-200 flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-sky-400" />
                <span>{en ? 'Game Server' : 'Игровой сервер'}</span>
              </span>
              <span className="text-[10px] text-slate-500">
                {en ? 'Separate saves' : 'Разные аккаунты'}
              </span>
            </div>

            {onSwitchServerRegion && bothServersAvailable ? (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (serverRegion !== 'ru') onSwitchServerRegion('ru');
                  }}
                  className={`h-9 px-2 rounded-lg border text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                    serverRegion === 'ru'
                      ? 'bg-emerald-500/15 border-emerald-400 text-white'
                      : 'bg-[#0e1320] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span>🇷🇺</span>
                  <span className="truncate">{en ? 'CIS/Russia' : 'СНГ/Россия'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (serverRegion !== 'eu') onSwitchServerRegion('eu');
                  }}
                  className={`h-9 px-2 rounded-lg border text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                    serverRegion === 'eu'
                      ? 'bg-sky-500/15 border-sky-400 text-white'
                      : 'bg-[#0e1320] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Globe2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>EU / USA</span>
                </button>
              </div>
            ) : (
              <div className="px-2.5 py-1.5 rounded-lg bg-[#0e1320] border border-slate-800 text-xs font-bold text-slate-200">
                {serverRegion === 'ru' ? '🇷🇺 ' : '🌍 '}
                {getServerRegionLabel(serverRegion, state.lang)}
              </div>
            )}

            {/* One-time cross-server transfer (EU <-> RU) for Telegram, Email, Google & APK */}
            {bothServersAvailable && (
              <>
                {transferLoading && !transferInfo ? (
                  <div className="rounded-lg bg-[#0e1320] border border-slate-800/80 px-2.5 py-2 flex items-center gap-2 text-[11px] text-slate-400">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400 shrink-0" />
                    <span>
                      {en ? 'Checking 1-time server transfer...' : 'Проверяем разовый перенос...'}
                    </span>
                  </div>
                ) : transferInfo?.alreadyUsedReason ? (
                  <div className="rounded-lg bg-emerald-950/25 border border-emerald-500/30 px-2.5 py-2 flex items-center gap-2 text-[11px] text-emerald-200">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>
                      {transferInfo.alreadyUsedReason === 'exported'
                        ? en
                          ? `1-time transfer already used (exported to ${getServerRegionLabel(transferInfo.usedToRegion || 'ru', 'en')}).`
                          : `Разовый перенос уже использован (перенесён на ${getServerRegionLabel(transferInfo.usedToRegion || 'ru', 'ru')}).`
                        : transferInfo.alreadyUsedReason === 'imported'
                          ? en
                            ? `1-time transfer completed (imported from ${getServerRegionLabel(transferInfo.usedFromRegion || 'eu', 'en')}).`
                            : `Разовый перенос выполнен (из ${getServerRegionLabel(transferInfo.usedFromRegion || 'eu', 'ru')}).`
                          : en
                            ? 'Source account already used its 1-time transfer.'
                            : 'Исходный аккаунт уже использовал разовый перенос.'}
                    </span>
                  </div>
                ) : (showLegacyTgTransfer || transferInfo?.canTransferNow) ? (
                  confirmTransfer ? (
                    <div className="rounded-lg bg-sky-950/40 border border-sky-500/40 p-2.5 space-y-2">
                      <div className="text-[11px] text-sky-100 leading-snug space-y-1">
                        <div>
                          {en
                            ? `Transfer your progress & ⭐ from ${srcLabel} to ${dstLabel} (1-time only)?`
                            : `Перенести прогресс, достижения и ⭐ с ${srcLabel} на ${dstLabel} (только 1 раз)?`}
                        </div>
                        {transferInfo?.sourceSummary && (
                          <div className="font-mono-num text-[10.5px] text-sky-300 font-bold">
                            {transferInfo.sourceSummary.nick ? `${transferInfo.sourceSummary.nick} | ` : ''}
                            {en ? 'Day' : 'День'} {transferInfo.sourceSummary.day || 1} |{' '}
                            {formatCompactUsd(transferInfo.sourceSummary.netWorth)}
                            {(transferInfo.sourceSummary.starsBalance || 0) > 0
                              ? ` | ⭐ ${transferInfo.sourceSummary.starsBalance}`
                              : ''}
                          </div>
                        )}
                        <div className="text-[10px] text-slate-300">
                          {en
                            ? 'Clans & referrals stay per server. Second transfer is blocked.'
                            : 'Кланы и рефералы остаются на своих серверах. Повторный перенос невозможен.'}
                        </div>
                      </div>
                      {transferError && (
                        <div className="text-[11px] text-rose-300 font-semibold">
                          {transferError}
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          disabled={transferBusy}
                          onClick={() => {
                            onSetConfirmTransfer(false);
                            onSetTransferError(null);
                          }}
                          className="h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold"
                        >
                          {en ? 'Cancel' : 'Отмена'}
                        </button>
                        <button
                          type="button"
                          disabled={transferBusy}
                          onClick={() => void onRunLegacyTransfer(srcRegion)}
                          className="h-8 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-extrabold flex items-center justify-center gap-1 disabled:opacity-60"
                        >
                          {transferBusy && <RefreshCw className="w-3 h-3 animate-spin" />}
                          <span>{en ? 'Transfer' : 'Перенести'}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onSetTransferError(null);
                        onSetConfirmTransfer(true);
                      }}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-sky-500/12 hover:bg-sky-500/22 border border-sky-500/40 flex items-center justify-center gap-1.5 text-[11px] font-extrabold text-sky-200 transition text-center"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                      <span>
                        {en
                          ? `Transfer ${srcLabel} → ${dstLabel} (1x)`
                          : `Перенести прогресс ${srcLabel} → ${dstLabel} (1 раз)`}
                      </span>
                    </button>
                  )
                ) : transferInfo?.needsPeerAuth && !tgActive ? (
                  <div className="rounded-lg bg-[#0e1320] border border-sky-500/30 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-sky-200 flex items-center gap-1.5">
                        <ArrowRightLeft className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <span>
                          {en
                            ? `Transfer from ${srcLabel} (1x)`
                            : `Разовый перенос с ${srcLabel}`}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPeerAuthError(null);
                          setPeerLoginOpen((v) => !v);
                        }}
                        className="px-2 py-1 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-[10.5px] font-extrabold text-sky-200 shrink-0"
                      >
                        {peerLoginOpen
                          ? en
                            ? 'Hide'
                            : 'Скрыть'
                          : en
                            ? 'Connect'
                            : 'Подключить'}
                      </button>
                    </div>
                    {peerLoginOpen && (
                      <form onSubmit={handlePeerLoginSubmit} className="space-y-1.5 pt-1 border-t border-slate-800/80">
                        <div className="text-[10.5px] text-slate-400 leading-snug">
                          {en
                            ? `Sign in with the same email/Google/Telegram on ${srcLabel} to import your save here once.`
                            : `Войди на ${srcLabel} тем же Email / Google / Telegram, чтобы разово перенести прогресс сюда.`}
                        </div>
                        {onLoginPeerForTransfer && (
                          <>
                            <input
                              type="text"
                              value={peerIdent}
                              onChange={(e) => setPeerIdent(e.target.value)}
                              placeholder={en ? `Email or nick on ${srcLabel}` : `Email или ник на ${srcLabel}`}
                              className="w-full h-8 rounded-lg bg-[#070a12] border border-slate-700 px-2.5 text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                            />
                            <div className="flex items-center gap-1.5">
                              <input
                                type="password"
                                value={peerPassword}
                                onChange={(e) => setPeerPassword(e.target.value)}
                                placeholder={en ? 'Password' : 'Пароль'}
                                className="flex-1 min-w-0 h-8 rounded-lg bg-[#070a12] border border-slate-700 px-2.5 text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                              />
                              <button
                                type="submit"
                                disabled={peerAuthBusy || !peerIdent.trim() || !peerPassword}
                                className="h-8 px-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-[11px] font-extrabold shrink-0"
                              >
                                {peerAuthBusy ? '...' : en ? 'Sign In' : 'Войти'}
                              </button>
                            </div>
                          </>
                        )}
                        {peerAuthError && (
                          <div className="text-[10.5px] text-rose-300 font-semibold">{peerAuthError}</div>
                        )}
                        {onSwitchServerRegion && (
                          <button
                            type="button"
                            onClick={() => onSwitchServerRegion(srcRegion)}
                            className="w-full h-8 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-[10.5px] font-bold text-slate-200 transition"
                          >
                            {en
                              ? `Or switch to ${srcLabel} (for Google / Telegram)`
                              : `Или переключиться на ${srcLabel} (если вход через Google / TG)`}
                          </button>
                        )}
                      </form>
                    )}
                  </div>
                ) : transferInfo?.needsTargetSwitch && onSwitchServerRegion && !tgActive ? (
                  <div className="rounded-lg bg-[#0e1320] border border-slate-800 p-2 text-[10.5px] text-slate-400 leading-snug">
                    {en
                      ? `Want to move your progress 1 time to ${dstLabel}? Switch to ${dstLabel} above, sign in with the same account, then tap Transfer here.`
                      : `Хочешь перенести этот аккаунт 1 раз на ${dstLabel}? Переключись на ${dstLabel} выше, войди тем же способом и нажми «Перенести» в этом разделе.`}
                  </div>
                ) : !hasOnlineSession && !tgActive ? (
                  <div className="text-[10.5px] text-slate-400 leading-snug">
                    {en
                      ? 'Sign in on your target server to sync progress or run a 1-time transfer from the other server.'
                      : 'Войди в аккаунт на нужном сервере, чтобы сохранять прогресс или сделать разовый перенос с другого сервера.'}
                  </div>
                ) : null}
              </>
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <div className="rounded-xl bg-[#080b14] border border-slate-800/90 p-2.5 space-y-2">
        <div className="flex items-center gap-1.5">
          {hasOnlineSession && onOpenChangeNickname && (
            <button
              type="button"
              onClick={onOpenChangeNickname}
              className="flex-1 h-9 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-bold text-slate-200 flex items-center justify-center gap-1.5 transition truncate"
            >
              {nicknameChangesLeft > 0 ? (
                <Pencil className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
              <span className="truncate">
                {en ? 'Nickname' : 'Сменить ник'} ({nicknameChangesLeft > 0 ? '1' : '0'})
              </span>
            </button>
          )}

          {!tgActive &&
            (onOpenWebAuth || onSignOutWeb) &&
            (hasOnlineSession
              ? onSignOutWeb && (
                  <button
                    type="button"
                    onClick={onSignOutWeb}
                    className="flex-1 h-9 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-bold text-rose-200 flex items-center justify-center gap-1.5 transition"
                  >
                    <LogOut className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                    <span>{en ? 'Sign Out' : 'Выйти'}</span>
                  </button>
                )
              : onOpenWebAuth && (
                  <button
                    type="button"
                    onClick={onOpenWebAuth}
                    className="flex-1 h-9 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/45 text-xs font-bold text-emerald-200 flex items-center justify-center gap-1.5 transition"
                  >
                    <LogIn className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <span>{en ? 'Sign In' : 'Войти'}</span>
                  </button>
                ))}
        </div>

        {onToggleTgNotifications && (
          <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-bold text-slate-200">
                {state.tgNotificationsEnabled !== false ? (
                  <Bell className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <BellOff className="w-3.5 h-3.5 text-slate-500" />
                )}
                <span>
                  {en
                    ? 'Notifications'
                    : isNativeApp()
                      ? 'Уведомления'
                      : 'Пуши TG-бота'}
                </span>
              </span>
              <button
                type="button"
                onClick={onToggleTgNotifications}
                className={`px-2.5 h-7 rounded-lg text-[11px] font-extrabold border transition ${
                  state.tgNotificationsEnabled !== false
                    ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                    : 'bg-slate-900 border-slate-700 text-slate-400'
                }`}
              >
                {state.tgNotificationsEnabled !== false
                  ? en
                    ? 'ON'
                    : 'ВКЛ'
                  : en
                    ? 'OFF'
                    : 'ВЫКЛ'}
              </button>
            </div>
            {state.tgNotificationsEnabled !== false && (
              onToggleNotifPref ? (
                <div className="grid grid-cols-1 gap-1 pt-1">
                  {(
                    [
                      {
                        key: 'trading' as const,
                        label: en ? 'Trading, limits & price alerts' : 'Торговля, лимитки и алерты цен',
                      },
                      {
                        key: 'social' as const,
                        label: en ? 'DMs, clan, P2P & minigames' : 'ЛС, клан, P2P и мини-игры',
                      },
                      {
                        key: 'retention' as const,
                        label: en ? 'Streak, daily recap & sprints' : 'Стрик, сводка дня и рывки',
                      },
                    ] as const
                  ).map((item) => {
                    const enabled = state.tgNotifPrefs?.[item.key] !== false;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => onToggleNotifPref(item.key)}
                        className="w-full px-2.5 h-8 rounded-lg bg-[#0d1322] border border-slate-800/90 hover:border-slate-700 flex items-center justify-between gap-2 text-[11px] transition"
                      >
                        <span className="text-slate-300 font-semibold truncate">{item.label}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold shrink-0 border ${
                            enabled
                              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                              : 'bg-slate-900 border-slate-700 text-slate-500'
                          }`}
                        >
                          {enabled ? (en ? 'ON' : 'ВКЛ') : en ? 'OFF' : 'ВЫКЛ'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="text-[10px] text-slate-400 leading-snug">
                  {en
                    ? 'Tournaments, P2P deals, limit fills, futures TP/SL, minigame rooms, clan & Weekend Sprint.'
                    : 'Турниры, P2P, лимитки, TP/SL фьючерсов, комнаты мини-игр, клан и рывок выходного дня.'}
                </div>
              )
            )}
          </div>
        )}
      </div>

      {/* Blocked Players */}
      {blockedPlayers.length > 0 && onUnblockPlayer && (
        <div className="rounded-xl bg-[#080b14] border border-slate-800/90 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
            <span className="flex items-center gap-1.5">
              <Ban className="w-3.5 h-3.5 text-rose-400" />
              <span>{en ? 'Blocked players' : 'Чёрный список'}</span>
            </span>
            <span className="font-mono-num text-slate-400">{blockedPlayers.length}</span>
          </div>
          <div className="space-y-1 max-h-32 overflow-y-auto custom-scroll pr-0.5">
            {blockedPlayers.map((bp) => (
              <div
                key={bp.id}
                className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-[#0e1320] border border-slate-800/80 text-[11px]"
              >
                <span className="text-slate-200 font-semibold truncate">{bp.nick}</span>
                <button
                  type="button"
                  onClick={() => onUnblockPlayer(bp.id)}
                  className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 text-[10px] font-bold shrink-0 transition"
                >
                  {en ? 'Unblock' : 'Разблок.'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Delete Account */}
      {hasOnlineSession && onDeleteAccount && (
        <div className="pt-1">
          {!confirmDeleteStep ? (
            <button
              type="button"
              onClick={() => {
                onSetDeleteError(null);
                onSetConfirmDeleteStep(true);
              }}
              className="w-full h-9 px-3 rounded-xl bg-rose-950/35 hover:bg-rose-950/55 border border-rose-500/35 flex items-center justify-between gap-2 text-xs font-bold text-rose-200 transition active:scale-[0.99]"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Trash2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span className="truncate">
                  {en ? 'Delete Account & Data' : 'Удалить аккаунт и данные'}
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-rose-400/70 shrink-0" />
            </button>
          ) : (
            <div className="rounded-xl bg-rose-950/45 border border-rose-500/50 p-2.5 space-y-2">
              <div className="flex items-start gap-2 text-[11px] text-rose-100 leading-snug">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-extrabold">
                    {en
                      ? 'Permanent Account Deletion'
                      : 'Безвозвратное удаление аккаунта'}
                  </div>
                  <p className="text-rose-200/85 mt-0.5">
                    {en
                      ? 'Your profile, cloud progress, messages, ⭐ balance, and P2P deals will be permanently erased.'
                      : 'Профиль, облачный прогресс, переписка, баланс ⭐ и сделки будут удалены навсегда без восстановления.'}
                  </p>
                </div>
              </div>
              {deleteError && (
                <div className="text-[11px] font-semibold text-rose-300">
                  {deleteError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => {
                    onSetConfirmDeleteStep(false);
                    onSetDeleteError(null);
                  }}
                  className="h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold"
                >
                  {en ? 'Cancel' : 'Отмена'}
                </button>
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={async () => {
                    if (deleteBusy) return;
                    onSetDeleteError(null);
                    onSetDeleteBusy(true);
                    try {
                      const res = await onDeleteAccount();
                      if (!res.ok) {
                        onSetDeleteError(
                          en
                            ? 'Could not delete account right now. Check connection and try again.'
                            : 'Не удалось удалить аккаунт. Проверь соединение и попробуй снова.'
                        );
                      }
                    } finally {
                      onSetDeleteBusy(false);
                    }
                  }}
                  className="h-8 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold flex items-center justify-center gap-1 disabled:opacity-60"
                >
                  {deleteBusy && <RefreshCw className="w-3 h-3 animate-spin" />}
                  <span>{en ? 'Delete Forever' : 'Удалить навсегда'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};
